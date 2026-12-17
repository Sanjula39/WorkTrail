"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { downloadText, toCsv } from "@/lib/csv";
import type { Group, Ticket, WorkResponse } from "@/lib/types";
import CommandBar, { type Command } from "./CommandBar";
import ProgressRing from "./ProgressRing";
import Report from "./Report";
import SettingsPanel from "./SettingsPanel";
import ThemeToggle from "./ThemeToggle";
import TicketSheet from "./TicketSheet";
import WeeklyChart from "./WeeklyChart";
import { FLAG_INFO, FlagNote, GROUP_LABEL, StatusNote, ago, card, fmtDate, greeting, quietButton } from "./ui";

type View = Group | "others";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "progress", label: "Working on" },
  { id: "hold", label: "Waiting" },
  { id: "todo", label: "Up next" },
  { id: "done", label: "Done" },
  { id: "others", label: "With others" },
];

const REFRESH_MS = 10 * 60_000;
const REMINDER_FLAGS = new Set(["overdue", "long-hold", "due-soon"]);

function inView(t: Ticket, view: View): boolean {
  return view === "others" ? !t.mine : t.mine && t.group === view;
}

const firstName = (name: string) => name.split(/\s+/)[0] || name;

/** One quiet sentence instead of a wall of numbers. */
function summaryLine(working: number, finishedLately: number): string {
  const first = working === 0 ? "Nothing is in progress right now." : `You're working on ${working} ${working === 1 ? "thing" : "things"}.`;
  return finishedLately > 0 ? `${first} You finished ${finishedLately} in the last 30 days. That's real progress.` : first;
}

function TicketRow({ t, onOpen, compact, showOwner }: { t: Ticket; onOpen: (key: string) => void; compact?: boolean; showOwner?: boolean }) {
  const notes = t.flags.filter((f) => f !== "handed-off");
  return (
    <li>
      <button
        onClick={() => onOpen(t.key)}
        className={`group flex w-full items-center gap-3 text-left transition-colors hover:bg-sunk/60 ${compact ? "px-4 py-3" : "px-5 py-4"}`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`${compact ? "text-sm" : "text-[15px]"} text-ink`}>{t.summary}</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-mono text-[11px] text-faint">{t.key}</span>
            <StatusNote group={t.group} status={t.status} />
            {notes.map((f) => (
              <FlagNote key={f} flag={f} />
            ))}
            {showOwner && !t.mine && <span className="text-xs text-faint">now with {t.assignee ?? "nobody"}</span>}
            {!compact && (
              <span className="ml-auto text-xs text-faint">
                {t.group === "done" && t.resolved ? `finished ${fmtDate(t.resolved)}` : t.due ? `due ${fmtDate(t.due)}` : `updated ${ago(t.updated)}`}
              </span>
            )}
          </span>
        </span>
        <span aria-hidden className="text-faint opacity-0 transition-opacity group-hover:opacity-100">
          ›
        </span>
      </button>
    </li>
  );
}

