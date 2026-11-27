"use client";

import { useCallback, useEffect, useState } from "react";

type KeyInfo = {
  fp: string;
  last4: string;
  source: "env" | "stored";
  storedIndex: number | null;
  cooldownSeconds: number;
};
type Provider = {
  id: string;
  name: string;
  enabled: boolean;
  models: string[];
  defaultModel: string;
  keys: KeyInfo[];
  broken: { storedIndex: number; last4: string }[];
};
type Snapshot = {
  status: { redis: boolean; encryption: boolean; password: boolean };
  order: string[];
  providers: Provider[];
};

const PASSWORD_KEY = "fac:password";

export default function AdminPage() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [needPassword, setNeedPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (method: "GET" | "POST", body?: object) => {
    const res = await fetch("/api/admin", {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-app-password": localStorage.getItem(PASSWORD_KEY) ?? "",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  }, []);

  const load = useCallback(async () => {
    const r = await call("GET");
    if (r.status === 401) {
      setNeedPassword(true);
      return;
    }
    if (!r.ok) {
      setError(r.json.error ?? "লোড করা যায়নি");
      return;
    }
    setNeedPassword(false);
    setError("");
    setData(r.json);
  }, [call]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(body: object, success?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await call("POST", body);
      if (r.status === 401) {
        setNeedPassword(true);
        return null;
      }
      if (!r.ok) {
        setError(r.json.error ?? "কাজটা হয়নি");
        return null;
      }
      if (r.json.providers) setData(r.json);
      if (success) setNotice(success);
      return r.json;
    } finally {
      setBusy(false);
    }
  }

  function savePassword(e: React.FormEvent) {
    e.preventDefault();
    localStorage.setItem(PASSWORD_KEY, passwordInput);
    setPasswordInput("");
    setNeedPassword(false);
    load();
  }

  const status = data?.status;
  const canEdit = Boolean(status?.redis && status?.encryption && status?.password);

  const moveInOrder = (id: string, dir: -1 | 1) => {
    if (!data) return;
    const next = [...data.order];
    const i = next.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    act({ action: "setOrder", order: next });
  };

  const removeFromOrder = (id: string) => {
    if (!data) return;
    act({ action: "setOrder", order: data.order.filter((x) => x !== id) });
  };

  const addToOrder = (id: string) => {
    if (!data) return;
    act({ action: "setOrder", order: [...data.order, id] });
  };

  const byId = (id: string) => data?.providers.find((p) => p.id === id);
  const disabled = data?.providers.filter((p) => !p.enabled) ?? [];

  return (
    <div className="page">
      <p>
        <a href="/">← চ্যাটে ফিরুন</a>
      </p>
      <h1>সেটিংস</h1>
      <p className="sub">
        এখানে API key যোগ-মোছা, চেষ্টার ক্রম ও মডেল বদলানো যায়। key এনক্রিপ্ট হয়ে সংরক্ষিত হয়,
        পুরোটা আর দেখা যায় না।
      </p>

      {error && <p className="bad">{error}</p>}
      {notice && <p className="ok">{notice}</p>}

      {status && !status.password && (
        <p className="warn">
          APP_PASSWORD সেট নেই। Vercel-এর Environment Variables-এ সেট করে Redeploy করুন, তারপর এই পেজ চলবে।
        </p>
      )}
      {status && status.password && !status.redis && (
        <p className="warn">
          Upstash Redis যুক্ত নেই, তাই এখান থেকে key সংরক্ষণ হবে না। README-র &quot;Redis যুক্ত করুন&quot; ধাপ দেখুন।
          Environment Variables-এ দেওয়া key আগের মতোই কাজ করবে।
        </p>
      )}
      {status && status.password && status.redis && !status.encryption && (
        <p className="warn">
          ENCRYPTION_SECRET সেট নেই (কমপক্ষে ১৬ অক্ষর)। সেট না করলে key সংরক্ষণ করা যাবে না।
        </p>
      )}

      {data && (
        <>
          <section className="card">
            <h2>চেষ্টার ক্রম</h2>
            <p className="hint">উপর থেকে নিচে চেষ্টা হবে। key নেই এমন প্রোভাইডার নিজে থেকে বাদ যায়।</p>
            {data.order.map((id, i) => {
              const p = byId(id);
              if (!p) return null;
              return (
                <div className="row" key={id}>
                  <span className="grow">
                    {i + 1}. {p.name}{" "}
                    <span className={p.keys.length ? "ok" : "bad"}>
                      ({p.keys.length ? `${p.keys.length}টা key` : "key নেই"})
                    </span>
                  </span>
                  <button className="mini" disabled={busy || !canEdit || i === 0} onClick={() => moveInOrder(id, -1)} aria-label="উপরে নিন">
                    ↑
                  </button>
                  <button className="mini" disabled={busy || !canEdit || i === data.order.length - 1} onClick={() => moveInOrder(id, 1)} aria-label="নিচে নিন">
                    ↓
                  </button>
                  <button className="mini" disabled={busy || !canEdit || data.order.length === 1} onClick={() => removeFromOrder(id)}>
                    বাদ দিন
                  </button>
                </div>
              );
            })}
            {disabled.length > 0 && (
              <>
                <p className="hint">ক্রমে নেই:</p>
                {disabled.map((p) => (
                  <div className="row" key={p.id}>
                    <span className="grow">{p.name}</span>
                    <button className="mini" disabled={busy || !canEdit} onClick={() => addToOrder(p.id)}>
                      যোগ করুন
                    </button>
                  </div>
                ))}
              </>
            )}
            <p>
              <button className="btn secondary" disabled={busy} onClick={() => act({ action: "resetCooldowns" }, "সব বিশ্রাম মুছে দেওয়া হয়েছে।")}>
                সব বিশ্রাম মুছুন
              </button>
            </p>
          </section>

          {data.providers.map((p) => (
            <ProviderCard key={p.id} p={p} canEdit={canEdit} busy={busy} act={act} />
          ))}
        </>
      )}

      <p>
        <button className="btn secondary" onClick={load} disabled={busy}>
          আবার দেখুন
        </button>
      </p>

      {needPassword && (
        <div className="gate">
          <form onSubmit={savePassword}>
            <strong>পাসওয়ার্ড দিন</strong>
            <input type="password" value={passwordInput} onChange={(e) => setPasswordInput(e.target.value)} autoFocus />
            <button className="btn" type="submit">
              সেভ করুন
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function ProviderCard({
  p,
  canEdit,
  busy,
  act,
}: {
  p: Provider;
  canEdit: boolean;
  busy: boolean;
  act: (body: object, success?: string) => Promise<unknown>;
}) {
  const [newKey, setNewKey] = useState("");
  const [models, setModels] = useState(p.models.join(", "));
  const [testResult, setTestResult] = useState<Record<string, string>>({});

  useEffect(() => {
    setModels(p.models.join(", "));
  }, [p.models]);

  async function addKey() {
    const r = await act({ action: "addKey", providerId: p.id, key: newKey }, `${p.name}-এ key যোগ হয়েছে।`);
    if (r) setNewKey("");
  }

  async function testKey(fp: string) {
    setTestResult((t) => ({ ...t, [fp]: "পরীক্ষা চলছে..." }));
    const r = (await act({ action: "testKey", providerId: p.id, fp })) as
      | { ok: boolean; message: string; model: string }
      | null;
    setTestResult((t) => ({
      ...t,
      [fp]: r ? `${r.ok ? "✓" : "✗"} ${r.message} (${r.model})` : "পরীক্ষা হয়নি",
    }));
  }

  function saveModels() {
    const list = models
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    act({ action: "setModels", providerId: p.id, models: list }, `${p.name}-এর মডেল সেভ হয়েছে।`);
  }

  return (
    <section className="card">
      <h2>{p.name}</h2>

      {p.keys.length === 0 && p.broken.length === 0 && <p className="hint">কোনো key নেই।</p>}

      {p.keys.map((k) => (
        <div key={k.fp}>
          <div className="row">
            <span className="grow">
              ••••{k.last4} <span className="tag">{k.source === "env" ? "Environment" : "সংরক্ষিত"}</span>
              {k.cooldownSeconds > 0 && <span className="warn"> বিশ্রামে {k.cooldownSeconds}s</span>}
            </span>
            <button className="mini" disabled={busy || !canEdit} onClick={() => testKey(k.fp)}>
              পরীক্ষা
            </button>
            {k.source === "stored" && k.storedIndex !== null && (
              <button
                className="mini"
                disabled={busy || !canEdit}
                onClick={() => {
                  if (confirm(`••••${k.last4} key মুছবেন?`)) {
                    act({ action: "removeKey", providerId: p.id, storedIndex: k.storedIndex }, "key মোছা হয়েছে।");
                  }
                }}
              >
                মুছুন
              </button>
            )}
          </div>
          {testResult[k.fp] && <p className="hint">{testResult[k.fp]}</p>}
        </div>
      ))}

      {p.broken.map((b) => (
        <div className="row" key={`broken-${b.storedIndex}`}>
          <span className="grow bad">••••{b.last4} পড়া যায়নি (ENCRYPTION_SECRET বদলেছে?)</span>
          <button
            className="mini"
            disabled={busy || !canEdit}
            onClick={() => act({ action: "removeKey", providerId: p.id, storedIndex: b.storedIndex }, "নষ্ট key মোছা হয়েছে।")}
          >
            মুছুন
          </button>
        </div>
      ))}

      <div className="row">
        <input
          className="field grow"
          type="password"
          autoComplete="off"
          placeholder="নতুন key পেস্ট করুন"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          disabled={!canEdit}
        />
        <button className="btn" disabled={busy || !canEdit || !newKey.trim()} onClick={addKey}>
          যোগ করুন
        </button>
      </div>

      <div className="row">
        <input
          className="field grow"
          placeholder={p.defaultModel}
          value={models}
          onChange={(e) => setModels(e.target.value)}
          disabled={!canEdit}
          aria-label={`${p.name}-এর মডেল`}
        />
        <button className="btn secondary" disabled={busy || !canEdit} onClick={saveModels}>
          মডেল সেভ
        </button>
      </div>
      <p className="hint">মডেল কমা দিয়ে একাধিক দেওয়া যায়। ফাঁকা রেখে সেভ করলে ডিফল্টে ফিরবে।</p>
    </section>
  );
}
