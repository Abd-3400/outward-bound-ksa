import { MONTHS } from "@/lib/seasons";

/** Twelve month cells. With `onToggle` each one becomes a button. */
export default function Strip({ months, color, now = 0, label, onToggle }: { months: number[]; color: string; now?: number; label?: string; onToggle?: (month: number) => void }) {
  const cell = (i: number) => ({ className: i + 1 === now ? "now" : "", style: months.includes(i + 1) ? { background: color, color: "#fff" } : undefined });
  if (!onToggle) return <div className="strip" aria-hidden>{MONTHS.map((m, i) => <i key={m} {...cell(i)}>{i + 1}</i>)}</div>;
  return (
    <div className="strip edit" role="group" aria-label={label}>
      {MONTHS.map((m, i) => <button key={m} type="button" aria-label={m} aria-pressed={months.includes(i + 1)} onClick={() => onToggle(i + 1)} {...cell(i)}>{i + 1}</button>)}
    </div>
  );
}
