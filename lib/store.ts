import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Everything WorkTrail keeps, in WORKTRAIL_DATA_DIR (default ./data, git-ignored):
 * - users.json: who has signed in, with their Atlassian tokens encrypted (AES-256-GCM, WORKTRAIL_SECRET)
 * - people/<hash>.json: each person's settings and ticket history, named by a hash of their account
 */

const DATA_DIR = process.env.WORKTRAIL_DATA_DIR?.trim() || path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const PEOPLE_DIR = path.join(DATA_DIR, "people");

type Sealed = string;

export interface StoredUser {
  accountId: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  site: { cloudId: string; url: string; name: string };
  atlassian: { accessToken: Sealed; refreshToken: Sealed | null; expiresAt: number };
  /** Bumped on sign-out; sessions signed with an older version stop working. */
  sessionVersion: number;
  createdAt: string;
  lastSignIn: string;
}

function writeJson(file: string, value: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, file);
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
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

const readUsers = () => readJson<Record<string, StoredUser>>(USERS_FILE, {});

export function getUser(accountId: string): StoredUser | null {
  return readUsers()[accountId] ?? null;
}

export function saveUser(user: StoredUser) {
  const users = readUsers();
  users[user.accountId] = user;
  writeJson(USERS_FILE, users);
}

export function updateUser(accountId: string, change: (user: StoredUser) => StoredUser): StoredUser | null {
  const users = readUsers();
  if (!users[accountId]) return null;
  users[accountId] = change(users[accountId]);
  writeJson(USERS_FILE, users);
  return users[accountId];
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

function personFile(owner: string): string {
  return path.join(PEOPLE_DIR, `${createHash("sha256").update(owner).digest("hex").slice(0, 32)}.json`);
}

function readPerson(owner: string): PersonDoc {
  const doc = readJson<Partial<PersonDoc>>(personFile(owner), {});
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

export function getSettings(owner: string): Settings {
  return readPerson(owner).settings;
}

export function saveSettings(owner: string, settings: Settings) {
  const doc = readPerson(owner);
  writeJson(personFile(owner), { ...doc, settings });
}

const MAX_REMEMBERED = 5000;

/**
 * Adds what Jira returned now to the remembered history and returns the whole history.
 * `mine` holds the keys currently assigned to this person.
 */
export function rememberTickets(
  owner: string,
  seen: Array<{ key: string; summary: string; url: string; status: string; updated: string; mine: boolean }>,
  now = new Date().toISOString(),
): Record<string, RememberedTicket> {
  const doc = readPerson(owner);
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
  writeJson(personFile(owner), doc);
  return doc.tickets;
}
