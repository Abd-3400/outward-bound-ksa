"use client";
import { FlaskConical, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Place } from "@/lib/types";

export const isTrial = (p: Place) => !(p.verified.coords && p.verified.hours && p.verified.cost);
export const TrialBadge = () => <span className="badge trial"><FlaskConical size={13} aria-hidden />بيانات تجريبية</span>;

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="إغلاق"><X size={20} /></button></div>
      <div className="sheet-body">{children}</div>{footer}
    </dialog>
  );
}
