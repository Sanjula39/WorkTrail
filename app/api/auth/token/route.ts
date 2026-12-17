import { NextRequest, NextResponse } from "next/server";
import { tokenAccess } from "@/lib/auth";
import { jiraDomains, tokenSignInEnabled } from "@/lib/mode";
import { SAFE_NEXT_RE, SESSION_COOKIE, SESSION_DAYS, createSessionToken, secureCookies } from "@/lib/session";
import { getUser, saveUser, seal } from "@/lib/store";
import { AttemptLimiter, checkTokenInput } from "@/lib/token-signin";

export const runtime = "nodejs";

const limiter = new AttemptLimiter();

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * "Sign in with API token": checks the email and token with the person's own Jira site, then saves
 * them encrypted (WORKTRAIL_SECRET) and starts a session. The token is deleted again on sign-out.
 */
export async function POST(request: NextRequest) {
  if (!tokenSignInEnabled()) return fail("Signing in with an API token is switched off here.", 404);

  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!limiter.allow(address)) return fail("Too many sign-in attempts. Wait ten minutes and try again.", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("Expected JSON.", 400);
  }
  const input = checkTokenInput(body, jiraDomains());
  if (!input.ok) return fail(input.error, 400);

  const jira = tokenAccess(input.site, input.email, input.token);
  let me: { accountId?: string; displayName?: string; emailAddress?: string; avatarUrls?: Record<string, string>; accountType?: string };
  try {
    const res = await fetch(`${jira.api}/myself`, { headers: jira.headers, cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      return fail("Jira didn't accept that email and API token. Check both, or create a new token.", 401);
    }
    if (!res.ok) {
      console.error("[auth/token] Jira /myself answered", res.status);
      return fail("Couldn't reach your Jira site just now. Try again in a moment.", 502);
    }
    me = await res.json();
  } catch (err) {
    console.error("[auth/token] Couldn't reach Jira:", err);
    return fail("Couldn't reach your Jira site just now. Try again in a moment.", 502);
  }
  if (!me.accountId || (me.accountType && me.accountType !== "atlassian")) {
    return fail("That token doesn't belong to a normal Atlassian account.", 401);
  }

  try {
    const now = new Date().toISOString();
    const existing = await getUser(me.accountId);
    const sessionVersion = existing?.sessionVersion ?? 0;
    await saveUser({
      accountId: me.accountId,
      name: me.displayName ?? input.email,
      email: me.emailAddress ?? input.email,
      avatarUrl: me.avatarUrls?.["48x48"] ?? null,
      site: { cloudId: "", url: `https://${input.site}`, name: input.site },
      method: "token",
      apiToken: { email: seal(input.email), token: seal(input.token) },
      sessionVersion,
      createdAt: existing?.createdAt ?? now,
      lastSignIn: now,
    });

    const wanted = typeof (body as { next?: unknown }).next === "string" ? (body as { next: string }).next : "";
    const response = NextResponse.json({ ok: true, next: SAFE_NEXT_RE.test(wanted) ? wanted : "/" });
    response.cookies.set(SESSION_COOKIE, createSessionToken(me.accountId, sessionVersion), {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(request),
      path: "/",
      maxAge: SESSION_DAYS * 86_400,
    });
    return response;
  } catch (err) {
    console.error("[auth/token] Couldn't save the sign-in:", err);
    return fail("WorkTrail couldn't save your sign-in. The person who runs it should check its storage settings.", 500);
  }
}
