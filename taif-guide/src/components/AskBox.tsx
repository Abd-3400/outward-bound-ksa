"use client";
import { useState } from "react";
import { SendHorizontal } from "lucide-react";
import { postJson } from "@/lib/client";
import { matchFacts } from "@/lib/story";
import type { Story, StoryFact } from "@/lib/types";

export function AskBox({ placeId, story }: { placeId: string; story: Story }) {
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [ans, setAns] = useState<{ q: string; facts: StoryFact[] } | null>(null);
  async function ask(question: string) {
    question = question.trim(); if (!question || busy) return; setBusy(true); setQ("");
    let facts: StoryFact[];
    try { const r = await postJson<{ facts: string[] }>("/api/ask", { placeId, question }); facts = story.facts.filter((f) => r.facts.includes(f.id)); }
    catch { facts = matchFacts(story, question); }
    setAns({ q: question, facts }); setBusy(false);
  }
  return (
    <section className="stack"><div><h2>اسأل عن المكان</h2><p className="muted">الجواب من النص الموثق أعلاه فقط.</p></div>
      <div className="chips">{["متى بدأ تاريخه؟", "ما سبب التسمية؟", "كم سعر التذكرة؟"].map((x) => <button className="chip" key={x} disabled={busy} onClick={() => ask(x)}>{x}</button>)}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(q); }}><input className="field" aria-label="سؤالك" placeholder="اكتب سؤالك" maxLength={300} value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn btn-primary" disabled={busy || !q.trim()} aria-label="اسأل"><SendHorizontal size={20} style={{ transform: "scaleX(-1)" }} /></button></form>
      <div aria-live="polite">{busy ? <p className="muted">نبحث في النص…</p> : ans && <div className="stack" style={{ gap: 8 }}><p className="muted">{ans.q}</p>{ans.facts.length ? <blockquote className="quote" style={{ margin: 0 }}>{ans.facts.map((f) => <p key={f.id}>{f.text}</p>)}<p className="small muted">من النص الموثق: {[...new Set(ans.facts.map((f) => story.sources.find((s) => s.id === f.sourceId)?.publisher))].filter(Boolean).join("، ")}</p></blockquote> : <p className="notice"><b>غير موثق لدينا</b></p>}</div>}</div>
    </section>
  );
}
