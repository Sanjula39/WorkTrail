import assert from "node:assert/strict";
import { test } from "node:test";
import { assembleWork, type TicketBase } from "../lib/assemble.ts";
import { buildTimeline, isoTime } from "../lib/timeline.ts";
import { flagsFor, groupOf, holdMatcher, weekStart, weeklyDone } from "../lib/work.ts";

const NOW = new Date("2026-12-10T12:00:00Z");
const settings = { holdStatuses: ["On Hold", "Blocked"], historyMonths: 6, staleDays: 7, holdDays: 5 };
const isHold = holdMatcher(settings.holdStatuses);

function base(over: Partial<TicketBase>): TicketBase {
  return {
    key: "A-1",
    summary: "x",
    url: "u",
    status: "To Do",
    statusCategory: "new",
    mine: true,
    assignee: "Me",
    priority: null,
    type: null,
    project: "P",
    created: "2026-11-01T00:00:00.000Z",
    updated: "2026-12-09T00:00:00.000Z",
    resolved: null,
    due: null,
    ...over,
  };
}

test("hold statuses win over the Jira category, but not over Done", () => {
  assert.equal(groupOf("on hold", "indeterminate", isHold), "hold");
  assert.equal(groupOf("Blocked", "new", isHold), "hold");
  assert.equal(groupOf("In Progress", "indeterminate", isHold), "progress");
  assert.equal(groupOf("Done", "done", isHold), "done");
  assert.equal(groupOf("To Do", "new", isHold), "todo");
});

test("flags: overdue, due soon, stale, long hold, handed off", () => {
  assert.deepEqual(flagsFor({ group: "todo", mine: true, due: "2026-12-01", updated: "2026-12-09T00:00:00Z" }, settings, NOW), ["overdue"]);
  assert.deepEqual(flagsFor({ group: "todo", mine: true, due: "2026-12-15", updated: "2026-12-09T00:00:00Z" }, settings, NOW), ["due-soon"]);
  assert.deepEqual(flagsFor({ group: "progress", mine: true, due: null, updated: "2026-11-20T00:00:00Z" }, settings, NOW), ["stale"]);
  assert.deepEqual(flagsFor({ group: "hold", mine: true, due: null, updated: "2026-11-30T00:00:00Z" }, settings, NOW), ["long-hold"]);
  assert.deepEqual(flagsFor({ group: "done", mine: false, due: "2026-01-01", updated: "2026-01-01T00:00:00Z" }, settings, NOW), ["handed-off"]);
});

test("weeks start on Monday and only your finished tickets count", () => {
  assert.equal(weekStart(new Date(2026, 11, 10)), "2026-12-07");
  assert.equal(weekStart(new Date(2026, 11, 13)), "2026-12-07");
  const tickets = assembleWork({
    bases: [
      base({ key: "A-1", status: "Done", statusCategory: "done", resolved: "2026-12-08T10:00:00Z" }),
      base({ key: "A-2", status: "Done", statusCategory: "done", resolved: "2026-12-08T10:00:00Z", mine: false }),
    ],
    viewer: { name: "Me", avatarUrl: null, site: { name: "s", url: "u" } },
    mode: "demo",
    settings,
    remembered: {},
    truncated: false,
    now: NOW,
  }).tickets;
  const weeks = weeklyDone(tickets, NOW);
  assert.equal(weeks.length, 12);
  assert.equal(weeks.at(-1)!.done, 1);
});

