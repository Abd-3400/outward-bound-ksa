"use client";
import { useEffect, useState } from "react";

/** The Outward Bound compass rose motif. */
export function CompassRose({ className = "", spin = false, title, accent = true }: { className?: string; spin?: boolean; title?: string; accent?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`${className} ${spin ? "animate-[spin_2.4s_linear_infinite]" : ""}`} aria-hidden={!title} role={title ? "img" : undefined}>
      {title && <title>{title}</title>}
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2" opacity=".55" />
      <circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" strokeWidth="1" opacity=".35" strokeDasharray="2 3" />
      {/* diagonal points */}
      <g opacity=".55">
        <path d="M50 50 L72 28 L56 50 Z" fill="currentColor" />
        <path d="M50 50 L28 72 L44 50 Z" fill="currentColor" />
        <path d="M50 50 L72 72 L50 56 Z" fill="currentColor" />
        <path d="M50 50 L28 28 L50 44 Z" fill="currentColor" />
      </g>
      {/* cardinal points */}
      <path d="M50 4 L57 50 L50 50 Z" fill="currentColor" />
      <path d="M50 4 L43 50 L50 50 Z" fill="currentColor" opacity=".6" />
      <path d="M50 96 L43 50 L50 50 Z" fill="currentColor" />
      <path d="M50 96 L57 50 L50 50 Z" fill="currentColor" opacity=".6" />
      <path d="M96 50 L50 43 L50 50 Z" fill="currentColor" />
      <path d="M96 50 L50 57 L50 50 Z" fill="currentColor" opacity=".6" />
      <path d="M4 50 L50 57 L50 50 Z" fill="currentColor" />
      <path d="M4 50 L50 43 L50 50 Z" fill="currentColor" opacity=".6" />
      <circle cx="50" cy="50" r="4" fill={accent ? "rgb(var(--desert))" : "currentColor"} />
    </svg>
  );
}

/**
 * Official logo. If /public/logo.png exists (full wordmark), it is used.
 * Otherwise: the official compass emblem (from outwardboundksa.com) + wordmark text.
 */
export function Logo({ className = "h-10", light = false }: { className?: string; light?: boolean }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setOk(true);
    img.src = "/logo.png";
  }, []);
  if (ok) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/logo.png" alt="Outward Bound KSA" className={`${className} w-auto object-contain`} />
    );
  }
  return (
    <div className={`flex items-center gap-2 ${className} ${light ? "text-white" : "text-navy"}`} dir="ltr">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={light ? "/brand/emblem-white.png" : "/brand/emblem.png"} alt="" className="h-full w-auto shrink-0" />
      <div className="leading-tight" style={{ fontFamily: "Poppins, sans-serif" }}>
        <div className="whitespace-nowrap text-[14px] font-semibold">Outward Bound</div>
        <div className={`text-[11px] font-semibold tracking-[0.2em] ${light ? "text-desert-light" : "text-navy-light"}`}>SAUDI ARABIA</div>
      </div>
    </div>
  );
}

/** Mountains + dunes silhouette used on login and empty states. */
export function Landscape({ className = "", night = false }: { className?: string; night?: boolean }) {
  return (
    <svg viewBox="0 0 400 140" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden>
      {night && (
        <g fill="#fff">
          {[
            [30, 20], [80, 40], [130, 14], [190, 30], [250, 12], [300, 36], [350, 18], [380, 44], [60, 60], [220, 52],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} opacity={0.5 + (i % 4) * 0.12} />
          ))}
        </g>
      )}
      <path d="M0 110 L60 55 L95 85 L150 30 L210 95 L250 65 L300 100 L345 50 L400 95 L400 140 L0 140Z" fill="rgb(var(--navy))" opacity={night ? 0.9 : 0.25} />
      <path d="M0 120 Q60 95 120 115 T240 112 T400 108 L400 140 L0 140Z" fill="rgb(var(--forest))" opacity={night ? 0.95 : 0.3} />
      <path d="M0 132 Q90 112 190 128 T400 124 L400 140 L0 140Z" fill="rgb(var(--desert))" opacity={night ? 0.8 : 0.35} />
      {/* tent + campfire */}
      <g transform="translate(300 112)" opacity={night ? 1 : 0.6}>
        <path d="M0 14 L14 -4 L28 14Z" fill="rgb(var(--sand))" />
        <path d="M14 -4 L14 14 L10 14Z" fill="rgb(var(--sand-dark))" />
        <path d="M40 14 q4 -10 6 -14 q2 6 6 14Z" fill="rgb(var(--desert-light))" />
      </g>
    </svg>
  );
}

export function Spinner({ label = "جارٍ التحميل..." }: { label?: string }) {
  return (
    <div className="ob-delayed flex flex-col items-center justify-center gap-3 py-16 text-navy" role="status">
      <CompassRose className="h-14 w-14" spin />
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="card relative overflow-hidden px-6 pb-0 pt-10 text-center">
      <CompassRose className="mx-auto h-16 w-16 text-navy/40" />
      <h3 className="mt-4 text-lg font-bold text-navy">{title}</h3>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
      <Landscape className="mt-6 h-20 w-full" />
    </div>
  );
}
