import type { RememberedLite, TicketBase } from "./assemble";
import { buildTimeline, type RawHistory } from "./timeline";
import type { StatusCategory, TimelineResponse, WorkSettings } from "./types";
import { holdMatcher, localDay } from "./work";

/** Made-up tickets for `npm run demo`, dated relative to today so the alerts always have something to show. */

const DAY = 86_400_000;
const ME = "demo-me";

interface Spec {
  n: number;
  summary: string;
  status: string;
  cat: StatusCategory;
  /** days ago */
  created: number;
  updated: number;
  resolved?: number;
  /** days from today; negative is overdue */
  due?: number;
  mine?: boolean;
  /** Who has it now, when it is no longer yours (null: nobody) */
  assignee?: string | null;
  priority?: string;
  type?: string;
  project?: string;
}

const SPECS: Spec[] = [
  { n: 412, summary: "Payment retry fails when card token has expired", status: "In Progress", cat: "indeterminate", created: 9, updated: 0, due: 2, priority: "High", type: "Bug" },
  { n: 418, summary: "Add audit columns to policy renewal table", status: "In Progress", cat: "indeterminate", created: 6, updated: 1, due: 5, type: "Task" },
  { n: 405, summary: "Agent portal: export commissions to Excel", status: "In Review", cat: "indeterminate", created: 14, updated: 2, due: -1, priority: "High", type: "Story" },
  { n: 377, summary: "Claims API returns 500 for missing beneficiary", status: "On Hold", cat: "indeterminate", created: 30, updated: 12, priority: "Highest", type: "Bug" },
  { n: 391, summary: "Waiting on vendor SFTP credentials for nightly upload", status: "Blocked", cat: "indeterminate", created: 21, updated: 8, due: -3, type: "Task" },
  { n: 399, summary: "Confirm premium rounding rules with finance", status: "Waiting for Info", cat: "new", created: 16, updated: 3, type: "Task" },
  { n: 421, summary: "Upgrade reporting service to .NET 8", status: "To Do", cat: "new", created: 4, updated: 4, due: 12, type: "Task" },
  { n: 423, summary: "Customer search is slow for partial NIC numbers", status: "To Do", cat: "new", created: 3, updated: 3, priority: "High", type: "Bug" },
  { n: 386, summary: "Document the policy lapse batch job", status: "To Do", cat: "new", created: 26, updated: 19, type: "Task" },
  { n: 409, summary: "Unit tests for premium calculator edge cases", status: "Selected for Development", cat: "new", created: 11, updated: 10, due: 6, type: "Sub-task" },
  { n: 366, summary: "SMS reminder sent twice for same instalment", status: "Done", cat: "done", created: 40, updated: 2, resolved: 2, type: "Bug" },
  { n: 371, summary: "Add maturity date filter to policy list", status: "Done", cat: "done", created: 35, updated: 4, resolved: 4, type: "Story" },
  { n: 359, summary: "Fix timezone bug in claim submitted date", status: "Done", cat: "done", created: 45, updated: 9, resolved: 9, type: "Bug" },
  { n: 352, summary: "Migrate agent login to SSO", status: "Done", cat: "done", created: 60, updated: 11, resolved: 11, priority: "High", type: "Story" },
  { n: 344, summary: "Clean up unused stored procedures", status: "Done", cat: "done", created: 70, updated: 17, resolved: 17, type: "Task" },
  { n: 338, summary: "Beneficiary form validation messages", status: "Done", cat: "done", created: 75, updated: 18, resolved: 18, type: "Story" },
  { n: 331, summary: "Hotfix: renewal email shows wrong amount", status: "Done", cat: "done", created: 80, updated: 25, resolved: 25, priority: "Highest", type: "Bug" },
  { n: 325, summary: "Add health check endpoint to claims API", status: "Done", cat: "done", created: 88, updated: 31, resolved: 31, type: "Task" },
  { n: 318, summary: "Policy PDF footer overlaps signature", status: "Done", cat: "done", created: 95, updated: 38, resolved: 38, type: "Bug" },
  { n: 311, summary: "Dashboard widget for pending approvals", status: "Done", cat: "done", created: 100, updated: 45, resolved: 45, type: "Story" },
  { n: 304, summary: "Index on claims.submitted_at", status: "Done", cat: "done", created: 110, updated: 52, resolved: 52, type: "Task" },
  { n: 297, summary: "Remove legacy fax notification code", status: "Done", cat: "done", created: 120, updated: 60, resolved: 60, type: "Task" },
  { n: 290, summary: "Agent hierarchy report totals mismatch", status: "Done", cat: "done", created: 130, updated: 66, resolved: 66, type: "Bug" },
  { n: 383, summary: "Rewrite premium notice template", status: "In Progress", cat: "indeterminate", created: 28, updated: 5, mine: false, assignee: "Kasun Perera", type: "Story" },
  { n: 362, summary: "Investigate duplicate policy numbers", status: "Done", cat: "done", created: 50, updated: 20, resolved: 20, mine: false, assignee: "Nadeesha Silva", type: "Bug" },
  { n: 395, summary: "Prepare UAT data for claims release", status: "To Do", cat: "new", created: 18, updated: 9, mine: false, assignee: null, type: "Task" },
];

