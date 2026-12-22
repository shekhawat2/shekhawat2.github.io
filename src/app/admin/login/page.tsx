"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Login failed.");
        return;
      }

      router.push("/admin/feedback");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))',
    backgroundColor: 'var(--surface)',
  };

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">ADMIN · LOGIN</span>
        <h1>Admin <em>login.</em></h1>
        <p>Enter admin password to access feedback submissions.</p>
      </header>

      <section className={`w-full rounded-2xl border p-3 sm:p-4`} style={cardStyle}>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-lg border px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus-visible:ring-2"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--foreground)',
              }}
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="rounded-md px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-70 disabled:cursor-not-allowed"
            style={{ backgroundColor: 'var(--route-accent, var(--accent))' }}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>

          {error && (
            <p className="rounded-lg border px-3 py-2 text-sm" style={{
              borderColor: '#c84646',
              backgroundColor: 'color-mix(in srgb, rgb(200 70 70) 8%, var(--surface))',
              color: '#c84646',
            }}>
              {error}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
