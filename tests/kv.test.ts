import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileKV, memoryKV, redisConfig, redisKV } from "../lib/kv.ts";

test("file storage round-trips values and returns null for missing keys", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "worktrail-kv-"));
  try {
    const kv = fileKV(dir);
    assert.equal(await kv.get("people:abcdef1234567890"), null);
    await kv.set("people:abcdef1234567890", { a: 1, list: ["x"] });
    assert.deepEqual(await kv.get("people:abcdef1234567890"), { a: 1, list: ["x"] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keys that could escape the data folder are refused", async () => {
  const kv = memoryKV();
  await assert.rejects(kv.set("people:../../etc", 1));
  await assert.rejects(kv.get("users:ABC"));
});

test("Redis storage sends GET and SET commands with the token and parses JSON", async () => {
  const calls: Array<{ url: string; auth: string | null; body: string[] }> = [];
  const store = new Map<string, string>();
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as string[];
    calls.push({ url, auth: new Headers(init.headers).get("authorization"), body });
    const result = body[0] === "SET" ? (store.set(body[1], body[2]), "OK") : (store.get(body[1]) ?? null);
    return new Response(JSON.stringify({ result }), { status: 200 });
  }) as unknown as typeof fetch;

  const kv = redisKV("https://example.upstash.io/", "secret-token", fakeFetch);
  assert.equal(await kv.get("users:abcdef1234567890"), null);
  await kv.set("users:abcdef1234567890", { name: "Me" });
  assert.deepEqual(await kv.get("users:abcdef1234567890"), { name: "Me" });
  assert.equal(calls[0].url, "https://example.upstash.io");
  assert.equal(calls[0].auth, "Bearer secret-token");
  assert.deepEqual(calls[1].body, ["SET", "users:abcdef1234567890", '{"name":"Me"}']);
});

test("Redis errors are reported, not swallowed", async () => {
  const fakeFetch = (async () => new Response(JSON.stringify({ error: "WRONGPASS" }), { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(redisKV("https://x", "t", fakeFetch).get("users:abcdef1234567890"), /WRONGPASS/);
});

test("either the Vercel or the Upstash variable names are accepted", () => {
  assert.deepEqual(redisConfig({ KV_REST_API_URL: "https://a", KV_REST_API_TOKEN: "t" }), { url: "https://a", token: "t" });
  assert.deepEqual(redisConfig({ UPSTASH_REDIS_REST_URL: "https://b", UPSTASH_REDIS_REST_TOKEN: "u" }), { url: "https://b", token: "u" });
  assert.equal(redisConfig({ KV_REST_API_URL: "https://a" }), null);
});
