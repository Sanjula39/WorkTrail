import { cookies } from "next/headers";
import { jiraApiBase, refreshTokens } from "./oauth";
import { jiraDomain, jiraDomains, mode } from "./mode";
import { siteStillAllowed } from "./sites.ts";
import { SESSION_COOKIE, verifySessionToken } from "./session";
import { getUser, seal, unseal, updateUser, type StoredUser } from "./store";

export interface Viewer {
  /** Key for this person's saved settings and history */
  owner: string;
  accountId: string | null;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  site: { name: string; url: string };
}

export interface JiraAccess {
  /** Site host for browse links, e.g. your-team.atlassian.net */
  host: string;
  /** REST v3 base without a trailing slash */
  api: string;
  headers: Record<string, string>;
}

/** The signed-in person (sign-in mode only). */
export async function currentUser(): Promise<StoredUser | null> {
  if (mode() !== "signin") return null;
  const claims = verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await getUser(claims.accountId);
  if (!user || (user.sessionVersion ?? 0) !== claims.version) return null;
  // A site taken out of JIRA_DOMAIN ends the sessions already open for it.
  return siteStillAllowed(user.site.url, jiraDomains()) ? user : null;
}

const refreshing = new Map<string, Promise<string | null>>();

/** A valid access token, refreshing it (once per person at a time) when close to expiry. */
async function accessToken(user: StoredUser): Promise<string | null> {
  const atlassian = user.atlassian;
  if (!atlassian) return null;
  if (atlassian.expiresAt - Date.now() > 60_000) return unseal(atlassian.accessToken);
  const pending = refreshing.get(user.accountId);
  if (pending) return pending;
  const job = (async () => {
    const refresh = atlassian.refreshToken ? unseal(atlassian.refreshToken) : null;
    if (!refresh) return null;
    try {
      const tokens = await refreshTokens(refresh);
      await updateUser(user.accountId, (u) => ({
        ...u,
        atlassian: {
          accessToken: seal(tokens.accessToken),
          refreshToken: tokens.refreshToken ? seal(tokens.refreshToken) : (u.atlassian?.refreshToken ?? null),
          expiresAt: tokens.expiresAt,
        },
      }));
      return tokens.accessToken;
    } catch (err) {
      console.warn("[auth] Atlassian token refresh failed:", err);
      return null;
    }
  })().finally(() => refreshing.delete(user.accountId));
  refreshing.set(user.accountId, job);
  return job;
}

const JSON_HEADERS = { Accept: "application/json", "Content-Type": "application/json" };

/** Jira REST access with an Atlassian email and API token (Basic auth on the site's own address). */
export function tokenAccess(host: string, email: string, token: string): JiraAccess {
  return {
    host,
    api: `https://${host}/rest/api/3`,
    headers: { Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`, ...JSON_HEADERS },
  };
}

function personalAccess(): JiraAccess | null {
  const host = jiraDomain();
  const email = process.env.JIRA_EMAIL?.trim();
  const token = process.env.JIRA_API_TOKEN?.trim();
  if (!host || !email || !token) return null;
  return tokenAccess(host, email, token);
}

export async function getJiraAccess(): Promise<JiraAccess | null> {
  const m = mode();
  if (m === "personal") return personalAccess();
  if (m !== "signin") return null;
  const user = await currentUser();
  if (!user) return null;
  if (user.method === "token") {
    const email = user.apiToken ? unseal(user.apiToken.email) : null;
    const token = user.apiToken ? unseal(user.apiToken.token) : null;
    return email && token ? tokenAccess(new URL(user.site.url).host, email, token) : null;
  }
  const token = await accessToken(user);
  if (!token) return null;
  return {
    host: new URL(user.site.url).host,
    api: jiraApiBase(user.site.cloudId),
    headers: { Authorization: `Bearer ${token}`, ...JSON_HEADERS },
  };
}

let personalMe: Promise<Viewer | null> | null = null;

/** Who is looking at WorkTrail right now, in any mode. */
export async function currentViewer(): Promise<Viewer | null> {
  const m = mode();
  if (m === "demo") {
    return {
      owner: "demo",
      accountId: "demo-me",
      name: "Demo User",
      email: null,
      avatarUrl: null,
      site: { name: "Sample Jira", url: "https://example.atlassian.net" },
    };
  }
  if (m === "signin") {
    const user = await currentUser();
    return (
      user && {
        owner: `oauth:${user.accountId}`,
        accountId: user.accountId,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        site: { name: user.site.name, url: user.site.url },
      }
    );
  }
  if (m === "personal") {
    personalMe ??= (async () => {
      const jira = personalAccess();
      if (!jira) return null;
      const res = await fetch(`${jira.api}/myself`, { headers: jira.headers, cache: "no-store" });
      if (!res.ok) {
        console.error("[auth] Couldn't read your Jira profile:", res.status);
        return null;
      }
      const me = (await res.json()) as {
        accountId: string;
        displayName: string;
        emailAddress?: string;
        avatarUrls?: Record<string, string>;
      };
      return {
        owner: `personal:${me.accountId}`,
        accountId: me.accountId,
        name: me.displayName,
        email: me.emailAddress ?? null,
        avatarUrl: me.avatarUrls?.["48x48"] ?? null,
        site: { name: jira.host, url: `https://${jira.host}` },
      };
    })().then((v) => {
      if (!v) personalMe = null; // try again next time
      return v;
    });
    return personalMe;
  }
  return null;
}
