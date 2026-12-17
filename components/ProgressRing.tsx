/** A soft ring showing how much of your recent load is cleared. Decorative: the numbers sit beside it in text. */
export default function ProgressRing({ value, total, size = 112 }: { value: number; total: number; size?: number }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = total ? Math.min(1, value / total) : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunk)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--sage)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * ratio} ${c}`}
        style={{ transition: "stroke-dasharray 1s cubic-bezier(0.2,0.7,0.2,1)" }}
      />
    </svg>
  );
}
