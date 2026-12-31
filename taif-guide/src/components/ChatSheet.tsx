"use client";
import { useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { RULES_HELP, applyOps, parseByRules } from "@/lib/chat";
import { postJson } from "@/lib/client";
import type { Trip } from "@/lib/types";
import { Sheet } from "./ui";

const QUICK = ["خطة أرخص", "احذف المحطة الأخيرة", "أضف مكانًا للتسوق", "الأولى مغلقة", "عندي ساعتين فقط"];
export function ChatSheet({ trip, onTrip, onClose }: { trip: Trip; onTrip: (t: Trip) => void; onClose: () => void }) {
  const [log, setLog] = useState([{ me: false, text: "ماذا نغيّر في خطتك؟ أنفّذ التعديل بعد التحقق من الوقت والميزانية." }]);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, busy]);
  async function send(message: string) {
    message = message.trim(); if (!message || busy) return;
    setText(""); setBusy(true); setLog((l) => [...l, { me: true, text: message }]);
    let reply: string;
    try {
      const r = await postJson<{ trip: Trip; changed: boolean; reply: string }>("/api/chat", { message, trip });
      if (r.changed) onTrip(r.trip); reply = r.reply;
    } catch {
      const r = applyOps(trip, parseByRules(message, trip));
      if (r.changed) onTrip(r.trip); reply = r.message || RULES_HELP;
    }
    setLog((l) => [...l, { me: false, text: reply }]); setBusy(false);
  }
  return (
    <Sheet title="مساعد الخطة" onClose={onClose} footer={
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text); }}><input className="field" aria-label="طلبك" placeholder="مثال: استبدل التلفريك" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn btn-primary" disabled={busy || !text.trim()} aria-label="إرسال"><SendHorizontal size={20} style={{ transform: "scaleX(-1)" }} /></button></form>}>
      <div className="chat" aria-live="polite">{log.map((m, i) => <p key={i} className={`bubble${m.me ? " me" : ""}`}>{m.text}</p>)}{busy && <p className="bubble muted">أراجع الخطة…</p>}
        <div className="chips">{QUICK.map((q) => <button key={q} className="chip" disabled={busy} onClick={() => send(q)}>{q}</button>)}</div><div ref={end} /></div>
    </Sheet>
  );
}
