import { createHash } from "crypto";
import {
  PROVIDERS,
  findProvider,
  getEnvKeys,
  getEnvModels,
  getEnvOrder,
  type ProviderDef,
} from "./providers";
import { loadConfig, type StoredConfig } from "./store";
import { decrypt } from "./crypto";

export type ResolvedKey = {
  value: string;
  source: "env" | "stored";
  last4: string;
  fp: string; // key-এর আঙুলের ছাপ (key নিজে নয়)
  storedIndex?: number;
};

export type Candidate = {
  id: string; // provider:model:fingerprint
  provider: ProviderDef;
  model: string;
  key: string;
};

const fingerprint = (k: string) =>
  createHash("sha256").update(k).digest("hex").slice(0, 8);

// কোন candidate কখন পর্যন্ত বিশ্রামে (লিমিট/এরর)। সার্ভার চালু থাকা পর্যন্ত মনে থাকে।
const cooldowns = new Map<string, number>();

export function resolveKeys(p: ProviderDef, cfg: StoredConfig) {
  const keys: ResolvedKey[] = [];
  const broken: { storedIndex: number; last4: string }[] = [];
  const seen = new Set<string>();

  for (const value of getEnvKeys(p)) {
    const fp = fingerprint(value);
    if (seen.has(fp)) continue;
    seen.add(fp);
    keys.push({ value, source: "env", last4: value.slice(-4), fp });
  }

  (cfg.keys[p.id] ?? []).forEach((entry, i) => {
    try {
      const value = decrypt(entry.enc);
      const fp = fingerprint(value);
      if (seen.has(fp)) return;
      seen.add(fp);
      keys.push({ value, source: "stored", last4: value.slice(-4), fp, storedIndex: i });
    } catch {
      broken.push({ storedIndex: i, last4: entry.last4 });
    }
  });

  return { keys, broken };
}

export function effectiveOrder(cfg: StoredConfig): string[] {
  const order = cfg.order?.length ? cfg.order : getEnvOrder();
  return order.filter((id) => Boolean(findProvider(id)));
}

export function effectiveModels(p: ProviderDef, cfg: StoredConfig): string[] {
  const m = cfg.models?.[p.id];
  return m?.length ? m : getEnvModels(p);
}

// চেষ্টার ক্রম। সবাই বিশ্রামে থাকলে তবুও সবগুলো চেষ্টা হবে।
export async function buildCandidates(): Promise<Candidate[]> {
  const cfg = await loadConfig();
  const all: Candidate[] = [];

  for (const id of effectiveOrder(cfg)) {
    const provider = findProvider(id);
    if (!provider) continue;
    const { keys } = resolveKeys(provider, cfg);
    for (const model of effectiveModels(provider, cfg)) {
      for (const k of keys) {
        all.push({ id: `${provider.id}:${model}:${k.fp}`, provider, model, key: k.value });
      }
    }
  }

  const now = Date.now();
  const ready = all.filter((c) => (cooldowns.get(c.id) ?? 0) <= now);
  return ready.length ? ready : all;
}

export function markFailure(c: Candidate, status: number, retryAfter: string | null) {
  let seconds = 30;
  if (status === 429) {
    const ra = Number(retryAfter);
    seconds = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 3600) : 90;
  } else if (status === 401 || status === 403) {
    seconds = 3600; // key ভুল বা অনুমতি নেই
  } else if (status === 400 || status === 404) {
    seconds = 300; // মডেলের নাম ভুল হতে পারে
  }
  cooldowns.set(c.id, Date.now() + seconds * 1000);
}

export function resetCooldowns() {
  cooldowns.clear();
}

// Admin পেজের জন্য তথ্য। key-এর পুরো মান কখনো বের হয় না, শুধু শেষ ৪ অক্ষর।
export async function describeProviders() {
  const cfg = await loadConfig();
  const order = effectiveOrder(cfg);
  const now = Date.now();

  const providers = PROVIDERS.map((p) => {
    const models = effectiveModels(p, cfg);
    const { keys, broken } = resolveKeys(p, cfg);
    return {
      id: p.id,
      name: p.name,
      enabled: order.includes(p.id),
      models,
      defaultModel: p.defaultModel,
      keys: keys.map((k) => {
        const until = Math.max(
          0,
          ...models.map((m) => cooldowns.get(`${p.id}:${m}:${k.fp}`) ?? 0)
        );
        return {
          fp: k.fp,
          last4: k.last4,
          source: k.source,
          storedIndex: k.storedIndex ?? null,
          cooldownSeconds: until > now ? Math.ceil((until - now) / 1000) : 0,
        };
      }),
      broken,
    };
  });

  return { order, providers };
}
