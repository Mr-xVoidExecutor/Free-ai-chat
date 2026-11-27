import { checkAuth } from "@/lib/auth";
import {
  describeProviders,
  effectiveModels,
  resetCooldowns,
  resolveKeys,
} from "@/lib/chain";
import { encrypt, encryptionReady } from "@/lib/crypto";
import { findProvider } from "@/lib/providers";
import { loadConfig, redisConfigured, saveConfig } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL_PATTERN = /^[\w.\-:/@]{1,100}$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

// Admin কাজ শুধু তখনই চলে যখন APP_PASSWORD সেট আছে এবং সঠিক।
function guard(req: Request): Response | null {
  if (!process.env.APP_PASSWORD) {
    return json(
      { error: "Admin ব্যবহার করতে আগে APP_PASSWORD সেট করুন।", code: "no_password" },
      403
    );
  }
  if (!checkAuth(req)) return json({ error: "পাসওয়ার্ড ভুল", code: "bad_password" }, 401);
  return null;
}

async function snapshot() {
  const { order, providers } = await describeProviders();
  return {
    status: {
      redis: redisConfigured(),
      encryption: encryptionReady(),
      password: Boolean(process.env.APP_PASSWORD),
    },
    order,
    providers,
  };
}

export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  return json(await snapshot());
}

function testMessage(status: number): string {
  if (status === 200) return "ঠিক আছে";
  if (status === 401 || status === 403) return "key ভুল বা অনুমতি নেই";
  if (status === 429) return "লিমিট শেষ";
  if (status === 400 || status === 404) return "মডেলের নাম ভুল হতে পারে";
  if (status === 0) return "সংযোগ হয়নি বা সময় শেষ";
  return `এরর (${status})`;
}

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ভুল রিকোয়েস্ট" }, 400);
  }

  const action = String(body.action ?? "");
  const providerId = String(body.providerId ?? "");
  const provider = findProvider(providerId);

  if (action === "resetCooldowns") {
    resetCooldowns();
    return json(await snapshot());
  }

  // নিচের সব কাজে Redis লাগে
  if (!redisConfigured()) {
    return json({ error: "Upstash Redis যুক্ত নেই। README-র ধাপ দেখুন।" }, 400);
  }

  const cfg = await loadConfig(true);

  if (action === "addKey") {
    if (!provider) return json({ error: "প্রোভাইডার চেনা যায়নি" }, 400);
    if (!encryptionReady()) {
      return json({ error: "ENCRYPTION_SECRET (কমপক্ষে ১৬ অক্ষর) সেট করুন।" }, 400);
    }
    const key = String(body.key ?? "").trim();
    if (key.length < 8 || key.length > 500 || /\s/.test(key)) {
      return json({ error: "key ঠিক নেই। ফাঁকা জায়গা ছাড়া পুরো key পেস্ট করুন।" }, 400);
    }
    const { keys } = resolveKeys(provider, cfg);
    if (keys.some((k) => k.value === key)) {
      return json({ error: "এই key আগেই যোগ করা আছে।" }, 400);
    }
    const list = cfg.keys[provider.id] ?? [];
    if (list.length >= 20) return json({ error: "এক প্রোভাইডারে সর্বোচ্চ ২০টা key।" }, 400);
    cfg.keys[provider.id] = [
      ...list,
      { enc: encrypt(key), last4: key.slice(-4), addedAt: Date.now() },
    ];
    await saveConfig(cfg);
    return json(await snapshot());
  }

  if (action === "removeKey") {
    if (!provider) return json({ error: "প্রোভাইডার চেনা যায়নি" }, 400);
    const index = Number(body.storedIndex);
    const list = cfg.keys[provider.id] ?? [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) {
      return json({ error: "key পাওয়া যায়নি" }, 400);
    }
    list.splice(index, 1);
    cfg.keys[provider.id] = list;
    await saveConfig(cfg);
    return json(await snapshot());
  }

  if (action === "setOrder") {
    const order = Array.isArray(body.order) ? body.order.map(String) : [];
    const valid = order.filter((id, i) => findProvider(id) && order.indexOf(id) === i);
    if (!valid.length) return json({ error: "কমপক্ষে একটা প্রোভাইডার রাখুন।" }, 400);
    cfg.order = valid;
    await saveConfig(cfg);
    return json(await snapshot());
  }

  if (action === "setModels") {
    if (!provider) return json({ error: "প্রোভাইডার চেনা যায়নি" }, 400);
    const models = Array.isArray(body.models)
      ? body.models.map((m) => String(m).trim()).filter(Boolean)
      : [];
    if (models.length > 5 || models.some((m) => !MODEL_PATTERN.test(m))) {
      return json({ error: "মডেলের নাম ঠিক নেই (সর্বোচ্চ ৫টা)।" }, 400);
    }
    const next = { ...(cfg.models ?? {}) };
    if (models.length) next[provider.id] = models;
    else delete next[provider.id]; // ফাঁকা মানে ডিফল্টে ফেরা
    cfg.models = next;
    await saveConfig(cfg);
    return json(await snapshot());
  }

  if (action === "testKey") {
    if (!provider) return json({ error: "প্রোভাইডার চেনা যায়নি" }, 400);
    const fp = String(body.fp ?? "");
    const key = resolveKeys(provider, cfg).keys.find((k) => k.fp === fp);
    if (!key) return json({ error: "key পাওয়া যায়নি" }, 400);

    const model = effectiveModels(provider, cfg)[0];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let status = 0;
    try {
      const res = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key.value}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Reply with the single word: ok" }],
        }),
        signal: ctrl.signal,
      });
      status = res.status;
      await res.text().catch(() => "");
    } catch {
      status = 0;
    } finally {
      clearTimeout(timer);
    }
    return json({ ok: status === 200, status, message: testMessage(status), model });
  }

  return json({ error: "অজানা কাজ" }, 400);
}
