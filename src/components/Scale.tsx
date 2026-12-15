"use client";
/** One question rated 1–5 with large touch targets. */
export function Scale({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 text-sm">{label}</span>
      <div className="flex gap-1" dir="ltr" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)}
            className={`h-9 w-9 rounded-lg text-sm font-bold tabular-nums transition-colors active:scale-95 ${n <= value ? "bg-desert text-white" : "bg-sand-light text-ink/70"}`}>{n}</button>
        ))}
      </div>
    </div>
  );
}
