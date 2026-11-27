import {
  PROVIDERS,
  getKeys,
  getModels,
  getOrder,
  type ProviderDef,
} from "./providers";

export type Candidate = {
  id: string; // provider:model:keyNumber
  provider: ProviderDef;
  model: string;
  key: string;
  keyNumber: number; // 1 থেকে শুরু
};

// কোন candidate কখন পর্যন্ত বিশ্রামে (লিমিট/এরর)। সার্ভার চালু থাকা পর্যন্ত মনে থাকে।
const cooldowns = new Map<string, number>();

function allCandidates(): Candidate[] {
  const list: Candidate[] = [];
  for (const id of getOrder()) {
    const provider = PROVIDERS.find((p) => p.id === id);
    if (!provider) continue;
    const keys = getKeys(provider);
    for (const model of getModels(provider)) {
      keys.forEach((key, i) => {
        list.push({
          id: `${provider.id}:${model}:${i + 1}`,
          provider,
          model,
          key,
          keyNumber: i + 1,
        });
      });
    }
  }
  return list;
}

// চেষ্টার ক্রম। সবাই বিশ্রামে থাকলে তবুও সবগুলো চেষ্টা হবে।
export function buildCandidates(): Candidate[] {
  const all = allCandidates();
  const now = Date.now();
  const ready = all.filter((c) => (cooldowns.get(c.id) ?? 0) <= now);
  return ready.length ? ready : all;
}

export function markFailure(
  c: Candidate,
  status: number,
  retryAfter: string | null
) {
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

export function describeProviders() {
  const now = Date.now();
  const order = getOrder();
  return PROVIDERS.map((p) => {
    const keys = getKeys(p);
    const models = getModels(p);
    const items = models.flatMap((model) =>
      keys.map((_, i) => {
        const until = cooldowns.get(`${p.id}:${model}:${i + 1}`) ?? 0;
        return {
          model,
          keyNumber: i + 1,
          cooldownSeconds: until > now ? Math.ceil((until - now) / 1000) : 0,
        };
      })
    );
    return {
      id: p.id,
      name: p.name,
      keyCount: keys.length,
      models,
      position: order.indexOf(p.id) + 1, // 0 মানে ক্রমে নেই
      items,
    };
  });
}
