import { createHmac, timingSafeEqual } from "node:crypto";
import { baseUrl } from "./mode";

/**
 * Signed session cookie: "<accountId b64>.<version>.<expiresAtMs>.<hmac>".
 * Signing out bumps the stored version, which ends every session for that person.
 */

export const SESSION_COOKIE = "worktrail_session";
export const SESSION_DAYS = 14;

/** Only paths on this site: "/x", not "//evil.com" or "/\evil.com". */
export const SAFE_NEXT_RE = /^\/(?![/\\])[\w\-./?=&%]*$/;

function sign(payload: string): string {
  const secret = process.env.WORKTRAIL_SECRET?.trim() ?? "";
  return createHmac("sha256", `session:${secret}`).update(payload).digest("base64url");
}

export function createSessionToken(accountId: string, version: number, now = Date.now()): string {
  const payload = `${Buffer.from(accountId).toString("base64url")}.${version}.${now + SESSION_DAYS * 86_400_000}`;
  return `${payload}.${sign(payload)}`;
}

export interface SessionClaims {
  accountId: string;
  version: number;
}

/** The claims in a correctly signed, unexpired token, else null. */
export function verifySessionToken(token: string | undefined, now = Date.now()): SessionClaims | null {
  if (!token || !process.env.WORKTRAIL_SECRET?.trim()) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [id, version, expires, mac] = parts;
  const expected = Buffer.from(sign(`${id}.${version}.${expires}`));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(expires) > now) || !/^\d+$/.test(version)) return null;
  const accountId = Buffer.from(id, "base64url").toString("utf8");
  return accountId ? { accountId, version: Number(version) } : null;
}

/**
 * An absolute URL on the address the person actually opened (WORKTRAIL_BASE_URL, else the Host header).
 * request.url can say "localhost" when the browser used 127.0.0.1, and cookies don't cross those.
 */
export function appUrl(request: { headers: Headers; nextUrl: URL }, path: string): URL {
  const base = baseUrl();
  if (base) return new URL(path, base);
  const host = request.headers.get("host") ?? request.nextUrl.host;
  return new URL(path, `${request.nextUrl.protocol}//${host}/`);
}

export function secureCookies(request: { nextUrl: URL }): boolean {
  return (baseUrl()?.protocol ?? request.nextUrl.protocol) === "https:";
}
