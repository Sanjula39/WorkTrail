"use client";

import { useState } from "react";
import type { WeekCount } from "@/lib/types";
import { card, fmtDate } from "./ui";

/** Tickets you finished per week: one soft series, no legend; hover or focus a bar for its number. */
export default function WeeklyChart({ weeks }: { weeks: WeekCount[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.done));
  const total = weeks.reduce((n, w) => n + w.done, 0);
  const shown = active ?? weeks.length - 1;

  return (
    <div className={`${card} settle flex h-full flex-col p-5`}>
      <p className="text-sm text-soft">Finished each week</p>
      <p className="mt-0.5 h-5 text-xs text-faint" aria-live="polite">
        {weeks[shown] && (
          <>
            {active === null ? "This week" : `Week of ${fmtDate(weeks[shown].week)}`}: {weeks[shown].done}
          </>
        )}
      </p>
      <div className="mt-4 flex min-h-24 flex-1 items-end gap-[3px]" role="list" aria-label={`Tickets finished per week, ${total} in ${weeks.length} weeks`}>
        {weeks.map((w, i) => (
          <button
            key={w.week}
            type="button"
            role="listitem"
            aria-label={`Week of ${fmtDate(w.week)}: ${w.done} finished`}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            className="flex h-full flex-1 items-end"
          >
            <span
              className={`block w-full rounded-t-[4px] transition-opacity ${w.done ? "bg-sage" : "bg-line"} ${
                shown === i ? "opacity-100" : "opacity-55"
              }`}
              style={{ height: w.done ? `${Math.max(6, (w.done / max) * 100)}%` : "3px" }}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-faint">
        <span>{weeks[0] && fmtDate(weeks[0].week)}</span>
        <span>now</span>
      </div>
    </div>
  );
}
