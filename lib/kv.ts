import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Where WorkTrail keeps its few records (sign-ins, settings, ticket history), as JSON values by key.
 * - On your PC: one file per key in WORKTRAIL_DATA_DIR (default ./data, git-ignored).
 * - On Vercel (or anywhere): Upstash Redis over its REST API, when its URL and token are set.
 *   Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN; Upstash's own console
 *   gives UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN. Either pair works.
 * Vercel can't keep files between requests, so there the Redis pair is required.
 */

export interface KV {
  readonly kind: "file" | "redis";
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

const KEY_RE = /^[a-z]+:[a-z0-9]{8,64}$/;

function checkKey(key: string) {
  if (!KEY_RE.test(key)) throw new Error(`Invalid storage key: ${key}`);
}

export function fileKV(dir: string): KV {
  const fileFor = (key: string) => {
    checkKey(key);
    const [space, id] = key.split(":");
    return path.join(dir, space, `${id}.json`);
  };
  return {
    kind: "file",
    async get<T>(key: string) {
      try {
        return JSON.parse(readFileSync(fileFor(key), "utf8")) as T;
      } catch {
        return null;
      }
    },
    async set(key: string, value: unknown) {
      const file = fileFor(key);
      mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
      renameSync(tmp, file);
    },
  };
}

export function redisKV(url: string, token: string, fetcher: typeof fetch = fetch): KV {
  const base = url.replace(/\/$/, "");
  async function command<T>(args: string[]): Promise<T> {
    const res = await fetcher(base, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
    if (!res.ok || body.error) throw new Error(`Redis ${args[0]} failed (HTTP ${res.status}): ${body.error ?? "no details"}`);
    return body.result as T;
  }
  return {
    kind: "redis",
    async get<T>(key: string) {
      checkKey(key);
      const raw = await command<string | null>(["GET", key]);
      if (raw == null) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },
    async set(key: string, value: unknown) {
      checkKey(key);
      await command(["SET", key, JSON.stringify(value)]);
    },
  };
}

/** Kept only while the server runs. Used for the demo on a host without storage, where nothing real is saved. */
export function memoryKV(): KV {
  const values = new Map<string, string>();
  return {
    kind: "file",
    async get<T>(key: string) {
      checkKey(key);
      const raw = values.get(key);
      return raw === undefined ? null : (JSON.parse(raw) as T);
    },
    async set(key: string, value: unknown) {
      checkKey(key);
      values.set(key, JSON.stringify(value));
    },
  };
}

export function redisConfig(env: Record<string, string | undefined> = process.env): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim() || env.KV_REST_API_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim() || env.KV_REST_API_TOKEN?.trim();
  return url && token ? { url, token } : null;
}

export const dataDir = () => process.env.WORKTRAIL_DATA_DIR?.trim() || path.join(process.cwd(), "data");

let instance: KV | null = null;

export function kv(): KV {
  if (instance) return instance;
  const redis = redisConfig();
  if (redis) instance = redisKV(redis.url, redis.token);
  else if (process.env.VERCEL && process.env.WORKTRAIL_DEMO === "1") instance = memoryKV();
  else if (process.env.VERCEL) {
    throw new Error("WorkTrail on Vercel needs Upstash Redis: connect it in the Vercel project (Storage), then redeploy.");
  } else instance = fileKV(dataDir());
  return instance;
}
