import assert from "node:assert/strict";
import { test } from "node:test";
import { AttemptLimiter, checkTokenInput } from "../lib/token-signin.ts";

const TOKEN = "ATATT3xFfGF0abcdefghijklmnop1234";
const SITES = ["mine.atlassian.net", "her.atlassian.net"];

test("a valid sign-in is trimmed and the email lower-cased", () => {
  assert.deepEqual(checkTokenInput({ site: " https://her.atlassian.net/ ", email: " Her@Company.com ", token: ` ${TOKEN} ` }, SITES), {
    ok: true,
    site: "her.atlassian.net",
    email: "her@company.com",
    token: TOKEN,
  });
});

test("with one allowed site the site field may be left empty", () => {
  const r = checkTokenInput({ email: "me@company.com", token: TOKEN }, ["mine.atlassian.net"]);
  assert.equal(r.ok && r.site, "mine.atlassian.net");
});

test("a site that isn't allowed is refused, so tokens are never sent elsewhere", () => {
  const r = checkTokenInput({ site: "evil.example.com", email: "me@company.com", token: TOKEN }, SITES);
  assert.equal(r.ok, false);
  const none = checkTokenInput({ email: "me@company.com", token: TOKEN }, SITES);
  assert.equal(none.ok, false, "several sites and none chosen");
});

test("bad emails and tokens are refused", () => {
  assert.equal(checkTokenInput({ site: SITES[0], email: "not-an-email", token: TOKEN }, SITES).ok, false);
  assert.equal(checkTokenInput({ site: SITES[0], email: "me@company.com", token: "short" }, SITES).ok, false);
  assert.equal(checkTokenInput({ site: SITES[0], email: "me@company.com", token: "has space inside the token value" }, SITES).ok, false);
  assert.equal(checkTokenInput(null, SITES).ok, false);
  assert.equal(checkTokenInput({ site: 5, email: [], token: {} }, SITES).ok, false);
});

test("attempts are limited per address and the limit resets", () => {
  const limiter = new AttemptLimiter(3, 1000);
  assert.ok(limiter.allow("a", 0));
  assert.ok(limiter.allow("a", 1));
  assert.ok(limiter.allow("a", 2));
  assert.equal(limiter.allow("a", 3), false);
  assert.ok(limiter.allow("b", 3), "other addresses aren't affected");
  assert.ok(limiter.allow("a", 1001), "window over");
});
