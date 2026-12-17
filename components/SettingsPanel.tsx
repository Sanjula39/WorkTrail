"use client";

import { useState } from "react";
import type { WorkSettings } from "@/lib/types";

/** Choose which statuses mean "On Hold", how far back to look, and when to flag tickets. */
export default function SettingsPanel({
  settings,
  statuses,
  onClose,
  onSaved,
}: {
  settings: WorkSettings;
  statuses: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [extra, setExtra] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const holdSet = new Set(draft.holdStatuses.map((s) => s.toLowerCase()));
  const options = [...new Set([...statuses, ...draft.holdStatuses])].sort((a, b) => a.localeCompare(b));

  const toggle = (status: string) =>
    setDraft((d) => ({
      ...d,
      holdStatuses: holdSet.has(status.toLowerCase())
        ? d.holdStatuses.filter((s) => s.toLowerCase() !== status.toLowerCase())
        : [...d.holdStatuses, status],
    }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Couldn't save.");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  const num = (key: "historyMonths" | "staleDays" | "holdDays", label: string, min: number, max: number, unit: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <span className="flex items-center gap-1.5">
        <input
          type="number"
          min={min}
          max={max}
          value={draft[key]}
          onChange={(e) => setDraft((d) => ({ ...d, [key]: Math.min(max, Math.max(min, Number(e.target.value) || min)) }))}
          className="w-16 rounded-lg border border-line bg-card px-2 py-1 text-right"
        />
        <span className="w-12 text-faint">{unit}</span>
      </span>
    </label>
  );

  return (
    <div className="fade-in fixed inset-0 z-30 flex justify-end bg-ink/15 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="Settings"
        className="sheet-in m-2 h-[calc(100%-1rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-card-solid p-6 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Settings</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-faint hover:bg-sunk" aria-label="Close">
            ✕
          </button>
        </div>

        <h3 className="mt-5 text-sm font-medium">Which statuses mean &quot;On Hold&quot;?</h3>
        <p className="mt-1 text-xs text-faint">
          Jira has no built-in Hold group, so tick the statuses your team uses for waiting or blocked work.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((s) => (
            <label
              key={s}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                holdSet.has(s.toLowerCase())
                  ? "border-sand bg-sand-wash text-sand-ink"
                  : "border-line text-soft"
              }`}
            >
              <input type="checkbox" className="sr-only" checked={holdSet.has(s.toLowerCase())} onChange={() => toggle(s)} />
              <span aria-hidden>{holdSet.has(s.toLowerCase()) ? "✓" : "+"}</span>
              {s}
            </label>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = extra.trim();
            if (v && !holdSet.has(v.toLowerCase())) setDraft((d) => ({ ...d, holdStatuses: [...d.holdStatuses, v] }));
            setExtra("");
          }}
        >
          <input
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="Add another status name"
            className="flex-1 rounded-lg border border-line bg-card px-2 py-1 text-sm"
          />
          <button className="rounded-lg border border-line px-3 text-sm">Add</button>
        </form>

        <h3 className="mt-6 text-sm font-medium">History and alerts</h3>
        <div className="mt-3 space-y-3">
          {num("historyMonths", "Load past tickets from the last", 1, 36, "months")}
          {num("staleDays", "Flag open tickets with no update for", 1, 90, "days")}
          {num("holdDays", "Flag tickets on hold for", 1, 90, "days")}
        </div>

        {error && <p className="mt-4 text-sm text-sand-ink">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-full px-4 py-2 text-sm text-soft hover:bg-sunk">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-full bg-sage px-4 py-2 text-sm font-medium text-white hover:bg-sage-ink disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </aside>
    </div>
  );
}
