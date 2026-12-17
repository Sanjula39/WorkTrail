import type { GoneTicket, Ticket, WorkResponse, WorkSettings } from "./types";
import { computeStats, flagsFor, groupOf, holdMatcher, sortTickets, weeklyDone } from "./work.ts";

/** A ticket as read from Jira, before WorkTrail sorts it into a group and flags it. */
export type TicketBase = Omit<Ticket, "group" | "flags">;

export interface RememberedLite {
  key: string;
  summary: string;
  url: string;
  status: string;
  updated?: string;
  lastSeen: string;
  lastMine: string | null;
}

export function assembleWork(input: {
  bases: TicketBase[];
  viewer: WorkResponse["viewer"];
  mode: WorkResponse["mode"];
  settings: WorkSettings;
  /** Tickets remembered from earlier visits */
  remembered: Record<string, RememberedLite>;
  truncated: boolean;
  now?: Date;
}): WorkResponse {
  const now = input.now ?? new Date();
  const isHold = holdMatcher(input.settings.holdStatuses);
  const tickets: Ticket[] = sortTickets(
    input.bases.map((b) => {
      const group = groupOf(b.status, b.statusCategory, isHold);
      return { ...b, group, flags: flagsFor({ ...b, group }, input.settings, now) };
    }),
  );

  // Once yours and changed inside the history window, so Jira should still return it, but doesn't:
  // deleted, moved to a project you can't see, or your access was removed.
  const seen = new Set(tickets.map((t) => t.key));
  const windowStart = new Date(now);
  windowStart.setMonth(windowStart.getMonth() - input.settings.historyMonths);
  const gone: GoneTicket[] = input.truncated
    ? []
    : Object.values(input.remembered)
        .filter((r) => !seen.has(r.key) && r.lastMine && (r.updated ?? r.lastSeen) >= windowStart.toISOString())
        .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
        .map(({ key, summary, url, status, lastSeen, lastMine }) => ({ key, summary, url, status, lastSeen, lastMine }));

  return {
    viewer: input.viewer,
    mode: input.mode,
    settings: input.settings,
    tickets,
    gone,
    stats: computeStats(tickets),
    weekly: weeklyDone(tickets, now),
    statuses: [...new Set(tickets.map((t) => t.status))].sort((a, b) => a.localeCompare(b)),
    fetchedAt: now.toISOString(),
    truncated: input.truncated,
  };
}
