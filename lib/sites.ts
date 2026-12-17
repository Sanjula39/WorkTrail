/** Which Jira sites may sign in. Pure, so it can be tested on its own. */

export interface SiteLike {
  url: string;
}

/**
 * JIRA_DOMAIN as a list: "a.atlassian.net, b.atlassian.net" (commas, semicolons or spaces).
 * Each entry may be written with https:// or a trailing path; only the host is kept, in lower case.
 */
export function parseJiraDomains(value: string | undefined): string[] {
  return [
    ...new Set(
      (value ?? "")
        .split(/[\s,;]+/)
        .map((d) => d.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/**
 * Whether a saved sign-in's site ("https://x.atlassian.net") is still on the allowed list.
 * Checked on every visit, so taking a site out of JIRA_DOMAIN also ends sessions already open for it.
 */
export function siteStillAllowed(siteUrl: string, allowed: string[]): boolean {
  try {
    return allowed.includes(new URL(siteUrl).host.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * The first of the person's Atlassian sites that is on the allowed list, in the list's order,
 * or null when none is. Someone with access to several allowed sites lands on the first one listed.
 */
export function pickAllowedSite<T extends SiteLike>(sites: T[], allowed: string[]): T | null {
  const hostOf = (s: T) => {
    try {
      return new URL(s.url).host.toLowerCase();
    } catch {
      return "";
    }
  };
  for (const host of allowed) {
    const match = sites.find((s) => hostOf(s) === host);
    if (match) return match;
  }
  return null;
}
