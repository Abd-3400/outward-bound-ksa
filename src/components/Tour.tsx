"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, PlayCircle, Volume2, VolumeX, X } from "lucide-react";
import { tourFor, sayHash, type Tour } from "@/lib/tour/tours";
import audio from "@/lib/tour/audio.json";

const STATE = "obksa.tour";          // sessionStorage: the running tour survives page changes
const MUTE = "obksa.tour.mute";
const SEEN = "obksa.tour.seen.";      // localStorage + user id: the first-login offer is shown once
const recorded = audio as Record<string, string>;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

/** Start the tour for the current user from anywhere (menu button). */
export function startTour() { window.dispatchEvent(new Event("obksa-tour")); }

type Rect = { top: number; left: number; width: number; height: number };

function findTarget(keys?: string[]): HTMLElement | null {
  for (const k of keys ?? []) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${k}"]`))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
    }
  }
  return null;
}

export function TourRunner({ userId, role, hasOps }: { userId: string; role: string; hasOps: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const tour: Tour = tourFor(role, hasOps);
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [muted, setMuted] = useState(false);
  const [offer, setOffer] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  const el = useRef<HTMLElement | null>(null);

  // restore a running tour after navigation / reload; first-login offer
  useEffect(() => {
    try {
      setMuted(localStorage.getItem(MUTE) === "1");
      const s = JSON.parse(sessionStorage.getItem(STATE) || "null");
      if (s && s.id === tour.id && typeof s.i === "number") setI(s.i);
      else if (!localStorage.getItem(SEEN + userId)) setOffer(true);
    } catch { /* ignore */ }
  }, [tour.id, userId]);

  const stopVoice = useCallback(() => {
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    if (player.current) { player.current.pause(); player.current.removeAttribute("src"); }
  }, []);

  const close = useCallback(() => {
    stopVoice(); setI(null); setRect(null);
    try { sessionStorage.removeItem(STATE); localStorage.setItem(SEEN + userId, "1"); } catch { /* ignore */ }
  }, [stopVoice, userId]);

  const go = useCallback((n: number) => {
    if (n < 0) return;
    if (n >= tour.steps.length) return close();
    setI(n); setRect(null);
    try { sessionStorage.setItem(STATE, JSON.stringify({ id: tour.id, i: n })); } catch { /* ignore */ }
  }, [tour, close]);

  useEffect(() => {
    const start = () => {
      setOffer(false);
      // unlock audio on this tap so later steps can play on phones
      if (!player.current) player.current = new Audio();
      player.current.src = SILENT;
      player.current.play().catch(() => {});
      go(0);
    };
    window.addEventListener("obksa-tour", start);
    return () => window.removeEventListener("obksa-tour", start);
  }, [go]);

  const step = i == null ? null : tour.steps[i];

  // open the step's page, then find and follow its target
  useEffect(() => {
    if (!step) return;
    if (step.path && path !== step.path) { router.push(step.path); return; }
    let alive = true, tries = 0;
    el.current = null;
    const seek = () => {
      if (!alive) return;
      const t = findTarget(step.target);
      if (t) { el.current = t; t.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(measure, 350); }
      else if (step.target?.length && tries++ < 25) setTimeout(seek, 200);
      else setRect(null);
    };
    const measure = () => {
      if (!alive || !el.current) return;
      const r = el.current.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    seek();
    const onMove = () => measure();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => { alive = false; window.removeEventListener("resize", onMove); window.removeEventListener("scroll", onMove, true); };
  }, [step, path, router]);

  // read the step aloud: recorded narration when it matches the text, else the device's Arabic voice
  useEffect(() => {
    if (!step || i == null) return;
    stopVoice();
    if (muted) return;
    const key = `${tour.id}-${i}`;
    if (recorded[key] === sayHash(step.say)) {
      if (!player.current) player.current = new Audio();
      player.current.src = `/tour/${key}.mp3`;
      player.current.play().catch(() => {});
      return;
    }
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const u = new SpeechSynthesisUtterance(step.say);
      u.lang = "ar-SA";
      const v = synth.getVoices().find((x) => x.lang?.toLowerCase().startsWith("ar"));
      if (v) u.voice = v;
      u.rate = 0.95;
      synth.speak(u);
    } catch { /* no voice on this device */ }
  }, [step, i, muted, tour.id, stopVoice]);

  useEffect(() => () => stopVoice(), [stopVoice]);

  if (offer && i == null) {
    return (
      <div className="fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-2xl bg-white p-4 shadow-xl ring-1 ring-sand md:bottom-6 md:start-auto md:end-6 print:hidden" role="dialog" aria-label="جولة تعريفية">
        <div className="flex items-start gap-3">
          <PlayCircle className="mt-0.5 h-8 w-8 shrink-0 text-desert" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-navy">جولة تعريفية بالصوت</div>
            <p className="mt-0.5 text-sm text-muted">تعرّف على المنصة خطوة خطوة في دقائق.</p>
            <div className="mt-3 flex gap-2">
              <button className="btn-primary btn-sm" onClick={startTour}>ابدأ الجولة</button>
              <button className="btn-ghost btn-sm" onClick={() => { setOffer(false); try { localStorage.setItem(SEEN + userId, "1"); } catch { /* ignore */ } }}>لاحقًا</button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!step || i == null) return null;

  const pad = 6;
  const hole = rect && { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  let cardStyle: React.CSSProperties | undefined;
  if (hole && !mobile) {
    const W = 380, vh = window.innerHeight, vw = window.innerWidth;
    if (hole.height > vh * 0.45) {
      // tall target (side menu): card beside it, vertically centred
      const side = hole.left > vw / 2 ? hole.left - W - 16 : hole.left + hole.width + 16;
      cardStyle = { top: Math.max(12, vh / 2 - 120), left: Math.min(Math.max(12, side), vw - W - 12), width: W };
    } else {
      const below = hole.top + hole.height + 12;
      const top = below + 230 < vh ? below : Math.max(12, hole.top - 242);
      const left = Math.min(Math.max(12, hole.left + hole.width / 2 - W / 2), vw - W - 12);
      cardStyle = { top, left, width: W };
    }
  }
  const last = i === tour.steps.length - 1;

  return (
    <div className="fixed inset-0 z-[70] print:hidden" data-tour-overlay>
      {/* dim everything except the highlighted element; clicks outside are blocked */}
      {hole ? (
        <div className="pointer-events-none absolute rounded-xl ring-2 ring-desert transition-all duration-300"
          style={{ ...hole, boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.55)" }} />
      ) : <div className="absolute inset-0 bg-ink/55" />}
      <div
        className={`absolute rounded-2xl bg-white p-4 shadow-2xl ${hole && !mobile ? "" : "inset-x-3 bottom-24 mx-auto max-w-md md:bottom-auto md:top-1/2 md:-translate-y-1/2"}`}
        style={cardStyle} role="dialog" aria-live="polite" aria-label={step.title}>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-sand-light px-2 py-0.5 text-[11px] font-bold text-muted">{i + 1} / {tour.steps.length}</span>
          <h2 className="min-w-0 flex-1 truncate font-bold text-navy">{step.title}</h2>
          <button className="rounded-lg p-1.5 hover:bg-sand-light" onClick={() => { const m = !muted; setMuted(m); try { localStorage.setItem(MUTE, m ? "1" : "0"); } catch { /* ignore */ } }}
            aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"} title={muted ? "تشغيل الصوت" : "كتم الصوت"}>
            {muted ? <VolumeX className="h-5 w-5 text-muted" /> : <Volume2 className="h-5 w-5 text-navy" />}
          </button>
          <button className="rounded-lg p-1.5 hover:bg-sand-light" onClick={close} aria-label="إنهاء الجولة"><X className="h-5 w-5" /></button>
        </div>
        <p className="mt-2 text-sm leading-7 text-ink">{step.say}</p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-sand-light"><div className="h-full bg-desert transition-all" style={{ width: `${((i + 1) / tour.steps.length) * 100}%` }} /></div>
        <div className="mt-3 flex items-center gap-2">
          <button className="btn-ghost btn-sm" onClick={() => go(i - 1)} disabled={i === 0}><ChevronRight className="h-4 w-4" /> السابق</button>
          <button className="btn-primary btn-sm ms-auto" onClick={() => go(i + 1)} data-tour-next>{last ? "إنهاء" : "التالي"} {!last && <ChevronLeft className="h-4 w-4" />}</button>
        </div>
      </div>
    </div>
  );
}
