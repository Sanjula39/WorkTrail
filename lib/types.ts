/** Shapes shared by the API routes and the dashboard. Types only, so tests can import the logic files directly. */

export type StatusCategory = "new" | "indeterminate" | "done";
export type Group = "todo" | "progress" | "hold" | "done";
export type Flag = "overdue" | "due-soon" | "stale" | "long-hold" | "handed-off";

export interface Ticket {
  key: string;
  summary: string;
  url: string;
  status: string;
  statusCategory: StatusCategory;
  group: Group;
  /** Assigned to you right now (false: it was yours, now it's someone else's or nobody's) */
  mine: boolean;
  assignee: string | null;
  priority: string | null;
  type: string | null;
  project: string | null;
  created: string;
  updated: string;
  resolved: string | null;
  /** YYYY-MM-DD */
  due: string | null;
  flags: Flag[];
}

/** A ticket you once had that Jira no longer returns (deleted, moved, or you lost access). */
export interface GoneTicket {
  key: string;
  summary: string;
  url: string;
  status: string;
  lastSeen: string;
  lastMine: string | null;
}

export interface Stats {
  all: number;
  todo: number;
  progress: number;
  hold: number;
  done: number;
  overdue: number;
  dueSoon: number;
  stale: number;
  longHold: number;
  handedOff: number;
}

export interface WeekCount {
  /** Monday, YYYY-MM-DD */
  week: string;
  done: number;
}

export interface WorkSettings {
  holdStatuses: string[];
  historyMonths: number;
  staleDays: number;
  holdDays: number;
}

export interface WorkResponse {
  viewer: { name: string; avatarUrl: string | null; site: { name: string; url: string } };
  mode: "demo" | "signin" | "personal";
  settings: WorkSettings;
  tickets: Ticket[];
  gone: GoneTicket[];
  stats: Stats;
  weekly: WeekCount[];
  /** Every status name seen in your tickets, for choosing which mean "On Hold" */
  statuses: string[];
  fetchedAt: string;
  /** More tickets matched than WorkTrail loads at once */
  truncated: boolean;
}

export type EventKind = "created" | "assigned" | "unassigned" | "status" | "comment" | "worklog";

export interface TimelineEvent {
  at: string;
  kind: EventKind;
  by: string | null;
  byMe: boolean;
  /** Short description, e.g. "In Progress → On Hold" */
  text: string;
}

export interface TimelineSummary {
  firstAssignedToMe: string | null;
  started: string | null;
  finished: string | null;
  /** Total time spent in an "On Hold" status */
  holdMs: number;
  /** Who moved it to hold, most recent first */
  heldBy: string[];
  myComments: number;
  myWorkSeconds: number;
}

export interface TimelineResponse {
  key: string;
  events: TimelineEvent[];
  summary: TimelineSummary;
}
