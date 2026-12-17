import { adfToPlainText } from "./adf";
import type { JiraAccess, Viewer } from "./auth";
import { buildTimeline, isoTime, type RawComment, type RawHistory, type RawWorklog } from "./timeline";
import type { StatusCategory, TimelineResponse, WorkSettings } from "./types";
import { holdMatcher, toCategory } from "./work";
import type { TicketBase } from "./assemble";

/** Reads from Jira. Read-only: WorkTrail never changes anything in Jira. */

const FIELDS = ["summary", "status", "priority", "duedate", "assignee", "issuetype", "project", "created", "updated", "resolutiondate"];
const PAGE = 100;
export const MAX_TICKETS = 1000;

interface RawIssue {
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string } };
    priority?: { name?: string } | null;
    duedate?: string | null;
    assignee?: { accountId?: string; displayName?: string } | null;
    issuetype?: { name?: string } | null;
    project?: { key?: string; name?: string } | null;
    created?: string;
    updated?: string;
    resolutiondate?: string | null;
  };
}

async function jiraFetch<T>(jira: JiraAccess, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${jira.api}${path}`, { ...init, headers: jira.headers, cache: "no-store" });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 500);
    console.error(`[jira] ${init?.method ?? "GET"} ${path.split("?")[0]} failed:`, res.status, body);
    throw new JiraError(res.status);
  }
  return (await res.json()) as T;
}

export class JiraError extends Error {
  constructor(public status: number) {
    super(`Jira request failed (HTTP ${status})`);
  }
}

/**
 * Everything that is yours now and isn't finished, plus anything you ever had that changed
 * in the last `historyMonths` months (finished, handed to someone else, or unassigned).
 */
export function myWorkJql(historyMonths: number): string {
  const days = Math.round(historyMonths * 30.5);
  return (
    `(assignee = currentUser() AND statusCategory != Done) ` +
    // WAS also matches the current assignee, so this covers your own finished tickets too.
    `OR (assignee WAS currentUser() AND updated >= -${days}d) ` +
    `ORDER BY updated DESC`
  );
}

export async function searchMyTickets(
  jira: JiraAccess,
  viewer: Viewer,
  settings: WorkSettings,
): Promise<{ tickets: TicketBase[]; truncated: boolean }> {
  const issues: RawIssue[] = [];
  let nextPageToken: string | undefined;
  let truncated = false;
  do {
    const page = await jiraFetch<{ issues?: RawIssue[]; nextPageToken?: string; isLast?: boolean }>(jira, "/search/jql", {
      method: "POST",
      body: JSON.stringify({ jql: myWorkJql(settings.historyMonths), fields: FIELDS, maxResults: PAGE, nextPageToken }),
    });
    issues.push(...(page.issues ?? []));
    nextPageToken = page.isLast === false || page.nextPageToken ? page.nextPageToken : undefined;
    if (issues.length >= MAX_TICKETS && nextPageToken) {
      truncated = true;
      break;
    }
  } while (nextPageToken);

  const tickets = issues.slice(0, MAX_TICKETS).map((issue): TicketBase => {
    const f = issue.fields;
    return {
      key: issue.key,
      summary: f.summary ?? "(No summary)",
      url: `https://${jira.host}/browse/${issue.key}`,
      status: f.status?.name ?? "Unknown",
      statusCategory: toCategory(f.status?.statusCategory?.key),
      mine: Boolean(viewer.accountId && f.assignee?.accountId === viewer.accountId),
      assignee: f.assignee?.displayName ?? null,
      priority: f.priority?.name ?? null,
      type: f.issuetype?.name ?? null,
      project: f.project?.name ?? f.project?.key ?? null,
      created: isoTime(f.created ?? new Date().toISOString()),
      updated: isoTime(f.updated ?? f.created ?? new Date().toISOString()),
      resolved: f.resolutiondate ? isoTime(f.resolutiondate) : null,
      due: f.duedate ?? null,
    };
  });
  return { tickets, truncated };
}

/** status name (lower case) → category, for working out when a ticket was started and finished. */
async function statusCategories(jira: JiraAccess): Promise<Map<string, StatusCategory>> {
  const statuses = await jiraFetch<Array<{ name: string; statusCategory?: { key?: string } }>>(jira, "/status");
  return new Map(statuses.map((s) => [s.name.toLowerCase(), toCategory(s.statusCategory?.key)]));
}

async function allPages<T>(jira: JiraAccess, path: string, pick: (page: Record<string, unknown>) => T[], maxPages = 10): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0, startAt = 0; page < maxPages; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const data = await jiraFetch<Record<string, unknown>>(jira, `${path}${sep}startAt=${startAt}&maxResults=100`);
    const items = pick(data);
    out.push(...items);
    const total = typeof data.total === "number" ? data.total : null;
    startAt += items.length;
    if (!items.length || data.isLast === true || (total !== null && startAt >= total)) break;
  }
  return out;
}

export async function loadTimeline(
  jira: JiraAccess,
  viewer: Viewer,
  settings: WorkSettings,
  key: string,
): Promise<TimelineResponse> {
  const k = encodeURIComponent(key);
  const [issue, histories, comments, worklogs, categories] = await Promise.all([
    jiraFetch<{ fields: { created: string; creator?: { accountId?: string; displayName?: string }; status?: { name?: string }; assignee?: { accountId?: string } | null } }>(
      jira,
      `/issue/${k}?fields=created,creator,status,assignee`,
    ),
    allPages<RawHistory>(jira, `/issue/${k}/changelog`, (p) => (p.values as RawHistory[]) ?? []),
    allPages<{ author?: RawComment["author"]; created: string; body?: unknown }>(
      jira,
      `/issue/${k}/comment?orderBy=created`,
      (p) => (p.comments as never[]) ?? [],
      5,
    ),
    allPages<RawWorklog>(jira, `/issue/${k}/worklog`, (p) => (p.worklogs as RawWorklog[]) ?? [], 5),
    statusCategories(jira),
  ]);

  return buildTimeline({
    key,
    me: viewer.accountId,
    created: issue.fields.created,
    creator: issue.fields.creator ?? null,
    currentStatus: issue.fields.status?.name ?? "Unknown",
    currentAssignee: issue.fields.assignee?.accountId ?? null,
    histories,
    comments: comments.map((c) => ({ author: c.author, created: c.created, text: adfToPlainText(c.body) })),
    worklogs,
    categories,
    isHold: holdMatcher(settings.holdStatuses),
  });
}
