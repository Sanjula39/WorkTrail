"use client";

import { useState } from "react";
import { field, primaryButton } from "./ui";

/**
 * "Sign in with API token": the person's Jira site, email and an API token they create in their Atlassian
 * account. The server checks them with Jira and keeps the token encrypted until they sign out.
 */
export default function TokenSignIn({ sites, next, primary }: { sites: string[]; next: string; primary: boolean }) {
  const [site, setSite] = useState(sites[0] ?? "");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site, email, token, next }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; next?: string; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error ?? "Sign-in didn't complete. Try again.");
      setToken("");
      window.location.href = body.next ?? "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in didn't complete. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-left">
      {sites.length > 1 && (
        <label className="block text-xs text-soft">
          Your company&apos;s Jira
          <select value={site} onChange={(e) => setSite(e.target.value)} className={`${field} mt-1 w-full`}>
            {sites.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-xs text-soft">
        Work email
        <input
          type="email"
          required
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className={`${field} mt-1 w-full`}
        />
      </label>
      <label className="block text-xs text-soft">
        <span className="flex items-baseline justify-between">
          API token
          <a
            href="https://id.atlassian.com/manage-profile/security/api-tokens"
            target="_blank"
            rel="noreferrer"
            className="text-sage-ink underline-offset-4 hover:underline"
          >
            Create one ↗
          </a>
        </span>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Paste your Atlassian API token"
          className={`${field} mt-1 w-full`}
        />
      </label>

      {error && (
        <p role="alert" className="rounded-xl bg-sand-wash px-3 py-2 text-sm text-sand-ink">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className={
          primary
            ? `${primaryButton} w-full`
            : "w-full rounded-full border border-line px-4 py-2 text-sm text-ink transition-colors hover:bg-sunk disabled:opacity-60"
        }
      >
        {busy ? "Checking with Jira…" : "Sign in with API token"}
      </button>
      <p className="text-[11px] leading-relaxed text-faint">
        On Atlassian&apos;s page, choose <strong>Create API token</strong>, give it a name like &quot;WorkTrail&quot; and copy
        it here. WorkTrail only reads your tickets. Your token is stored encrypted and deleted when you sign out. An API
        token can do anything your account can, so only use it on a WorkTrail you trust.
      </p>
    </form>
  );
}
