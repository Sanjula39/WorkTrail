import { NextResponse } from "next/server";
import { assembleWork } from "@/lib/assemble";
import { currentViewer, getJiraAccess } from "@/lib/auth";
import { demoRemembered, demoTickets } from "@/lib/demo";
import { JiraError, searchMyTickets } from "@/lib/jira";
import { mode } from "@/lib/mode";
import { getSettings, rememberTickets } from "@/lib/store";

export const runtime = "nodejs";

/** All your tickets, sorted into groups, with alerts, weekly counts and the history of vanished tickets. */
export async function GET() {
  const m = mode();
  if (m === "setup") return NextResponse.json({ error: "WorkTrail isn't set up yet. See README.md." }, { status: 503 });
  const viewer = await currentViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first.", code: "signed-out" }, { status: 401 });
  const settings = await getSettings(viewer.owner);
  const who = { name: viewer.name, avatarUrl: viewer.avatarUrl, site: viewer.site };

  if (m === "demo") {
    return NextResponse.json(
      assembleWork({ bases: demoTickets(), viewer: who, mode: m, settings, remembered: demoRemembered(), truncated: false }),
    );
  }

  const jira = await getJiraAccess();
  if (!jira) return NextResponse.json({ error: "Your Jira sign-in expired. Sign in again.", code: "signed-out" }, { status: 401 });
  try {
    const { tickets, truncated } = await searchMyTickets(jira, viewer, settings);
    const remembered = await rememberTickets(
      viewer.owner,
      tickets.map((t) => ({ key: t.key, summary: t.summary, url: t.url, status: t.status, updated: t.updated, mine: t.mine })),
    );
    return NextResponse.json(assembleWork({ bases: tickets, viewer: who, mode: m, settings, remembered, truncated }));
  } catch (err) {
    if (err instanceof JiraError && err.status === 401) {
      return NextResponse.json({ error: "Jira didn't accept your sign-in. Sign in again.", code: "signed-out" }, { status: 401 });
    }
    console.error("[work] Couldn't load tickets:", err);
    return NextResponse.json({ error: "Couldn't load your tickets from Jira. Try again in a moment." }, { status: 502 });
  }
}
