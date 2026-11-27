// OpenAI-compatible endpoint আছে এমন প্রোভাইডারের তালিকা।
// নতুন প্রোভাইডার যোগ করতে এখানে একটা অবজেক্ট বাড়ান।

export type ProviderDef = {
  id: string;
  name: string;
  baseUrl: string;
  keyEnv: string; // XXX_API_KEY (একটি) বা XXX_API_KEYS (একাধিক)
  modelEnv: string;
  defaultModel: string;
};

export const PROVIDERS: ProviderDef[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL",
    defaultModel: "gemini-2.5-flash",
  },
  {
    id: "groq",
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    defaultModel: "llama-3.3-70b-versatile",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    baseUrl: "https://api.cerebras.ai/v1",
    keyEnv: "CEREBRAS_API_KEY",
    modelEnv: "CEREBRAS_MODEL",
    defaultModel: "gpt-oss-120b",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    defaultModel: "openrouter/free",
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    keyEnv: "NVIDIA_API_KEY",
    modelEnv: "NVIDIA_MODEL",
    defaultModel: "nvidia/nemotron-3-ultra-550b-a55b",
  },
  {
    id: "mistral",
    name: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    keyEnv: "MISTRAL_API_KEY",
    modelEnv: "MISTRAL_MODEL",
    defaultModel: "mistral-small-latest",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    keyEnv: "DEEPSEEK_API_KEY",
    modelEnv: "DEEPSEEK_MODEL",
    defaultModel: "deepseek-chat",
  },
  {
    id: "vercel",
    name: "Vercel AI Gateway",
    baseUrl: "https://ai-gateway.vercel.sh/v1",
    keyEnv: "VERCEL_API_KEY",
    modelEnv: "VERCEL_MODEL",
    defaultModel: "google/gemini-2.5-flash-lite",
  },
];

export const DEFAULT_ORDER = [
  "gemini",
  "groq",
  "cerebras",
  "openrouter",
  "nvidia",
  "mistral",
];

export function splitList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function findProvider(id: string): ProviderDef | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

// .env / Vercel Environment Variables থেকে আসা key
export function getEnvKeys(p: ProviderDef): string[] {
  const all = [
    ...splitList(process.env[p.keyEnv]),
    ...splitList(process.env[`${p.keyEnv}S`]),
  ];
  return Array.from(new Set(all));
}

export function getEnvModels(p: ProviderDef): string[] {
  const m = splitList(process.env[p.modelEnv]);
  return m.length ? m : [p.defaultModel];
}

export function getEnvOrder(): string[] {
  const o = splitList(process.env.PROVIDER_ORDER);
  return o.length ? o : DEFAULT_ORDER;
}