const iso = (daysAgo: number, now: Date) => new Date(now.getTime() - daysAgo * DAY - 3 * 3_600_000).toISOString();

export function demoTickets(now = new Date()): TicketBase[] {
  return SPECS.map((s) => ({
    key: `${s.project ?? "LIFE"}-${s.n}`,
    summary: s.summary,
    url: `https://example.atlassian.net/browse/LIFE-${s.n}`,
    status: s.status,
    statusCategory: s.cat,
    mine: s.mine !== false,
    assignee: s.mine === false ? (s.assignee ?? null) : "Demo User",
    priority: s.priority ?? "Medium",
    type: s.type ?? "Task",
    project: "Life Core",
    created: iso(s.created, now),
    updated: iso(s.updated, now),
    resolved: s.resolved !== undefined ? iso(s.resolved, now) : null,
    due: s.due !== undefined ? localDay(new Date(now.getTime() + s.due * DAY)) : null,
  }));
}

/** One ticket that "disappeared" from Jira, to show the history view. */
export function demoRemembered(now = new Date()): Record<string, RememberedLite> {
  return {
    "LIFE-301": {
      key: "LIFE-301",
      summary: "Spike: evaluate new SMS gateway (moved to a restricted project)",
      url: "https://example.atlassian.net/browse/LIFE-301",
      status: "In Progress",
      updated: iso(15, now),
      lastSeen: iso(14, now),
      lastMine: iso(14, now),
    },
  };
}

const CATEGORIES = new Map<string, StatusCategory>([
  ["to do", "new"],
  ["selected for development", "new"],
  ["waiting for info", "new"],
  ["in progress", "indeterminate"],
  ["in review", "indeterminate"],
  ["on hold", "indeterminate"],
  ["blocked", "indeterminate"],
  ["done", "done"],
]);

export function demoTimeline(key: string, settings: WorkSettings, now = new Date()): TimelineResponse | null {
  const t = demoTickets(now).find((x) => x.key === key);
  if (!t) return null;
  const created = new Date(t.created).getTime();
  const span = Math.max(new Date(t.updated).getTime() - created, DAY);
  const at = (f: number) => new Date(created + span * f).toISOString();
  const lead = { accountId: "lead", displayName: "Team Lead" };
  const me = { accountId: ME, displayName: "Demo User" };
  const histories: RawHistory[] = [
    { author: lead, created: at(0.05), items: [{ field: "assignee", from: null, to: ME, toString: "Demo User" }] },
  ];
  const path: string[] =
    t.statusCategory === "new"
      ? t.status === "To Do" ? [] : [t.status]
      : t.status === "On Hold" || t.status === "Blocked"
        ? ["In Progress", t.status]
        : t.statusCategory === "done"
          ? ["In Progress", "On Hold", "In Progress", "In Review", "Done"]
          : t.status === "In Review" ? ["In Progress", "In Review"] : ["In Progress"];
  let from = "To Do";
  path.forEach((to, i) => {
    const author = to === "On Hold" || to === "Blocked" ? lead : me;
    histories.push({ author, created: at(0.15 + (0.8 * (i + 1)) / (path.length + 1)), items: [{ field: "status", fromString: from, toString: to }] });
    from = to;
  });
  if (!t.mine) {
    histories.push({ author: lead, created: at(0.9), items: [{ field: "assignee", from: ME, to: "other", toString: t.assignee ?? undefined }] });
  }
  return buildTimeline({
    key,
    me: ME,
    created: t.created,
    creator: lead,
    currentStatus: t.status,
    currentAssignee: t.mine ? ME : null,
    histories,
    comments: [
      { author: me, created: at(0.3), text: "Started on this. Reproduced locally and found the root cause in the service layer." },
      { author: lead, created: at(0.5), text: "Thanks, can you also check the batch job uses the same logic?" },
      { author: me, created: at(0.7), text: "Yes, fixed both. PR raised and shared with the reviewers." },
    ],
    worklogs: [
      { author: me, started: at(0.32), timeSpentSeconds: 3 * 3600 },
      { author: me, started: at(0.72), timeSpentSeconds: 5400 },
    ],
    categories: CATEGORIES,
    isHold: holdMatcher(settings.holdStatuses),
    now,
  });
}
