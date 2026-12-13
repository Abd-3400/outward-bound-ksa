"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Mic, MicOff, Minus, Plus, X } from "lucide-react";
import { RATING_LABELS } from "@/lib/constants";

// ------------------------------------------------------------------ toast
type ToastKind = "ok" | "warn" | "err";
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const push = useCallback((msg: string, kind: ToastKind = "ok") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, msg, kind }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 print:hidden">
        {items.map((t) => (
          <div
            key={t.id}
            className={`ob-toast pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${
              t.kind === "ok" ? "bg-forest" : t.kind === "warn" ? "bg-desert" : "bg-danger"
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Standard message after a write() call. */
export function savedMsg(result: "saved" | "queued", what = "تم الحفظ") {
  return result === "saved" ? `${what} ✓` : `${what} على الجهاز — ستتم المزامنة عند عودة الاتصال`;
}

// ------------------------------------------------------------------ layout bits
export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: string; back?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      {back && (
        <Link href={back} className="mt-1 rounded-full bg-white p-2 text-navy shadow-card" aria-label="رجوع">
          <ChevronRight className="h-5 w-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1" data-tour="page-title">
        <h1 className="text-xl font-bold text-navy sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2 print:hidden" data-tour="page-actions">{actions}</div>}
    </div>
  );
}

export function Badge({ children, tone = "navy" }: { children: ReactNode; tone?: "navy" | "forest" | "desert" | "danger" | "muted" | "warn" }) {
  const map = {
    navy: "bg-navy/10 text-navy",
    forest: "bg-forest/10 text-forest",
    desert: "bg-desert/15 text-desert",
    danger: "bg-danger/10 text-danger",
    muted: "bg-ink/5 text-muted",
    warn: "bg-warn/15 text-[#8a5a00]",
  } as const;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[tone]}`}>{children}</span>;
}

export function Stat({ label, value, icon, tone = "navy", href }: { label: string; value: ReactNode; icon?: ReactNode; tone?: "navy" | "forest" | "desert" | "danger"; href?: string }) {
  const colors = { navy: "text-navy bg-navy/10", forest: "text-forest bg-forest/10", desert: "text-desert bg-desert/15", danger: "text-danger bg-danger/10" };
  const body = (
    <div className="card card-hover flex items-center gap-3 p-4">
      {icon && <div className={`rounded-2xl p-3 ${colors[tone]}`}>{icon}</div>}
      <div>
        <div className="text-2xl font-bold tabular-nums text-ink">{value}</div>
        <div className="text-xs text-muted">{label}</div>
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

// ------------------------------------------------------------------ inputs
export function Stepper({ value, onChange, min = 0, max = 9999, size = "md" }: { value: number; onChange: (v: number) => void; min?: number; max?: number; size?: "md" | "sm" }) {
  const btn = size === "md" ? "h-11 w-11" : "h-9 w-9";
  return (
    <div className="inline-flex items-center gap-1 rounded-2xl bg-sand-light p-1" dir="ltr">
      <button type="button" className={`${btn} grid place-items-center rounded-xl bg-white text-navy shadow-sm active:scale-95 disabled:opacity-40`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="إنقاص">
        <Minus className="h-5 w-5" />
      </button>
      <input
        inputMode="numeric"
        className="w-14 bg-transparent text-center text-lg font-bold text-ink outline-none"
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/[^\d]/g, "") || "0", 10);
          onChange(Math.min(max, Math.max(min, n)));
        }}
      />
      <button type="button" className={`${btn} grid place-items-center rounded-xl bg-navy text-white shadow-sm active:scale-95 disabled:opacity-40`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="زيادة">
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}

/** 1–5 rating as big tappable segments. Ratings ≤ 2 turn red, 5 turns green. */
export function RatingPicker({ value, onChange, compact = false }: { value: number; onChange: (v: number) => void; compact?: boolean }) {
  return (
    <div className="flex gap-1" dir="ltr" role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => {
        const active = n === value;
        const color = active ? (n <= 2 ? "bg-danger text-white" : n >= 4 ? "bg-forest text-white" : "bg-navy text-white") : "bg-sand-light text-ink/70";
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={active}
            title={RATING_LABELS[n]}
            onClick={() => onChange(n)}
            className={`${compact ? "h-9 w-9 text-sm" : "h-11 flex-1 min-w-[2.6rem] text-base"} rounded-xl font-bold transition active:scale-95 ${color}`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-ink/80">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

// ------------------------------------------------------------------ voice input
type SpeechRec = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> ; resultIndex: number }) => void;
  onend: () => void; onerror: () => void; start: () => void; stop: () => void;
};

/** Speech-to-text (Arabic) using the browser's Web Speech API. Appends text via onText. */
export function MicButton({ onText }: { onText: (t: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const rec = useRef<SpeechRec | null>(null);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    setSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);
  if (!supported) return null;
  const toggle = () => {
    if (on) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const C = (w.SpeechRecognition || w.webkitSpeechRecognition)!;
    const r = new C();
    r.lang = "ar-SA";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) onText(e.results[i][0].transcript);
      }
    };
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${on ? "animate-pulse bg-danger text-white" : "bg-sand-light text-navy"}`}
      aria-label={on ? "إيقاف التسجيل" : "ملاحظة صوتية"}
      title={on ? "إيقاف التسجيل" : "ملاحظة صوتية"}
    >
      {on ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
    </button>
  );
}

export function NoteInput({ value, onChange, placeholder = "ملاحظة (اختياري)" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="flex items-start gap-2">
      <textarea className="input min-h-[44px] flex-1 resize-y py-2.5" rows={1} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <MicButton onText={(t) => onChange((value ? value + " " : "") + t)} />
    </div>
  );
}

// ------------------------------------------------------------------ modal
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="ob-overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center print:hidden" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="ob-dialog max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy">{title}</h2>
          <button onClick={onClose} className="rounded-full p-2 hover:bg-sand-light" aria-label="إغلاق">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5 flex gap-2">{footer}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ signature
export function SignaturePad({ onChange, label = "التوقيع" }: { onChange: (dataUrl: string | null) => void; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#032B40";
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    ref.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = ref.current!.getContext("2d")!;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = ref.current!.getContext("2d")!;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (empty) setEmpty(false);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (!empty) onChange(ref.current!.toDataURL("image/png"));
  };
  const clear = () => {
    const c = ref.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
    onChange(null);
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-semibold text-ink/80">{label}</span>
        <button type="button" onClick={clear} className="text-sm font-semibold text-desert">
          مسح
        </button>
      </div>
      <canvas
        ref={ref}
        className="h-40 w-full touch-none rounded-2xl border-2 border-dashed border-navy/30 bg-sand-light"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
      {empty && <p className="mt-1 text-xs text-muted">وقّع بإصبعك داخل المربع</p>}
    </div>
  );
}

// ------------------------------------------------------------------ chart
/** Small line chart (SVG, no dependencies). Values on a 1–5 scale. */
export function LineChart({ points, labels, height = 160, color = "rgb(var(--navy))" }: { points: number[]; labels: string[]; height?: number; color?: string }) {
  const w = 320;
  const h = height;
  const pad = { l: 26, r: 14, t: 14, b: 26 };
  const n = points.length;
  if (!n) return null;
  const x = (i: number) => (n === 1 ? (w - pad.l - pad.r) / 2 + pad.l : pad.l + (i * (w - pad.l - pad.r)) / (n - 1));
  const y = (v: number) => pad.t + ((5 - v) * (h - pad.t - pad.b)) / 4;
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${x(n - 1)} ${h - pad.b} L${x(0)} ${h - pad.b} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ direction: "ltr" }} role="img" aria-label="منحنى التقدم">
      {[1, 2, 3, 4, 5].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="rgb(var(--sand-dark))" strokeDasharray="3 4" strokeWidth="1" />
          <text x={pad.l - 8} y={y(v) + 4} fontSize="10" textAnchor="end" fill="rgb(var(--muted))">
            {v}
          </text>
        </g>
      ))}
      <path d={area} fill={color} opacity=".08" />
      <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {points.map((v, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(v)} r="5.5" fill="white" stroke="rgb(var(--desert))" strokeWidth="3" />
          <text x={x(i)} y={y(v) - 10} fontSize="10.5" fontWeight="700" textAnchor="middle" fill="rgb(var(--ink))">
            {v.toFixed(1)}
          </text>
          <text x={x(i)} y={h - 8} fontSize="10.5" textAnchor="middle" fill="rgb(var(--muted))">
            {labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Horizontal bar for a 1–5 average. */
export function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const tone = value && value <= 2 ? "bg-danger" : value >= 4 ? "bg-forest" : "bg-navy";
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="font-semibold text-ink/80">{label}</span>
        <span className="font-bold text-ink">{value ? value.toFixed(1) : "—"}</span>
      </div>
      <div className="h-2.5 rounded-full bg-sand-light">
        <div className={`h-2.5 rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Day progress dots: done / today / pending. */
export function DayDots({ days, done, current }: { days: number; done: number[]; current?: number | null }) {
  return (
    <div className="flex items-center gap-1.5">
      {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
        const isDone = done.includes(d);
        const isNow = current === d;
        return (
          <span
            key={d}
            title={`اليوم ${d}`}
            className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${
              isDone ? "bg-forest text-white" : isNow ? "bg-desert text-white ring-2 ring-desert/30" : "bg-sand text-ink/60"
            }`}
          >
            {d}
          </span>
        );
      })}
    </div>
  );
}
