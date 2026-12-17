import { parseJiraDomains } from "./sites.ts";

/** Checks for "Sign in with API token". Pure (no I/O), so they can be tested on their own. */

export interface TokenSignInInput {
  site: string;
  email: string;
  token: string;
}

export type CheckedInput = { ok: true; site: string; email: string; token: string } | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

/**
 * Trims and checks what the person typed. The Jira site must be one of the allowed ones (JIRA_DOMAIN):
 * that keeps strangers out, and means WorkTrail only ever sends a token to those sites.
 * With one allowed site the field may be left empty.
 */
export function checkTokenInput(body: unknown, allowedSites: string[]): CheckedInput {
  const input = (body && typeof body === "object" ? body : {}) as Partial<Record<keyof TokenSignInInput, unknown>>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const typedSite = parseJiraDomains(text(input.site))[0] ?? "";
  const site = typedSite || (allowedSites.length === 1 ? allowedSites[0] : "");
  const email = text(input.email).toLowerCase();
  const token = text(input.token);

  if (!site) return { ok: false, error: "Choose your company's Jira site." };
  if (!allowedSites.includes(site)) {
    return { ok: false, error: "That Jira site isn't one WorkTrail is set up for. Ask the person who runs it to add it." };
  }
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, error: "Enter the email address you use for Jira." };
  if (token.length < 16 || token.length > 512 || /\s/.test(token)) {
    return { ok: false, error: "That doesn't look like an Atlassian API token. Copy it again from your Atlassian account." };
  }
  return { ok: true, site, email, token };
}

/**
 * A small per-address limit on sign-in attempts, so the page can't be used to try tokens in bulk.
 * Kept in memory: on a host with several instances each has its own count, which is fine for this purpose.
 */
export class AttemptLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private readonly max: number;
  private readonly windowMs: number;

  constructor(max = 10, windowMs = 10 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Records an attempt; false when this address has used up its attempts for now. */
  allow(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.hits.size > 5000) this.prune(now);
      return true;
    }
    entry.count++;
    return entry.count <= this.max;
  }

  private prune(now: number) {
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