test("a remembered ticket missing from Jira is reported once it was yours and recent", () => {
  const work = assembleWork({
    bases: [base({ key: "A-1" })],
    viewer: { name: "Me", avatarUrl: null, site: { name: "s", url: "u" } },
    mode: "demo",
    settings,
    remembered: {
      "A-1": { key: "A-1", summary: "", url: "", status: "", updated: "2026-12-01T00:00:00Z", lastSeen: "2026-12-01T00:00:00Z", lastMine: "2026-12-01T00:00:00Z" },
      "A-2": { key: "A-2", summary: "gone", url: "", status: "In Progress", updated: "2026-11-01T00:00:00Z", lastSeen: "2026-12-01T00:00:00Z", lastMine: "2026-12-01T00:00:00Z" },
      "A-3": { key: "A-3", summary: "old", url: "", status: "Done", updated: "2025-01-01T00:00:00Z", lastSeen: "2026-12-01T00:00:00Z", lastMine: "2026-12-01T00:00:00Z" },
      "A-4": { key: "A-4", summary: "never mine", url: "", status: "Done", updated: "2026-11-01T00:00:00Z", lastSeen: "2026-12-01T00:00:00Z", lastMine: null },
    },
    truncated: false,
    now: NOW,
  });
  assert.deepEqual(work.gone.map((g) => g.key), ["A-2"]);
});

test("a change without toString doesn't pick up Object.prototype.toString", () => {
  const tl = buildTimeline({
    key: "A-1",
    me: "me",
    created: "2026-12-01T00:00:00.000Z",
    creator: null,
    currentStatus: "To Do",
    currentAssignee: null,
    histories: [{ author: null, created: "2026-12-02T00:00:00.000Z", items: [{ field: "assignee", from: "me", to: null }] }],
    comments: [],
    worklogs: [],
    categories: new Map(),
    isHold,
    now: NOW,
  });
  assert.equal(tl.events.at(-1)!.text, "Moved away from you (now unassigned)");
  assert.equal(tl.summary.firstAssignedToMe, "2026-12-01T00:00:00.000Z");
});

test("Jira's +0530 offsets become sortable UTC times", () => {
  assert.equal(isoTime("2026-12-01T10:00:00.000+0530"), "2026-12-01T04:30:00.000Z");
});

test("timeline: assignment, hold time, who held it, start and finish", () => {
  const me = { accountId: "me", displayName: "Me" };
  const lead = { accountId: "lead", displayName: "Lead" };
  const tl = buildTimeline({
    key: "A-1",
    me: "me",
    created: "2026-12-01T00:00:00.000+0000",
    creator: lead,
    currentStatus: "Done",
    currentAssignee: "me",
    histories: [
      { author: lead, created: "2026-12-01T01:00:00.000+0000", items: [{ field: "assignee", from: null, to: "me" }] },
      { author: me, created: "2026-12-02T00:00:00.000+0000", items: [{ field: "status", fromString: "To Do", toString: "In Progress" }] },
      { author: lead, created: "2026-12-03T00:00:00.000+0000", items: [{ field: "status", fromString: "In Progress", toString: "On Hold" }] },
      { author: me, created: "2026-12-05T00:00:00.000+0000", items: [{ field: "status", fromString: "On Hold", toString: "In Progress" }] },
      { author: me, created: "2026-12-06T00:00:00.000+0000", items: [{ field: "status", fromString: "In Progress", toString: "Done" }] },
    ],
    comments: [{ author: me, created: "2026-12-02T05:00:00.000+0000", text: "Working on it" }],
    worklogs: [{ author: me, started: "2026-12-02T06:00:00.000+0000", timeSpentSeconds: 7200 }, { author: lead, started: "2026-12-02T06:00:00.000+0000", timeSpentSeconds: 60 }],
    categories: new Map([["to do", "new"], ["in progress", "indeterminate"], ["on hold", "indeterminate"], ["done", "done"]]),
    isHold,
    now: NOW,
  });
  assert.equal(tl.summary.firstAssignedToMe, "2026-12-01T01:00:00.000Z");
  assert.equal(tl.summary.started, "2026-12-02T00:00:00.000Z");
  assert.equal(tl.summary.finished, "2026-12-06T00:00:00.000Z");
  assert.equal(tl.summary.holdMs, 2 * 86_400_000);
  assert.deepEqual(tl.summary.heldBy, ["Lead"]);
  assert.equal(tl.summary.myComments, 1);
  assert.equal(tl.summary.myWorkSeconds, 7200);
  assert.equal(tl.events[0].kind, "created");
  assert.ok(tl.events.every((e, i) => i === 0 || tl.events[i - 1].at <= e.at));
});
