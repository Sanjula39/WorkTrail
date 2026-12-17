"use client";

import { useEffect, useRef } from "react";
import type { Ticket } from "@/lib/types";
import Timeline from "./Timeline";
import { FlagNote, StatusNote, fmtDate } from "./ui";

/** A ticket's details and story in a panel that slides in from the side. Esc or clicking outside closes it. */
export default function TicketSheet({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!ticket) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ticket, onClose]);

  if (!ticket) return null;
  const t = ticket;
  const facts: Array<[string, string]> = [
    ["Type", t.type ?? "—"],
    ["Priority", t.priority ?? "—"],
    ["Project", t.project ?? "—"],
    ["Created", fmtDate(t.created)],
    ["Due", fmtDate(t.due)],
    [t.mine ? "Assigned to" : "Now with", t.mine ? "You" : (t.assignee ?? "Nobody")],
  ];

  return (
    <div className="fade-in fixed inset-0 z-30 flex justify-end bg-ink/15 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        className="sheet-in m-2 flex h-[calc(100%-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-line bg-card-solid shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <p className="font-mono text-xs text-faint">{t.key}</p>
            <h2 id="sheet-title" className="mt-1 text-xl font-medium leading-snug text-ink">
              {t.summary}
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              <StatusNote group={t.group} status={t.status} />
              {t.flags.map((f) => (
                <FlagNote key={f} flag={f} />
              ))}
            </div>
          </div>
          <button
            ref={closeButton}
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-faint transition-colors hover:bg-sunk hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="mt-5 flex-1 overflow-y-auto px-6 pb-6">
          <dl className="grid grid-cols-3 gap-3">
            {facts.map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-sunk/70 px-3 py-2.5">
                <dt className="text-[11px] text-faint">{k}</dt>
                <dd className="truncate text-sm text-ink" title={v}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          <a
            href={t.url}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm text-sage-ink transition-colors hover:bg-sage-wash"
          >
            Open in Jira <span aria-hidden>↗</span>
          </a>
          <Timeline ticketKey={t.key} />
        </div>
      </aside>
    </div>
  );
}
