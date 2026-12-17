import { parseJiraDomains } from "./sites.ts";

/**
 * How WorkTrail gets into Jira, decided from .env.local (or the host's environment variables):
 * - "demo":     WORKTRAIL_DEMO=1, made-up sample tickets, no Jira at all
 * - "signin":   everyone signs in and sees only their own tickets, with either
 *               "Sign in with Atlassian" (needs an Atlassian OAuth app) or their own Jira API token
 * - "personal": one person's API token from .env.local, no sign-in page (only on your own PC)
 * - "setup":    nothing configured yet
 */
export type Mode = "demo" | "signin" | "personal" | "setup";

/** WORKTRAIL_SECRET signs sessions and encrypts saved tokens; every sign-in method needs it. */
export const secretReady = () => (process.env.WORKTRAIL_SECRET?.trim().length ?? 0) >= 32;

/** "Sign in with Atlassian": an Atlassian OAuth 2.0 (3LO) app is configured. */
export function oauthEnabled(): boolean {
  return Boolean(secretReady() && process.env.ATLASSIAN_CLIENT_ID?.trim() && process.env.ATLASSIAN_CLIENT_SECRET?.trim());
}

/**
 * "Sign in with API token": on whenever WORKTRAIL_SECRET and JIRA_DOMAIN are set,
 * unless switched off with WORKTRAIL_TOKEN_SIGNIN=0.
 */
export function tokenSignInEnabled(): boolean {
  return secretReady() && jiraDomains().length > 0 && process.env.WORKTRAIL_TOKEN_SIGNIN?.trim() !== "0";
}

export function mode(): Mode {
  if (process.env.WORKTRAIL_DEMO === "1") return "demo";
  if (oauthEnabled() || tokenSignInEnabled()) return "signin";
  // The personal mode has no sign-in page, so it is never allowed on a hosted site like Vercel:
  // anyone who found the address would see that person's tickets.
  if (!onVercel() && jiraDomain() && process.env.JIRA_EMAIL?.trim() && process.env.JIRA_API_TOKEN?.trim()) return "personal";
  return "setup";
}

export const onVercel = () => Boolean(process.env.VERCEL);

/** The addresses Vercel serves this deployment on (production, this deployment, and its branch). */
export function vercelHosts(): string[] {
  return [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .map((h) => h?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
    .filter((h): h is string => Boolean(h));
}

/** Every Jira site allowed to sign in, from JIRA_DOMAIN ("a.atlassian.net, b.atlassian.net"). */
export function jiraDomains(): string[] {
  return parseJiraDomains(process.env.JIRA_DOMAIN);
}

/** The first site in JIRA_DOMAIN: the one the personal API token mode reads from. */
export function jiraDomain(): string | null {
  return jiraDomains()[0] ?? null;
}

/**
 * WorkTrail's one public address, used for the Atlassian callback and redirects.
 * WORKTRAIL_BASE_URL if set; on Vercel's production deployment, its production domain; otherwise
 * null, and the address the browser opened is used.
 */
export function baseUrl(): URL | null {
  const production =
    process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "";
  const base = process.env.WORKTRAIL_BASE_URL?.trim() || production;
  if (!base) return null;
  try {
    return new URL(base);
  } catch {
    return null;
  }
}
