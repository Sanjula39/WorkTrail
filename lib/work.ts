import type { Flag, Group, Stats, StatusCategory, Ticket, WeekCount, WorkSettings } from "./types";

/** Pure logic for sorting tickets into groups and spotting what needs attention. No I/O. */

export const DUE_SOON_DAYS = 7;
const DAY = 86_400_000;

export function toCategory(key: string | undefined): StatusCategory {
  return key === "indeterminate" || key === "done" ? key : "new";
}

export function holdMatcher(holdStatuses: string[]): (status: string) => boolean {
  const set = new Set(holdStatuses.map((s) => s.trim().toLowerCase()));
  return (status) => set.has(status.trim().toLowerCase());
}

/** On Hold wins over the Jira category, because hold statuses usually sit in "To Do" or "In Progress". */
export function groupOf(status: string, category: StatusCategory, isHold: (s: string) => boolean): Group {
  if (category !== "done" && isHold(status)) return "hold";
  if (category === "done") return "done";
  if (category === "indeterminate") return "progress";
  return "todo";
}

/** YYYY-MM-DD in local time */
export function localDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + days));
}

export function flagsFor(
  t: Pick<Ticket, "group" | "mine" | "due" | "updated">,
  settings: Pick<WorkSettings, "staleDays" | "holdDays">,
  now: Date,
): Flag[] {
  const flags: Flag[] = [];
  if (!t.mine) flags.push("handed-off");
  if (t.group === "done") return flags;
  const today = localDay(now);
  if (t.due && t.due < today) flags.push("overdue");
  else if (t.due && t.due <= addDays(today, DUE_SOON_DAYS)) flags.push("due-soon");
  const idleDays = (now.getTime() - new Date(t.updated).getTime()) / DAY;
  if (t.group === "hold") {
    if (idleDays >= settings.holdDays) flags.push("long-hold");
  } else if (t.mine && idleDays >= settings.staleDays) {
    flags.push("stale");
  }
  return flags;
}

export function computeStats(tickets: Ticket[]): Stats {
  const mine = tickets.filter((t) => t.mine);
  const count = (list: Ticket[], f: (t: Ticket) => boolean) => list.filter(f).length;
  return {
    all: tickets.length,
    todo: count(mine, (t) => t.group === "todo"),
    progress: count(mine, (t) => t.group === "progress"),
    hold: count(mine, (t) => t.group === "hold"),
    done: count(mine, (t) => t.group === "done"),
    overdue: count(mine, (t) => t.flags.includes("overdue")),
    dueSoon: count(mine, (t) => t.flags.includes("due-soon")),
    stale: count(mine, (t) => t.flags.includes("stale")),
    longHold: count(mine, (t) => t.flags.includes("long-hold")),
    handedOff: count(tickets, (t) => !t.mine),
  };
}

/** Monday of the week containing `d`, YYYY-MM-DD */
export function weekStart(d: Date): string {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return localDay(copy);
}

/** Tickets you finished (still assigned to you) per week for the last `weeks` weeks, oldest first. */
export function weeklyDone(tickets: Ticket[], now: Date, weeks = 12): WeekCount[] {
  const thisWeek = weekStart(now);
  const list: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--) list.push({ week: addDays(thisWeek, -7 * i), done: 0 });
  const index = new Map(list.map((w, i) => [w.week, i]));
  for (const t of tickets) {
    if (t.group !== "done" || !t.mine || !t.resolved) continue;
    const i = index.get(weekStart(new Date(t.resolved)));
    if (i !== undefined) list[i].done++;
  }
  return list;
}

const GROUP_ORDER: Record<Group, number> = { progress: 0, hold: 1, todo: 2, done: 3 };

/** Needs-attention first, then by group, then most recently updated. */
export function sortTickets(tickets: Ticket[]): Ticket[] {
  const urgency = (t: Ticket) =>
    t.flags.includes("overdue") ? 0 : t.flags.includes("long-hold") ? 1 : t.flags.includes("due-soon") ? 2 : 3;
  return [...tickets].sort(
    (a, b) =>
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
      urgency(a) - urgency(b) ||
      b.updated.localeCompare(a.updated),
  );
}
