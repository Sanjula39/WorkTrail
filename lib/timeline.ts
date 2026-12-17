import type { StatusCategory, TimelineEvent, TimelineResponse, TimelineSummary } from "./types";

/** Builds a ticket's history from Jira's raw change log, comments and work logs. Pure: no I/O. */

export interface RawHistory {
  author?: { accountId?: string; displayName?: string } | null;
  created: string;
  /** Jira's change items: field, fieldId, from, to, fromString, toString. Read them with `value()`. */
  items: Array<Record<string, unknown>>;
}

/**
 * One field of a change item, or null. Jira calls one field "toString", so `item.toString` would find
 * Object.prototype.toString whenever Jira leaves it out; only the item's own string values count.
 */
export function value(item: Record<string, unknown>, name: "field" | "fieldId" | "from" | "to" | "fromString" | "toString"): string | null {
  const v = Object.prototype.hasOwnProperty.call(item, name) ? item[name] : null;
  return typeof v === "string" ? v : null;
}

const fieldOf = (item: Record<string, unknown>) => value(item, "fieldId") ?? value(item, "field");

export interface RawComment {
  author?: { accountId?: string; displayName?: string } | null;
  created: string;
  text: string;
}

export interface RawWorklog {
  author?: { accountId?: string; displayName?: string } | null;
  started: string;
  timeSpentSeconds: number;
  timeSpent?: string;
}

export interface TimelineInput {
  key: string;
  me: string | null;
  created: string;
  creator: { accountId?: string; displayName?: string } | null;
  currentStatus: string;
  currentAssignee: string | null;
  histories: RawHistory[];
  comments: RawComment[];
  worklogs: RawWorklog[];
  /** lower-case status name → category */
  categories: Map<string, StatusCategory>;
  isHold: (status: string) => boolean;
  now?: Date;
}

/** Jira writes "2026-12-01T10:00:00.000+0530"; turn every time into a UTC ISO string so they sort correctly. */
export function isoTime(value: string): string {
  const d = new Date(value.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

const excerpt = (text: string, max = 280) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

function formatSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export function buildTimeline(input: TimelineInput): TimelineResponse {
  const { me, isHold, categories } = input;
  const now = input.now ?? new Date();
  const created = isoTime(input.created);
  const histories = input.histories
    .map((h) => ({ ...h, created: isoTime(h.created) }))
    .sort((a, b) => a.created.localeCompare(b.created));
  const isMe = (id?: string | null) => Boolean(me && id && id === me);
  const events: TimelineEvent[] = [];
  const summary: TimelineSummary = {
    firstAssignedToMe: null,
    started: null,
    finished: null,
    holdMs: 0,
    heldBy: [],
    myComments: 0,
    myWorkSeconds: 0,
  };

  events.push({
    at: created,
    kind: "created",
    by: input.creator?.displayName ?? null,
    byMe: isMe(input.creator?.accountId),
    text: "Ticket created",
  });

  // Status and assignee as they were when the ticket was created.
  const firstStatusChange = histories.flatMap((h) => h.items).find((i) => fieldOf(i) === "status");
  let status = (firstStatusChange && value(firstStatusChange, "fromString")) ?? input.currentStatus;
  const firstAssigneeChange = histories.flatMap((h) => h.items).find((i) => fieldOf(i) === "assignee");
  const initialAssignee = firstAssigneeChange ? value(firstAssigneeChange, "from") : input.currentAssignee;
  if (isMe(initialAssignee)) summary.firstAssignedToMe = created;

  let holdSince: number | null = isHold(status) ? new Date(created).getTime() : null;

  for (const h of histories) {
    const by = h.author?.displayName ?? null;
    const byMe = isMe(h.author?.accountId);
    for (const item of h.items) {
      const field = fieldOf(item);
      if (field === "assignee") {
        if (isMe(value(item, "to"))) {
          summary.firstAssignedToMe ??= h.created;
          events.push({ at: h.created, kind: "assigned", by, byMe, text: byMe ? "You took this ticket" : `Assigned to you by ${by ?? "someone"}` });
        } else if (isMe(value(item, "from"))) {
          const newOwner = value(item, "toString");
          const to = newOwner ? `to ${newOwner}` : "(now unassigned)";
          events.push({ at: h.created, kind: "unassigned", by, byMe, text: `Moved away from you ${to}` });
        }
      } else if (field === "status") {
        const from = value(item, "fromString") ?? status;
        const to = value(item, "toString") ?? "?";
        const t = new Date(h.created).getTime();
        if (holdSince !== null && !isHold(to)) {
          summary.holdMs += t - holdSince;
          holdSince = null;
        }
        if (holdSince === null && isHold(to)) {
          holdSince = t;
          if (by) summary.heldBy.unshift(by);
        }
        const cat = categories.get(to.toLowerCase());
        if (cat === "indeterminate") summary.started ??= h.created;
        if (cat === "done") summary.finished = h.created;
        else if (summary.finished && cat) summary.finished = null; // reopened
        status = to;
        events.push({
          at: h.created,
          kind: "status",
          by,
          byMe,
          text: `${from} → ${to}${isHold(to) ? " (on hold)" : ""}`,
        });
      }
    }
  }
  if (holdSince !== null) summary.holdMs += now.getTime() - holdSince;
  summary.heldBy = [...new Set(summary.heldBy)];

  for (const c of input.comments) {
    const byMe = isMe(c.author?.accountId);
    if (byMe) summary.myComments++;
    events.push({ at: isoTime(c.created), kind: "comment", by: c.author?.displayName ?? null, byMe, text: excerpt(c.text) || "(empty comment)" });
  }

  for (const w of input.worklogs) {
    if (!isMe(w.author?.accountId)) continue;
    summary.myWorkSeconds += w.timeSpentSeconds;
    events.push({
      at: isoTime(w.started),
      kind: "worklog",
      by: w.author?.displayName ?? null,
      byMe: true,
      text: `Logged ${w.timeSpent ?? formatSeconds(w.timeSpentSeconds)}`,
    });
  }

  events.sort((a, b) => a.at.localeCompare(b.at));
  return { key: input.key, events, summary };
}
