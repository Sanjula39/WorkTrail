/**
 * How WorkTrail gets into Jira, decided from .env.local:
 * - "demo":     WORKTRAIL_DEMO=1, made-up sample tickets, no Jira at all
 * - "oauth":    Sign in with Atlassian; everyone sees only their own tickets
 * - "personal": one person's API token from .env.local (for running on your own PC)
 * - "setup":    nothing configured yet
 */
export type Mode = "demo" | "oauth" | "personal" | "setup";

export function mode(): Mode {
  if (process.env.WORKTRAIL_DEMO === "1") return "demo";
  if (
    process.env.ATLASSIAN_CLIENT_ID?.trim() &&
    process.env.ATLASSIAN_CLIENT_SECRET?.trim() &&
    (process.env.WORKTRAIL_SECRET?.trim().length ?? 0) >= 32
  ) {
    return "oauth";
  }
  if (jiraDomain() && process.env.JIRA_EMAIL?.trim() && process.env.JIRA_API_TOKEN?.trim()) return "personal";
  return "setup";
}

/** "your-team.atlassian.net" from JIRA_DOMAIN, however it was written. */
export function jiraDomain(): string | null {
  return (
    process.env.JIRA_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase() || null
  );
}

export function baseUrl(): URL | null {
  const base = process.env.WORKTRAIL_BASE_URL?.trim();
  if (!base) return null;
  try {
    return new URL(base);
  } catch {
    return null;
  }
}
