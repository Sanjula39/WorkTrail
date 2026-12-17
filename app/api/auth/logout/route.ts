import { NextRequest, NextResponse } from "next/server";
import { mode } from "@/lib/mode";
import { SESSION_COOKIE, appUrl, verifySessionToken } from "@/lib/session";
import { getUser, updateUser } from "@/lib/store";

export const runtime = "nodejs";

/** Signs out everywhere: bumping the session version ends every session for this person. */
export async function POST(request: NextRequest) {
  const claims = mode() === "signin" ? verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value) : null;
  const user = claims ? await getUser(claims.accountId) : null;
  if (user && (user.sessionVersion ?? 0) === claims!.version) {
    // Ending every session; a saved API token is deleted too, so the server never keeps it after sign-out.
    await updateUser(user.accountId, (u) => ({ ...u, sessionVersion: (u.sessionVersion ?? 0) + 1, apiToken: undefined }));
  }
  const response = NextResponse.redirect(appUrl(request, "/login"), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
