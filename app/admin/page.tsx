"use client";

import { useEffect, useState } from "react";

type Item = { model: string; keyNumber: number; cooldownSeconds: number };
type Provider = {
  id: string;
  name: string;
  keyCount: number;
  models: string[];
  position: number;
  items: Item[];
};

export default function AdminPage() {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [protectedByPassword, setProtectedByPassword] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/status", {
        headers: { "x-app-password": localStorage.getItem("fac:password") ?? "" },
        cache: "no-store",
      });
      if (res.status === 401) {
        setError("পাসওয়ার্ড লাগবে। চ্যাট পেজে গিয়ে একবার পাসওয়ার্ড দিন, তারপর ফিরে আসুন।");
        setProviders(null);
        return;
      }
      const data = await res.json();
      setProviders(data.providers);
      setProtectedByPassword(Boolean(data.passwordProtected));
    } catch {
      setError("স্ট্যাটাস আনা যায়নি।");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const active = providers
    ?.filter((p) => p.position > 0 && p.keyCount > 0)
    .sort((a, b) => a.position - b.position);

  return (
    <div className="page">
      <p>
        <a href="/">← চ্যাটে ফিরুন</a>
      </p>
      <h1>স্ট্যাটাস</h1>
      <p className="sub">
        কোন প্রোভাইডারে কয়টা key আছে এবং কোনটা এখন বিশ্রামে (লিমিট শেষ) তা এখানে দেখা যায়।
      </p>

      {error && <p className="bad">{error}</p>}

      {providers && !protectedByPassword && (
        <p className="warn">
          সতর্কতা: APP_PASSWORD সেট নেই। সাইট পাবলিক হলে অন্যরা আপনার ফ্রি key ব্যবহার করে ফেলতে পারে।
        </p>
      )}

      {active && (
        <p>
          চেষ্টার ক্রম: {active.length ? active.map((p) => p.name).join(" → ") : "কোনো key নেই"}
        </p>
      )}

      {providers?.map((p) => {
        const resting = p.items.filter((i) => i.cooldownSeconds > 0);
        return (
          <section key={p.id} className="prov">
            <h2>{p.name}</h2>
            <p>
              {p.keyCount === 0 ? (
                <span className="bad">key নেই</span>
              ) : (
                <span className="ok">{p.keyCount}টা key</span>
              )}
              {p.position === 0 && p.keyCount > 0 && (
                <span className="warn"> · PROVIDER_ORDER-এ নেই, ব্যবহার হবে না</span>
              )}
            </p>
            <p>মডেল: {p.models.join(", ")}</p>
            {resting.map((r) => (
              <p key={`${r.model}-${r.keyNumber}`} className="warn">
                key {r.keyNumber} ({r.model}) বিশ্রামে, আরও {r.cooldownSeconds} সেকেন্ড
              </p>
            ))}
          </section>
        );
      })}

      <p>
        <button className="btn secondary" onClick={load} disabled={loading}>
          আবার দেখুন
        </button>
      </p>
    </div>
  );
}
