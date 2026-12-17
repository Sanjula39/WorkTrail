"use client";

import { useMemo, useState } from "react";
import { downloadText, toCsv } from "@/lib/csv";
import type { Ticket } from "@/lib/types";
import { localDay } from "@/lib/work";
import { GROUP_LABEL, fmtDate } from "./ui";

/** A work report for a date range, to bring to a 1:1 or review. Print it or download it as CSV. */
export default function Report({ tickets, name }: { tickets: Ticket[]; name: string }) {
  const [from, setFrom] = useState(() => localDay(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(() => localDay(new Date()));

  const sections = useMemo(() => {
    const inRange = (iso: string | null) => {
      if (!iso) return false;
      const day = localDay(new Date(iso));
      return day >= from && day <= to;
    };
    return [
      { title: "Finished", hint: "Done while assigned to you", list: tickets.filter((t) => t.mine && t.group === "done" && inRange(t.resolved)) },
      { title: "Worked on", hint: "Yours, not finished yet, changed in this period", list: tickets.filter((t) => t.mine && (t.group === "progress" || t.group === "todo") && inRange(t.updated)) },
      { title: "On hold", hint: "Waiting on someone or something else", list: tickets.filter((t) => t.mine && t.group === "hold") },
      { title: "Moved away from you", hint: "Once yours, now someone else's or unassigned", list: tickets.filter((t) => !t.mine && inRange(t.updated)) },
    ];
  }, [tickets, from, to]);

  function exportCsv() {
    const rows: Array<Array<string | null>> = [["Section", "Key", "Summary", "Status", "Group", "Assignee", "Created", "Updated", "Finished", "Due", "Link"]];
    for (const s of sections) {
      for (const t of s.list) {
        rows.push([s.title, t.key, t.summary, t.status, GROUP_LABEL[t.group], t.assignee, t.created.slice(0, 10), t.updated.slice(0, 10), t.resolved?.slice(0, 10) ?? null, t.due, t.url]);
      }
    }
    downloadText(`work-report-${from}-to-${to}.csv`, toCsv(rows));
  }

  return (
    <section className="rounded-xl border border-line bg-card p-5 print:border-0 print:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-light text-ink">Your work report</h2>
          <p className="text-sm text-faint">
            {name} · {fmtDate(from)} – {fmtDate(to)}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col text-xs text-faint">
            From
            <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1 text-sm text-ink" />
          </label>
          <label className="flex flex-col text-xs text-faint">
            To
            <input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1 text-sm text-ink" />
          </label>
          <button onClick={exportCsv} className="rounded-full border border-line px-3 py-1.5 hover:bg-sunk">
            Download CSV
          </button>
          <button onClick={() => window.print()} className="rounded-full bg-sage px-3 py-1.5 font-medium text-white hover:bg-sage-ink">
            Print / Save as PDF
          </button>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {sections.map((s) => (
          <div key={s.title} className="rounded-xl bg-sunk px-4 py-3">
            <dt className="text-xs text-faint">{s.title}</dt>
            <dd className="text-2xl font-light">{s.list.length}</dd>
          </div>
        ))}
      </dl>

      {sections.map((s) => (
        <div key={s.title} className="mt-6 break-inside-avoid">
          <h3 className="font-medium">
            {s.title} <span className="font-normal text-faint">({s.list.length})</span>
          </h3>
          <p className="text-xs text-faint">{s.hint}</p>
          {s.list.length ? (
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-xs text-faint">
                <tr>
                  <th className="py-1 pr-3 font-medium">Key</th>
                  <th className="py-1 pr-3 font-medium">Summary</th>
                  <th className="py-1 pr-3 font-medium">Status</th>
                  <th className="py-1 font-medium">{s.title === "Finished" ? "Finished" : "Updated"}</th>
                </tr>
              </thead>
              <tbody>
                {s.list.map((t) => (
                  <tr key={t.key} className="border-t border-line">
                    <td className="py-1.5 pr-3 font-mono text-xs">
                      <a href={t.url} target="_blank" rel="noreferrer" className="text-sage-ink hover:underline">
                        {t.key}
                      </a>
                    </td>
                    <td className="py-1.5 pr-3">{t.summary}</td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{t.status}</td>
                    <td className="py-1.5 whitespace-nowrap">{fmtDate(s.title === "Finished" ? t.resolved : t.updated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 text-sm text-faint">None in this period.</p>
          )}
        </div>
      ))}
    </section>
  );
}
