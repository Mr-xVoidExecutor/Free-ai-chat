import { buildCandidates, markFailure } from "@/lib/chain";
import { checkAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

type Msg = { role: "user" | "assistant" | "system"; content: string };

const FIRST_TOKEN_TIMEOUT_MS = 25000; // এর মধ্যে প্রথম অক্ষর না এলে পরেরটায় যাবে
const MAX_MESSAGES = 30;
const MAX_CHARS = 8000;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function cleanMessages(input: unknown): Msg[] | null {
  if (!Array.isArray(input)) return null;
  const out: Msg[] = [];
  for (const m of input.slice(-MAX_MESSAGES)) {
    if (!m || typeof m.content !== "string") continue;
    if (m.role !== "user" && m.role !== "assistant") continue;
    out.push({ role: m.role, content: m.content.slice(0, MAX_CHARS) });
  }
  if (!out.length || out[out.length - 1].role !== "user") return null;
  return out;
}

function parseLine(line: string): string | null {
  const t = line.trim();
  if (!t.startsWith("data:")) return null;
  const data = t.slice(5).trim();
  if (!data || data === "[DONE]") return null;
  try {
    const piece = JSON.parse(data)?.choices?.[0]?.delta?.content;
    return typeof piece === "string" && piece ? piece : null;
  } catch {
    return null;
  }
}

// প্রোভাইডারের SSE স্ট্রিম থেকে শুধু টেক্সট টুকরোগুলো বের করে।
async function* pieces(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const p = parseLine(line);
        if (p) yield p;
      }
    }
    const tail = parseLine(buf);
    if (tail) yield tail;
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* ignore */
    }
  }
}

export async function POST(req: Request) {
  if (!checkAuth(req)) return json({ error: "পাসওয়ার্ড ভুল" }, 401);

  let payload: { messages?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "ভুল রিকোয়েস্ট" }, 400);
  }

  const history = cleanMessages(payload.messages);
  if (!history) return json({ error: "বার্তা ঠিক নেই" }, 400);

  const system = process.env.SYSTEM_PROMPT;
  const messages: Msg[] = system
    ? [{ role: "system", content: system }, ...history]
    : history;

  const candidates = await buildCandidates();
  if (!candidates.length) {
    return json(
      { error: "কোনো API key সেট করা নেই। /admin পেজে key যোগ করুন বা Environment Variables দেখুন।" },
      503
    );
  }

  const enc = new TextEncoder();
  const tried: string[] = [];

  for (const c of candidates) {
    const ctrl = new AbortController();
    const onClientAbort = () => ctrl.abort();
    req.signal.addEventListener("abort", onClientAbort);
    const timer = setTimeout(() => ctrl.abort(), FIRST_TOKEN_TIMEOUT_MS);
    const cleanup = () => {
      clearTimeout(timer);
      req.signal.removeEventListener("abort", onClientAbort);
    };

    try {
      const res = await fetch(`${c.provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${c.key}`,
        },
        body: JSON.stringify({ model: c.model, messages, stream: true }),
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) {
        const detail = await res.text().catch(() => "");
        console.warn(`[fallback] ${c.id} -> ${res.status} ${detail.slice(0, 200)}`);
        markFailure(c, res.status, res.headers.get("retry-after"));
        tried.push(`${c.provider.id}:${res.status}`);
        cleanup();
        continue;
      }

      const it = pieces(res.body);
      const first = await it.next();
      clearTimeout(timer);

      if (first.done) {
        console.warn(`[fallback] ${c.id} -> empty stream`);
        markFailure(c, 502, null);
        tried.push(`${c.provider.id}:empty`);
        cleanup();
        continue;
      }

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(enc.encode(first.value));
          try {
            for await (const p of it) controller.enqueue(enc.encode(p));
          } catch {
            controller.enqueue(enc.encode("\n\n[সংযোগ কেটে গেছে]"));
          }
          cleanup();
          controller.close();
        },
        cancel() {
          cleanup();
          ctrl.abort();
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Provider": c.provider.name,
          "X-Model": c.model,
        },
      });
    } catch (e) {
      cleanup();
      if (req.signal.aborted) return new Response(null, { status: 499 });
      console.warn(`[fallback] ${c.id} -> network/timeout`, e);
      markFailure(c, 0, null);
      tried.push(`${c.provider.id}:timeout`);
    }
  }

  return json(
    {
      error: "সব মডেলের লিমিট শেষ বা সংযোগ হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।",
      tried,
    },
    503
  );
}
