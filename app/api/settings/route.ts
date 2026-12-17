import { NextResponse } from "next/server";
import { currentViewer } from "@/lib/auth";
import { cleanSettings, getSettings, saveSettings } from "@/lib/store";

export const runtime = "nodejs";

export async function GET() {
  const viewer = await currentViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json(await getSettings(viewer.owner));
}

export async function PUT(request: Request) {
  const viewer = await currentViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Expected an object." }, { status: 400 });
  const settings = cleanSettings({ ...(await getSettings(viewer.owner)), ...(body as object) });
  await saveSettings(viewer.owner, settings);
  return NextResponse.json(settings);
}
