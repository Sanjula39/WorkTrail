import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jiraDomain, mode } from "@/lib/mode";
import { JIRA_SCOPES, exchangeCode, getAccessibleSites, getMe, redirectUri, type AtlassianSite } from "@/lib/oauth";
import { SAFE_NEXT_RE, SESSION_COOKIE, SESSION_DAYS, appUrl, createSessionToken, secureCookies } from "@/lib/session";
import { getUser, saveUser, seal } from "@/lib/store";

export const runtime = "nodejs";

const STATE_COOKIE = "worktrail_oauth_state";
const NEXT_COOKIE = "worktrail_oauth_next";

function clearOauthCookies(response: NextResponse) {
  response.cookies.delete({ name: STATE_COOKIE, path: "/api/auth" });
  response.cookies.delete({ name: NEXT_COOKIE, path: "/api/auth" });
  return response;
}

function backToLogin(request: NextRequest, error: string) {
  const url = appUrl(request, "/login");
  url.searchParams.set("error", error);
  return clearOauthCookies(NextResponse.redirect(url));
}

function sameState(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Only the company's Jira site (JIRA_DOMAIN) is accepted. */
function pickSite(sites: AtlassianSite[], wanted: string): AtlassianSite | null {
  return (
    sites.find((s) => {
      try {
        return new URL(s.url).host.toLowerCase() === wanted;
      } catch {
        return false;
      }
    }) ?? null
  );
}

/** Atlassian sends the person back here with a one-time code. */
export async function GET(request: NextRequest) {
  if (mode() !== "oauth") return NextResponse.redirect(appUrl(request, "/"));

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return backToLogin(request, "denied");
  if (!sameState(params.get("state"), request.cookies.get(STATE_COOKIE)?.value)) return backToLogin(request, "state");
  const code = params.get("code");
  if (!code) return backToLogin(request, "code");

  const wantedSite = jiraDomain();
  if (!wantedSite) {
    console.error("[auth] JIRA_DOMAIN must be set to choose which Jira site may sign in.");
    return backToLogin(request, "config");
  }

  try {
    const tokens = await exchangeCode(code, redirectUri(appUrl(request, "/").origin));
    const [sites, me] = await Promise.all([getAccessibleSites(tokens.accessToken), getMe(tokens.accessToken)]);
    const site = pickSite(sites, wantedSite);
    if (!site) return backToLogin(request, "site");
    if (!JIRA_SCOPES.every((s) => site.scopes.includes(s))) return backToLogin(request, "scopes");

    const now = new Date().toISOString();
    const existing = await getUser(me.account_id);
    const sessionVersion = existing?.sessionVersion ?? 0;
    await saveUser({
      accountId: me.account_id,
      name: me.name,
      email: me.email ?? null,
      avatarUrl: me.picture ?? null,
      site: { cloudId: site.id, url: site.url, name: site.name },
      atlassian: {
        accessToken: seal(tokens.accessToken),
        refreshToken: tokens.refreshToken ? seal(tokens.refreshToken) : null,
        expiresAt: tokens.expiresAt,
      },
      sessionVersion,
      createdAt: existing?.createdAt ?? now,
      lastSignIn: now,
    });

    const wanted = request.cookies.get(NEXT_COOKIE)?.value ?? "";
    const response = clearOauthCookies(NextResponse.redirect(appUrl(request, SAFE_NEXT_RE.test(wanted) ? wanted : "/")));
    response.cookies.set(SESSION_COOKIE, createSessionToken(me.account_id, sessionVersion), {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(request),
      path: "/",
      maxAge: SESSION_DAYS * 86_400,
    });
    return response;
  } catch (err) {
    console.error("[auth] Sign-in failed:", err);
    return backToLogin(request, "failed");
  }
}
