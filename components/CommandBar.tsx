"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ticket } from "@/lib/types";
import { StatusNote } from "./ui";

export interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

/**
 * Ctrl+K / ⌘K: type to jump to any ticket or action. Arrow keys move, Enter opens, Esc closes.
 */
export default function CommandBar({
  open,
  onClose,
  tickets,
  commands,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  tickets: Ticket[];
  commands: Command[];
  onPick: (key: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cmds = commands
      .filter((c) => !q || c.label.toLowerCase().includes(q))
      .map((c) => ({ kind: "command" as const, c }));
    const ts = tickets
      .filter((t) => !q || t.key.toLowerCase().includes(q) || t.summary.toLowerCase().includes(q))
      .slice(0, 8)
      .map((t) => ({ kind: "ticket" as const, t }));
    return q ? [...ts, ...cmds] : [...cmds, ...ts.slice(0, 5)];
  }, [query, tickets, commands]);

  if (!open) return null;

  const close = () => {
    setQuery("");
    setIndex(0);
    onClose();
  };
  const choose = (i: number) => {
    const r = results[i];
    if (!r) return;
    close();
    if (r.kind === "command") r.c.run();
    else onPick(r.t.key);
  };
  const active = Math.min(index, Math.max(0, results.length - 1));

  return (
    <div className="fade-in fixed inset-0 z-40 flex items-start justify-center bg-ink/15 px-4 pt-[14vh] backdrop-blur-sm" onClick={close}>
      <div
        role="dialog"
        aria-label="Search and actions"
        className="settle w-full max-w-lg overflow-hidden rounded-3xl border border-line bg-card-solid shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-5">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-faint" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex(Math.min(active + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex(Math.max(active - 1, 0));
              } else if (e.key === "Enter") {
                // Stop the same keypress from also "clicking" the ticket panel's close button once it takes focus.
                e.preventDefault();
                choose(active);
              }
            }}
            placeholder="Find a ticket or do something…"
            aria-label="Search"
            role="combobox"
            aria-expanded
            aria-controls="command-results"
            aria-activedescendant={results.length ? `cmd-${active}` : undefined}
            className="h-14 flex-1 bg-transparent text-[15px] text-ink placeholder:text-faint focus:outline-none"
          />
          <kbd className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[10px] text-faint">Esc</kbd>
        </div>
        <ul id="command-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {results.map((r, i) => (
            <li
              key={r.kind === "command" ? r.c.id : r.t.key}
              id={`cmd-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setIndex(i)}
              onClick={() => choose(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 ${i === active ? "bg-sunk" : ""}`}
            >
              {r.kind === "command" ? (
                <>
                  <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-sage-wash text-xs text-sage-ink">→</span>
                  <span className="flex-1 text-sm text-ink">{r.c.label}</span>
                  {r.c.hint && <span className="text-xs text-faint">{r.c.hint}</span>}
                </>
              ) : (
                <>
                  <span className="w-20 shrink-0 font-mono text-xs text-faint">{r.t.key}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{r.t.summary}</span>
                  <StatusNote group={r.t.group} status={r.t.status} />
                </>
              )}
            </li>
          ))}
          {!results.length && <li className="px-3 py-6 text-center text-sm text-faint">Nothing matches.</li>}
        </ul>
      </div>
    </div>
  );
}
