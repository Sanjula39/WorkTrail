import { NextResponse } from "next/server";
import { currentViewer, getJiraAccess } from "@/lib/auth";
import { demoTimeline } from "@/lib/demo";
import { JiraError, loadTimeline } from "@/lib/jira";
import { mode } from "@/lib/mode";
import { getSettings } from "@/lib/store";

export const runtime = "nodejs";

const KEY_RE = /^[A-Z][A-Z0-9_]{0,19}-\d{1,9}$/;

/** One ticket's history: who assigned it, every status change, comments and your logged work. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const key = (await params).key.toUpperCase();
  if (!KEY_RE.test(key)) return NextResponse.json({ error: "That isn't a ticket key." }, { status: 400 });
  const viewer = await currentViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first.", code: "signed-out" }, { status: 401 });
  const settings = await getSettings(viewer.owner);

  if (mode() === "demo") {
    const timeline = demoTimeline(key, settings);
    return timeline ? NextResponse.json(timeline) : NextResponse.json({ error: "No such ticket." }, { status: 404 });
  }

  const jira = await getJiraAccess();
  if (!jira) return NextResponse.json({ error: "Sign in again.", code: "signed-out" }, { status: 401 });
  try {
    return NextResponse.json(await loadTimeline(jira, viewer, settings, key));
  } catch (err) {
    if (err instanceof JiraError && (err.status === 404 || err.status === 403)) {
      return NextResponse.json({ error: "Jira no longer shows you this ticket." }, { status: 404 });
    }
    console.error("[timeline] Couldn't load", key, err);
    return NextResponse.json({ error: "Couldn't load this ticket's history." }, { status: 502 });
  }
}
