"use client";

import { useEffect, useState } from "react";
import type { TimelineResponse } from "@/lib/types";
import { duration, fmtDate } from "./ui";

function hours(seconds: number) {
  const h = seconds / 3600;
  return h >= 1 ? `${Math.round(h * 10) / 10} h` : `${Math.round(seconds / 60)} min`;
}

/** A ticket's story, loaded when its row is opened. Your own steps are marked in sage. */
export default function Timeline({ ticketKey }: { ticketKey: string }) {
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/work/${encodeURIComponent(ticketKey)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!live) return;
        if (!res.ok) setError(body.error ?? "Couldn't load the history.");
        else setData(body as TimelineResponse);
      })
      .catch(() => live && setError("Couldn't reach WorkTrail."));
    return () => {
      live = false;
    };
  }, [ticketKey]);

  if (error) return <p className="mt-4 text-sm text-soft">{error}</p>;
  if (!data) return <p className="mt-4 text-sm text-faint">Loading its story…</p>;

  const s = data.summary;
  const facts: Array<[string, string]> = [
    ["Came to you", fmtDate(s.firstAssignedToMe)],
    ["Started", fmtDate(s.started)],
    ["Finished", fmtDate(s.finished)],
    ["Time waiting", s.holdMs ? duration(s.holdMs) : "—"],
    ["Put on hold by", s.heldBy.join(", ") || "—"],
    ["Your comments", String(s.myComments)],
    ["Your logged time", s.myWorkSeconds ? hours(s.myWorkSeconds) : "—"],
  ];
  const events = mineOnly ? data.events.filter((e) => e.byMe) : data.events;

  return (
    <div className="mt-4 rounded-xl bg-sunk/60 p-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[11px] text-faint">{k}</dt>
            <dd className="text-sm text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 flex items-center justify-between">
        <h4 className="text-xs text-faint">How it went</h4>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-soft">
          <input type="checkbox" className="accent-[var(--sage)]" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
          Only what I did
        </label>
      </div>
      <ol className="mt-3 space-y-3">
        {events.map((e, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${e.byMe ? "bg-sage" : "bg-line"}`} />
            <div>
              <div className="text-ink">{e.text}</div>
              <div className="text-xs text-faint">
                {e.byMe ? "You" : (e.by ?? "Someone")} · {fmtDate(e.at, true)}
              </div>
            </div>
          </li>
        ))}
        {!events.length && <li className="text-sm text-faint">Nothing yet.</li>}
      </ol>
    </div>
  );
}
