import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { dataDir, kv } from "./kv.ts";

/**
 * Everything WorkTrail keeps, through lib/kv.ts (files on your PC, Upstash Redis on Vercel):
 * - users:<hash>: someone who signed in, with their Atlassian tokens encrypted (AES-256-GCM, WORKTRAIL_SECRET)
 * - people:<hash>: each person's settings and ticket history
 * Keys use a hash of the account, never the account id itself.
 */

type Sealed = string;

export interface StoredUser {
  accountId: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  /** cloudId is empty for API-token sign-ins, which call the site's own address instead */
  site: { cloudId: string; url: string; name: string };
  /** How they signed in: "Sign in with Atlassian" (default for older records) or their own API token */
  method?: "oauth" | "token";
  /** Sign in with Atlassian: OAuth tokens */
  atlassian?: { accessToken: Sealed; refreshToken: Sealed | null; expiresAt: number };
  /** Sign in with API token: their Atlassian email and API token. Removed again when they sign out. */
  apiToken?: { email: Sealed; token: Sealed };
  /** Bumped on sign-out; sessions signed with an older version stop working. */
  sessionVersion: number;
  createdAt: string;
  lastSignIn: string;
}

function secretKey(): Buffer {
  const secret = process.env.WORKTRAIL_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error("WORKTRAIL_SECRET is missing or shorter than 32 characters.");
  return createHash("sha256").update(secret).digest();
}

export function seal(value: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function unseal(sealed: Sealed): string | null {
  try {
    const [iv, tag, data] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const hashOf = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);
const userKey = (accountId: string) => `users:${hashOf(accountId)}`;

/** Sign-ins saved by earlier versions of WorkTrail in data/users.json (file storage only). */
function legacyUser(accountId: string): StoredUser | null {
  if (kv().kind !== "file") return null;
  try {
    const all = JSON.parse(readFileSync(path.join(dataDir(), "users.json"), "utf8")) as Record<string, StoredUser>;
    return all[accountId] ?? null;
  } catch {
    return null;
  }
}

export async function getUser(accountId: string): Promise<StoredUser | null> {
  return (await kv().get<StoredUser>(userKey(accountId))) ?? legacyUser(accountId);
}

export async function saveUser(user: StoredUser): Promise<void> {
  await kv().set(userKey(user.accountId), user);
}

export async function updateUser(accountId: string, change: (user: StoredUser) => StoredUser): Promise<StoredUser | null> {
  const current = await getUser(accountId);
  if (!current) return null;
  const next = change(current);
  await saveUser(next);
  return next;
}

// ---------------------------------------------------------------------------------------------
// Per-person data

export interface Settings {
  /** Status names that count as "On Hold" (matched ignoring case) */
  holdStatuses: string[];
  /** How many months of past tickets to load */
  historyMonths: number;
  /** An open ticket with no update for this many days is flagged as stale */
  staleDays: number;
  /** A ticket on hold with no update for this many days is flagged */
  holdDays: number;
}

export const DEFAULT_SETTINGS: Settings = {
  holdStatuses: ["On Hold", "Hold", "Blocked", "Waiting", "Waiting for Info", "Waiting for Customer", "Paused", "Pending"],
  historyMonths: 6,
  staleDays: 7,
  holdDays: 5,
};

/** What WorkTrail remembers about a ticket, so it stays in your history even if Jira stops returning it. */
export interface RememberedTicket {
  key: string;
  summary: string;
  url: string;
  status: string;
  /** Jira last-updated time when last seen */
  updated: string;
  firstSeen: string;
  lastSeen: string;
  /** Last time it was seen assigned to you */
  lastMine: string | null;
}

interface PersonDoc {
  settings: Settings;
  tickets: Record<string, RememberedTicket>;
}

const personKey = (owner: string) => `people:${hashOf(owner)}`;

async function readPerson(owner: string): Promise<PersonDoc> {
  const doc = (await kv().get<Partial<PersonDoc>>(personKey(owner))) ?? {};
  return { settings: cleanSettings(doc.settings ?? {}), tickets: doc.tickets ?? {} };
}

/** Keeps only valid values, filling the rest from the defaults. */
export function cleanSettings(input: Partial<Record<keyof Settings, unknown>>): Settings {
  const int = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
  const holds = Array.isArray(input.holdStatuses)
    ? [...new Set(input.holdStatuses.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 80)).filter(Boolean))].slice(0, 50)
    : DEFAULT_SETTINGS.holdStatuses;
  return {
    holdStatuses: holds,
    historyMonths: int(input.historyMonths, 1, 36, DEFAULT_SETTINGS.historyMonths),
    staleDays: int(input.staleDays, 1, 90, DEFAULT_SETTINGS.staleDays),
    holdDays: int(input.holdDays, 1, 90, DEFAULT_SETTINGS.holdDays),
  };
}

export async function getSettings(owner: string): Promise<Settings> {
  return (await readPerson(owner)).settings;
}

export async function saveSettings(owner: string, settings: Settings): Promise<void> {
  const doc = await readPerson(owner);
  await kv().set(personKey(owner), { ...doc, settings });
}

/** Kept well under Redis's per-value size limits. */
const MAX_REMEMBERED = 2000;

/**
 * Adds what Jira returned now to the remembered history and returns the whole history.
 * `mine` holds the keys currently assigned to this person.
 */
export async function rememberTickets(
  owner: string,
  seen: Array<{ key: string; summary: string; url: string; status: string; updated: string; mine: boolean }>,
  now = new Date().toISOString(),
): Promise<Record<string, RememberedTicket>> {
  const doc = await readPerson(owner);
  for (const t of seen) {
    const old = doc.tickets[t.key];
    doc.tickets[t.key] = {
      key: t.key,
      summary: t.summary,
      url: t.url,
      status: t.status,
      updated: t.updated,
      firstSeen: old?.firstSeen ?? now,
      lastSeen: now,
      lastMine: t.mine ? now : (old?.lastMine ?? null),
    };
  }
  const entries = Object.values(doc.tickets);
  if (entries.length > MAX_REMEMBERED) {
    entries.sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
    doc.tickets = Object.fromEntries(entries.slice(0, MAX_REMEMBERED).map((t) => [t.key, t]));
  }
  await kv().set(personKey(owner), doc);
  return doc.tickets;
}
