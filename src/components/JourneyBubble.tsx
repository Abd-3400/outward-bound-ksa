"use client";
import { Bot, Phone } from "lucide-react";
import { CHANNEL_LABELS, MESSAGE_KIND_LABELS, fmtRiyadh } from "@/lib/journey/shared";
import type { JourneyMessage } from "@/lib/types";

/** One line of the participant conversation (WhatsApp bubble, call, or internal note). */
export function Bubble({ m, onButton }: { m: JourneyMessage; onButton?: (id: string) => void }) {
  const internal = m.direction === "internal" || m.channel === "note" || m.channel === "system";
  if (internal)
    return (
      <div className="mx-auto max-w-[90%] rounded-xl bg-white/70 px-3 py-1.5 text-center text-xs text-muted">
        {m.channel === "note" ? "📝 " : "⚙️ "}{m.body} · {fmtRiyadh(m.created_at)}
      </div>
    );
  const out = m.direction === "out";
  return (
    <div className={`flex ${out ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[82%] rounded-2xl px-3 py-2 text-sm shadow-sm ${out ? "rounded-ss-sm bg-white" : "rounded-se-sm bg-[#D9FDD3]"}`}>
        <div className="mb-0.5 flex flex-wrap items-center gap-1 text-[10px] text-muted">
          {m.channel === "call" ? <Phone className="h-3 w-3" /> : m.kind === "assistant_reply" ? <Bot className="h-3 w-3" /> : null}
          {CHANNEL_LABELS[m.channel]} · {MESSAGE_KIND_LABELS[m.kind] ?? m.kind}
          {m.payload && (m.payload as { to?: string }).to === "guardian" && " · لولي الأمر"}
          {m.ai?.escalated && <span className="text-danger"> · حُوّل لموظف</span>}
        </div>
        <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
        {m.buttons?.length ? (
          <div className="mt-2 grid gap-1">{m.buttons.map((b) =>
            onButton ? (
              <button key={b.id} onClick={() => onButton(b.id)} className="rounded-lg border border-sand py-1.5 text-center text-xs font-semibold text-navy-light hover:bg-sand-light">{b.title}</button>
            ) : (
              <span key={b.id} className="rounded-lg border border-sand py-1 text-center text-xs text-navy-light">{b.title}</span>
            ))}</div>
        ) : null}
        <div className="mt-1 text-end text-[10px] text-muted">{fmtRiyadh(m.created_at)} · {m.status === "simulated" ? "محاكاة" : m.status === "failed" ? `فشل: ${m.error ?? ""}` : m.status}</div>
      </div>
    </div>
  );
}
