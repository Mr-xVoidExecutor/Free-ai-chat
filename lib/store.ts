// Upstash Redis (REST) দিয়ে সেটিংস রাখা। আলাদা প্যাকেজ লাগে না।
// Vercel Marketplace থেকে Upstash যোগ করলে KV_REST_API_* নামে ভেরিয়েবল আসে, সেটাও চলবে।

const REDIS_KEY = "free-ai-chat:config";
const CACHE_MS = 15000;

export type StoredKey = { enc: string; last4: string; addedAt: number };

export type StoredConfig = {
  keys: Record<string, StoredKey[]>;
  order?: string[];
  models?: Record<string, string[]>;
};

function redisUrl() {
  return process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
}
function redisToken() {
  return process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
}

export function redisConfigured(): boolean {
  return Boolean(redisUrl() && redisToken());
}

async function command(args: string[]): Promise<unknown> {
  const res = await fetch(redisUrl(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${redisToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error ?? `Redis ${res.status}`);
  }
  return data.result;
}

let cache: { at: number; value: StoredConfig } | null = null;

function normalize(raw: unknown): StoredConfig {
  const v = (raw && typeof raw === "object" ? raw : {}) as Partial<StoredConfig>;
  return {
    keys: v.keys && typeof v.keys === "object" ? v.keys : {},
    order: Array.isArray(v.order) ? v.order : undefined,
    models: v.models && typeof v.models === "object" ? v.models : undefined,
  };
}

export async function loadConfig(force = false): Promise<StoredConfig> {
  if (!redisConfigured()) return { keys: {} };
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const raw = await command(["GET", REDIS_KEY]);
    const value = normalize(typeof raw === "string" ? JSON.parse(raw) : null);
    cache = { at: Date.now(), value };
    return value;
  } catch (e) {
    console.warn("[store] Redis থেকে পড়া যায়নি", e);
    return cache?.value ?? { keys: {} };
  }
}

export async function saveConfig(cfg: StoredConfig): Promise<void> {
  await command(["SET", REDIS_KEY, JSON.stringify(cfg)]);
  cache = { at: Date.now(), value: cfg };
}
