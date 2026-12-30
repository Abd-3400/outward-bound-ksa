"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { num, parseNumber } from "@/lib/text";

export function Logo() {
  return (
    <span className="logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={34} height={34} />
      رَيّة
    </span>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (id: string, describedBy: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, `${id}-d`)}
      <p id={`${id}-d`} className={error ? "hint bad" : "hint"}>
        {error || hint}
      </p>
    </div>
  );
}

/** Text input that accepts Arabic or Latin digits and reports a number. */
export function NumberInput({ value, onChange, unit, ...rest }: { value: number | null; onChange: (n: number | null) => void; unit?: string; id?: string; "aria-describedby"?: string; "aria-label"?: string; "aria-invalid"?: boolean; placeholder?: string }) {
  const show = (n: number | null) => (n === null ? "" : num(n));
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  return (
    <span className="number">
      <input
        {...rest}
        inputMode="decimal"
        autoComplete="off"
        value={focused ? text : show(value)}
        onFocus={() => {
          setText(show(value));
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseNumber(e.target.value));
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </span>
  );
}

export function Failure({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <div className="failure" role="alert">
      <strong>{title}</strong>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          أعد المحاولة
        </button>
      )}
    </div>
  );
}

export function Working({ title, note }: { title: string; note: string }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="working">
      <div className="channel" aria-hidden />
      <strong role="status">{title}</strong>
      <p>
        {note} <span className="elapsed">مضى {num(s)} ث</span>
      </p>
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  return (
    <button
      type="button"
      className="btn small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("fail");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
    >
      <span role="status">{state === "done" ? "نُسخ" : state === "fail" ? "تعذّر النسخ" : "نسخ"}</span>
    </button>
  );
}
