"use client";

import { useEffect, useRef, useState } from "react";

type Msg = { role: "user" | "assistant"; content: string; by?: string };

const HISTORY_KEY = "fac:history";
const PASSWORD_KEY = "fac:password";

export default function Page() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [needPassword, setNeedPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setMsgs(JSON.parse(saved));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(msgs.slice(-60)));
    } catch {
      /* ignore */
    }
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;

    const before = msgs;
    const history: Msg[] = [...before, { role: "user", content: text }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = "";
    let by: string | undefined;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-password": localStorage.getItem(PASSWORD_KEY) ?? "",
        },
        body: JSON.stringify({
          messages: history.map(({ role, content }) => ({ role, content })),
        }),
        signal: ctrl.signal,
      });

      if (res.status === 401) {
        setMsgs(before);
        setInput(text);
        setNeedPassword(true);
        return;
      }

      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        setMsgs([
          ...history,
          { role: "assistant", content: j?.error ?? "সার্ভারে সমস্যা হয়েছে।" },
        ]);
        return;
      }

      by = `${res.headers.get("x-provider")} / ${res.headers.get("x-model")}`;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMsgs([...history, { role: "assistant", content: acc, by }]);
      }
      if (!acc) {
        setMsgs([...history, { role: "assistant", content: "(খালি উত্তর এসেছে)", by }]);
      }
    } catch {
      if (ctrl.signal.aborted) {
        setMsgs([...history, { role: "assistant", content: acc || "(থামানো হয়েছে)", by }]);
      } else {
        setMsgs([
          ...history,
          { role: "assistant", content: "নেটওয়ার্কে সমস্যা। আবার চেষ্টা করুন।" },
        ]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function clearChat() {
    abortRef.current?.abort();
    setMsgs([]);
  }

  function savePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      localStorage.setItem(PASSWORD_KEY, passwordInput);
    } catch {
      /* ignore */
    }
    setPasswordInput("");
    setNeedPassword(false);
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Free AI Chat</h1>
        <nav>
          <button className="linkbtn" onClick={clearChat}>
            নতুন চ্যাট
          </button>
          <a href="/admin">স্ট্যাটাস</a>
        </nav>
      </header>

      <main className="messages" aria-live="polite">
        {msgs.length === 0 && (
          <p className="empty">
            প্রশ্ন লিখুন। একটা মডেলের লিমিট শেষ হলে পরেরটা নিজে থেকে উত্তর দেবে।
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.content || (busy && i === msgs.length - 1 ? "লিখছে..." : "")}
            {m.by && <div className="by">{m.by}</div>}
          </div>
        ))}
        <div ref={endRef} />
      </main>

      <div className="composer">
        <textarea
          value={input}
          rows={1}
          placeholder="এখানে লিখুন"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        {busy ? (
          <button className="btn secondary" onClick={() => abortRef.current?.abort()}>
            থামান
          </button>
        ) : (
          <button className="btn" onClick={send} disabled={!input.trim()}>
            পাঠান
          </button>
        )}
      </div>

      {needPassword && (
        <div className="gate">
          <form onSubmit={savePassword}>
            <strong>পাসওয়ার্ড দিন</strong>
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              autoFocus
            />
            <button className="btn" type="submit">
              সেভ করুন
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
