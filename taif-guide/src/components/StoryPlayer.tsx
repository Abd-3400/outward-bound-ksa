"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { StoryFact } from "@/lib/types";

/** يشغّل التسجيل الجاهز، وإن تعذر يقرأ النص بصوت المتصفح العربي إن وُجد. */
export function StoryPlayer({ facts, text, src }: { facts: StoryFact[]; text: string; src: string | null }) {
  const audio = useRef<HTMLAudioElement>(null), [playing, setPlaying] = useState(false), [msg, setMsg] = useState(""), [pct, setPct] = useState(0);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  function speak() {
    const syn = window.speechSynthesis;
    if (!syn) return setMsg("متصفحك لا يدعم القراءة الصوتية. النص كامل أدناه.");
    if (syn.speaking) { syn.cancel(); return setPlaying(false); }
    const voices = syn.getVoices(), voice = voices.find((v) => v.lang.startsWith("ar"));
    if (voices.length && !voice) return setMsg("لا يوجد صوت عربي في جهازك. النص كامل أدناه.");
    const u = new SpeechSynthesisUtterance(text); u.lang = "ar-SA"; if (voice) u.voice = voice;
    u.onend = () => setPlaying(false); u.onerror = () => { setPlaying(false); setMsg("تعذرت القراءة الصوتية. النص كامل أدناه."); };
    syn.speak(u); setPlaying(true);
  }
  async function toggle() {
    setMsg(""); const a = audio.current;
    if (!a) return speak();
    if (!a.paused) return a.pause();
    try { await a.play(); } catch { speak(); }
  }
  return <>
    <div className="card row"><button className="btn btn-primary" onClick={toggle}>{playing ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}{playing ? "إيقاف" : "استمع للقصة"}</button>
      <div className="grow"><div className="meter" aria-hidden="true"><i style={{ width: `${pct}%`, background: "var(--gold)" }} /></div><p className="small muted">{src ? "صوت مولّد بالذكاء الاصطناعي" : "بصوت المتصفح"}</p></div>
      {src && <audio ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPct(0); }} onTimeUpdate={(e) => setPct((e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100)} />}</div>
    {msg && <p className="notice" role="status">{msg}</p>}
    <div className="story">{facts.map((f) => <p key={f.id}>{f.text}</p>)}</div>
  </>;
}
