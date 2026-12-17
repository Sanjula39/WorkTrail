import type { Flag, Group } from "@/lib/types";

export const GROUP_LABEL: Record<Group, string> = {
  todo: "Up next",
  progress: "Working on",
  hold: "Waiting",
  done: "Done",
};

const GROUP_DOT: Record<Group, string> = {
  todo: "bg-faint",
  progress: "bg-mist",
  hold: "bg-sand",
  done: "bg-sage",
};

/**
 * Gentle words for each alert. Nothing shouts: soft tones, a small dot and words, never color alone.
 * Reminders are about the ticket, not a judgement of the person.
 */
export const FLAG_INFO: Record<Flag, { label: string; tone: string; dot: string }> = {
  overdue: { label: "Past its due date", tone: "text-sand-ink", dot: "bg-sand" },
  "due-soon": { label: "Coming up", tone: "text-soft", dot: "bg-mist" },
  stale: { label: "Quiet for a while", tone: "text-faint", dot: "bg-faint" },
  "long-hold": { label: "Waiting a while", tone: "text-sand-ink", dot: "bg-sand" },
  "handed-off": { label: "With someone else now", tone: "text-faint", dot: "bg-faint" },
};

export function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${className}`} />;
}

export function FlagNote({ flag }: { flag: Flag }) {
  const f = FLAG_INFO[flag];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${f.tone}`}>
      <Dot className={f.dot} />
      {f.label}
    </span>
  );
}

export function StatusNote({ group, status }: { group: Group; status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-soft" title={GROUP_LABEL[group]}>
      <Dot className={GROUP_DOT[group]} />
      {status}
    </span>
  );
}

export function fmtDate(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months === 1 ? "a month ago" : `${months} months ago`;
}

export function duration(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Frosted card: translucent over the soft background glow. */
export const card = "rounded-3xl border border-line bg-card shadow-soft backdrop-blur-xl";
export const quietButton =
  "rounded-full px-3.5 py-1.5 text-sm text-soft transition-colors hover:bg-sunk hover:text-ink disabled:opacity-50";
export const primaryButton =
  "rounded-full bg-sage px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sage-ink disabled:opacity-60 dark:text-paper";
export const field =
  "rounded-xl border border-line bg-card-solid px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-sage focus:outline-none";
