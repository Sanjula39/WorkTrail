import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { oauthEnabled } from "@/lib/mode";
import { authorizeUrl, redirectUri } from "@/lib/oauth";
import { SAFE_NEXT_RE, appUrl, secureCookies } from "@/lib/session";

export const runtime = "nodejs";

const STATE_COOKIE = "worktrail_oauth_state";
const NEXT_COOKIE = "worktrail_oauth_next";

/** Starts "Sign in with Atlassian": remember a one-time state, then go to Atlassian's consent page. */
export async function GET(request: NextRequest) {
  if (!oauthEnabled()) return NextResponse.redirect(appUrl(request, "/"));

  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(authorizeUrl(state, redirectUri(appUrl(request, "/").origin)));
  const cookie = { httpOnly: true, sameSite: "lax" as const, secure: secureCookies(request), path: "/api/auth", maxAge: 600 };
  response.cookies.set(STATE_COOKIE, state, cookie);
  const next = request.nextUrl.searchParams.get("next") ?? "";
  if (SAFE_NEXT_RE.test(next)) response.cookies.set(NEXT_COOKIE, next, cookie);
  return response;
}
