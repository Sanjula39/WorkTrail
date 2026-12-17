import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { baseUrl, jiraDomains, mode, vercelHosts } from "@/lib/mode";
import { siteStillAllowed } from "@/lib/sites";
import { SESSION_COOKIE, appUrl, verifySessionToken } from "@/lib/session";
import { getUser } from "@/lib/store";

/**
 * Runs before every route.
 * 1. Unknown Host names are refused (stops DNS-rebinding pages reading your tickets through your browser).
 * 2. Writes sent by other websites are refused (CSRF).
 * 3. Sign-in mode: everything except /login and /api/auth/* needs a live session.
 */

function hostAllowed(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const raw = hostHeader.trim().toLowerCase();
  const host = raw.startsWith("[") ? raw.slice(1, raw.indexOf("]")) : raw.replace(/:\d+$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || isIP(host)) return true;
  const extra = (process.env.WORKTRAIL_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase());
  const base = baseUrl()?.hostname.toLowerCase();
  return host === base || extra.includes(host) || vercelHosts().includes(host);
}

function sameOriginWrite(request: NextRequest): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const from = new URL(origin).host.toLowerCase();
      return from === (request.headers.get("host") ?? "").toLowerCase() || from === baseUrl()?.host.toLowerCase();
    } catch {
      return false;
    }
  }
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

async function liveSession(token: string | undefined): Promise<boolean> {
  const claims = verifySessionToken(token);
  if (!claims) return false;
  try {
    const user = await getUser(claims.accountId);
    // Ended by signing out, or their Jira site was taken out of JIRA_DOMAIN.
    return Boolean(user && (user.sessionVersion ?? 0) === claims.version && siteStillAllowed(user.site.url, jiraDomains()));
  } catch (err) {
    // Storage unreachable or not set up: treat as signed out; the login page explains what's missing.
    console.error("[proxy] Couldn't check the session:", err);
    return false;
  }
}

export async function proxy(request: NextRequest) {
  if (!hostAllowed(request.headers.get("host"))) {
    return new NextResponse("This address isn't allowed. Add it to WORKTRAIL_ALLOWED_HOSTS in .env.local.", { status: 421 });
  }
  if (!sameOriginWrite(request)) {
    return NextResponse.json({ error: "Requests from other websites aren't allowed." }, { status: 403 });
  }
  if (mode() !== "signin") return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  const signedIn = await liveSession(cookie);
  const clearStale = (res: NextResponse) => {
    if (cookie && !signedIn) res.cookies.delete(SESSION_COOKIE);
    return res;
  };

  if (pathname === "/login") {
    return signedIn ? NextResponse.redirect(appUrl(request, "/")) : clearStale(NextResponse.next());
  }
  if (pathname.startsWith("/api/auth/") || signedIn) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return clearStale(NextResponse.json({ error: "Sign in first.", code: "signed-out" }, { status: 401 }));
  }
  const login = appUrl(request, "/login");
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return clearStale(NextResponse.redirect(login));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