function Tile({ title, note, className = "", children }: { title?: string; note?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`${card} settle flex flex-col overflow-hidden ${className}`}>
      {title && (
        <header className="px-5 pt-5">
          <h2 className="text-sm font-medium text-soft">{title}</h2>
          {note && <p className="text-xs text-faint">{note}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-6" aria-label="Loading" role="status">
      <div className="skeleton h-44 lg:col-span-4" />
      <div className="skeleton h-44 lg:col-span-2" />
      <div className="skeleton h-64 lg:col-span-4" />
      <div className="skeleton h-64 lg:col-span-2" />
      <span className="sr-only">Gathering your work…</span>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<WorkResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState<"home" | "report">("home");
  const [view, setView] = useState<View>("progress");
  const [selected, setSelected] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showCommand, setShowCommand] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/work", { cache: "no-store" });
      const body = await res.json();
      if (res.status === 401 && body.code === "signed-out") {
        window.location.href = "/login";
        return;
      }
      if (!res.ok) throw new Error(body.error ?? "Couldn't load your tickets.");
      setData(body as WorkResponse);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your tickets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Ctrl+K / ⌘K anywhere opens the command bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommand((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tickets = useMemo(() => data?.tickets ?? [], [data]);
  const working = useMemo(() => tickets.filter((t) => t.mine && t.group === "progress"), [tickets]);
  const openMine = useMemo(() => tickets.filter((t) => t.mine && t.group !== "done").length, [tickets]);
  const reminders = useMemo(
    // In-progress tickets already sit under "Right now" with their note, so they aren't repeated here.
    () => tickets.filter((t) => t.mine && t.group !== "progress" && t.group !== "done" && t.flags.some((f) => REMINDER_FLAGS.has(f))),
    [tickets],
  );
  const fetchedAt = data?.fetchedAt;
  const recentWins = useMemo(() => {
    if (!fetchedAt) return [];
    const since = new Date(fetchedAt).getTime() - 30 * 86_400_000;
    return tickets
      .filter((t) => t.mine && t.group === "done" && t.resolved && new Date(t.resolved).getTime() >= since)
      .sort((a, b) => (b.resolved ?? "").localeCompare(a.resolved ?? ""));
  }, [tickets, fetchedAt]);
  const listed = useMemo(() => tickets.filter((t) => inView(t, view)), [tickets, view]);
  const selectedTicket = tickets.find((t) => t.key === selected) ?? null;
  const closeSheet = useCallback(() => setSelected(null), []);

  const exportList = useCallback(() => {
    const rows: Array<Array<string | null>> = [["Key", "Summary", "Status", "Group", "Yours now", "Assignee", "Priority", "Type", "Project", "Created", "Updated", "Finished", "Due", "Notes", "Link"]];
    for (const t of tickets) {
      rows.push([t.key, t.summary, t.status, GROUP_LABEL[t.group], t.mine ? "Yes" : "No", t.assignee, t.priority, t.type, t.project, t.created.slice(0, 10), t.updated.slice(0, 10), t.resolved?.slice(0, 10) ?? null, t.due, t.flags.map((f) => FLAG_INFO[f].label).join("; "), t.url]);
    }
    downloadText(`my-tickets-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
  }, [tickets]);

  const showList = useCallback((v: View) => {
    setPage("home");
    setView(v);
    setTimeout(() => document.getElementById("everything")?.scrollIntoView({ behavior: "smooth" }), 50);
  }, []);

  const commands: Command[] = useMemo(
    () => [
      { id: "report", label: "Open my work report", run: () => setPage("report") },
      { id: "waiting", label: "Show what I'm waiting on", run: () => showList("hold") },
      { id: "done", label: "Show everything I finished", run: () => showList("done") },
      { id: "others", label: "Show tickets now with others", run: () => showList("others") },
      { id: "refresh", label: "Refresh from Jira", run: () => void load() },
      { id: "csv", label: "Download all as CSV", run: exportList },
      { id: "settings", label: "Settings", run: () => setShowSettings(true) },
    ],
    [load, exportList, showList],
  );

  const ratioTotal = recentWins.length + openMine;

  return (
    <div className="flex flex-1 flex-col">
      <header className="no-print sticky top-0 z-20 border-b border-line bg-paper/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-5 py-3">
          <button onClick={() => setPage("home")} className="flex items-center gap-2.5 text-sm font-medium text-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-7 w-7" />
            <span className="hidden sm:inline">WorkTrail</span>
          </button>
          <button
            onClick={() => setShowCommand(true)}
            className="mx-auto flex w-full max-w-xs items-center gap-2 rounded-full border border-line bg-card px-4 py-1.5 text-sm text-faint transition-colors hover:text-soft"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span className="flex-1 text-left">Search</span>
            <kbd className="font-mono text-[10px]">Ctrl K</kbd>
          </button>
          <nav className="flex items-center gap-1">
            <button onClick={() => setPage(page === "report" ? "home" : "report")} className={quietButton}>
              {page === "report" ? "Home" : "Report"}
            </button>
            <button onClick={() => setShowSettings(true)} className={`${quietButton} hidden sm:block`}>
              Settings
            </button>
            <ThemeToggle />
            {data?.mode === "signin" && (
              <form action="/api/auth/logout" method="post">
                <button className={quietButton}>Sign out</button>
              </form>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-24 pt-8">
        {error && data && (
          <p role="status" className="no-print mb-5 rounded-2xl bg-sunk px-4 py-3 text-sm text-soft">
            Couldn&apos;t refresh just now, so you&apos;re seeing what was loaded earlier.
          </p>
        )}

        {!data ? (
          error ? (
            <div className={`${card} mx-auto max-w-md p-8 text-center`}>
              <p className="text-soft">{error}</p>
              <button onClick={load} className={`${quietButton} mt-4 border border-line`}>
                Try again
              </button>
            </div>
          ) : (
            <Skeleton />
          )
        ) : page === "report" ? (
          <Report tickets={tickets} name={data.viewer.name} />
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-6">
              <Tile className="justify-between p-7 lg:col-span-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-faint">
                    {new Date(data.fetchedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
                  </p>
                  <h1 className="mt-3 text-4xl font-light tracking-tight text-ink sm:text-5xl">
                    {greeting()}, {firstName(data.viewer.name)}.
                  </h1>
                  <p className="mt-3 max-w-lg text-soft">{summaryLine(working.length, recentWins.length)}</p>
                </div>
                <p className="mt-6 text-xs text-faint">
                  {data.mode === "demo" ? "Sample data · " : ""}Updated {ago(data.fetchedAt)} ·{" "}
                  <button onClick={load} disabled={loading} className="underline-offset-4 hover:text-soft hover:underline disabled:opacity-60">
                    {loading ? "refreshing…" : "refresh"}
                  </button>
                </p>
              </Tile>

              <Tile className="items-center justify-center gap-4 p-6 text-center lg:col-span-2">
                <div className="relative">
                  <ProgressRing value={recentWins.length} total={ratioTotal} />
                  <span className="absolute inset-0 flex items-center justify-center text-2xl font-light text-ink">
                    {ratioTotal ? Math.round((recentWins.length / ratioTotal) * 100) : 0}%
                  </span>
                </div>
                <p className="text-sm text-soft">
                  {recentWins.length} of {ratioTotal} cleared
                  <span className="block text-xs text-faint">finished in 30 days vs. still open</span>
                </p>
              </Tile>

              <Tile title="Right now" note="What you're working on" className="lg:col-span-4">
                {working.length ? (
                  <ul className="mt-2 divide-y divide-line">
                    {working.map((t) => (
                      <TicketRow key={t.key} t={t} onOpen={setSelected} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-5 pb-6 pt-3 text-sm text-soft">Nothing in progress. A good moment to pick the next thing, or to rest.</p>
                )}
              </Tile>

              <Tile title="Worth a gentle look" note="Nudges, not alarms" className="lg:col-span-2">
                {reminders.length ? (
                  <>
                    <ul className="mt-2 divide-y divide-line">
                      {reminders.slice(0, 4).map((t) => (
                        <TicketRow key={t.key} t={t} onOpen={setSelected} compact />
                      ))}
                    </ul>
                    {reminders.length > 4 && (
                      <button onClick={() => showList("hold")} className="px-4 pb-4 pt-1 text-left text-xs text-sage-ink hover:underline">
                        {reminders.length - 4} more
                      </button>
                    )}
                  </>
                ) : (
                  <p className="px-5 pb-6 pt-3 text-sm text-soft">Nothing needs you right now.</p>
                )}
              </Tile>

              <Tile title="Recently finished" note="Your last 30 days" className="lg:col-span-3">
                <ul className="mt-3 space-y-1 px-3 pb-3">
                  {recentWins.slice(0, 5).map((t) => (
                    <li key={t.key}>
                      <button onClick={() => setSelected(t.key)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left text-sm hover:bg-sunk/60">
                        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-wash text-[10px] text-sage-ink">
                          ✓
                        </span>
                        <span className="min-w-0 flex-1 truncate text-ink">{t.summary}</span>
                        <span className="shrink-0 text-xs text-faint">{fmtDate(t.resolved)}</span>
                      </button>
                    </li>
                  ))}
                  {!recentWins.length && <li className="px-2 py-2 text-sm text-soft">Nothing finished yet this month, and that&apos;s okay.</li>}
                </ul>
                {recentWins.length > 5 && (
                  <button onClick={() => showList("done")} className="px-5 pb-5 text-left text-xs text-sage-ink hover:underline">
                    See everything you finished
                  </button>
                )}
              </Tile>

              <div className="lg:col-span-3">
                <WeeklyChart weeks={data.weekly} />
              </div>
            </div>

            <section aria-labelledby="everything-title" id="everything" className="mt-14 scroll-mt-20">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <h2 id="everything-title" className="text-lg font-medium text-ink">
                  All your work
                </h2>
                <div role="tablist" aria-label="Group" className="no-print flex flex-wrap gap-1 rounded-full border border-line bg-card p-1 backdrop-blur-xl sm:ml-auto">
                  {VIEWS.map((v) => (
                    <button
                      key={v.id}
                      role="tab"
                      aria-selected={view === v.id}
                      onClick={() => setView(v.id)}
                      className={`rounded-full px-3.5 py-1.5 text-sm transition-all ${
                        view === v.id ? "bg-card-solid text-ink shadow-soft" : "text-soft hover:text-ink"
                      }`}
                    >
                      {v.label} <span className="text-xs text-faint">{tickets.filter((t) => inView(t, v.id)).length}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className={`${card} overflow-hidden`}>
                {listed.length ? (
                  <ul className="divide-y divide-line">
                    {listed.map((t) => (
                      <TicketRow key={t.key} t={t} onOpen={setSelected} showOwner />
                    ))}
                  </ul>
                ) : (
                  <p className="px-5 py-8 text-center text-sm text-soft">Nothing here.</p>
                )}
              </div>

              {view === "others" && data.gone.length > 0 && (
                <div className={`${card} mt-4 p-5`}>
                  <h3 className="text-sm font-medium text-ink">Kept for your records</h3>
                  <p className="mt-1 text-xs text-faint">
                    These were yours but Jira doesn&apos;t show them anymore (deleted, moved, or access changed). WorkTrail remembers them.
                  </p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {data.gone.map((g) => (
                      <li key={g.key} className="flex flex-wrap items-baseline gap-x-3">
                        <span className="font-mono text-xs text-faint">{g.key}</span>
                        <span className="flex-1 text-ink">{g.summary}</span>
                        <span className="text-xs text-faint">last seen {ago(g.lastSeen)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="no-print mt-3 flex items-center justify-between gap-3">
                <p className="text-xs text-faint">Tip: press Ctrl K to jump to any ticket.</p>
                <button onClick={exportList} className={quietButton}>
                  Download all as CSV
                </button>
              </div>
              {data.truncated && (
                <p className="mt-2 text-xs text-faint">Showing your 1,000 most recently updated tickets. You can shorten the history in Settings.</p>
              )}
            </section>
          </>
        )}
      </main>

      <TicketSheet ticket={selectedTicket} onClose={closeSheet} />
      <CommandBar open={showCommand} onClose={() => setShowCommand(false)} tickets={tickets} commands={commands} onPick={setSelected} />
      {showSettings && data && (
        <SettingsPanel
          settings={data.settings}
          statuses={data.statuses}
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            setShowSettings(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
