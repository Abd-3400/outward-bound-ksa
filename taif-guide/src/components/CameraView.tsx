"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CircleHelp, ImageUp, LoaderCircle, LocateFixed, QrCode, RotateCcw, WifiOff } from "lucide-react";
import { LANDMARKS, getPlace } from "@/lib/data";
import { postJson } from "@/lib/client";
import { haversineKm } from "@/lib/planner";
import { placeIdFromQr } from "@/lib/qr";
import { PlaceArt } from "./Art";

type Phase = "idle" | "live" | "busy" | "match" | "unsure" | "offline";
const names = LANDMARKS.map((p) => p.name).join("، ");

/** يصغّر الصورة ويعيد ترميزها، فتُحذف بيانات الموقع المضمنة فيها قبل الإرسال. */
function toCanvas(src: HTMLVideoElement | HTMLImageElement, max: number) {
  const w = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth, h = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d", { willReadFrequently: true })!.drawImage(src, 0, 0, c.width, c.height); return c;
}
async function readQr(c: HTMLCanvasElement) {
  const { default: jsQR } = await import("jsqr");
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  const r = jsQR(d.data, d.width, d.height);
  return r ? { id: placeIdFromQr(r.data) } : null;
}

export function CameraView() {
  const router = useRouter(), video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>("idle"), [photo, setPhoto] = useState<string | null>(null), [guess, setGuess] = useState<string | null>(null);
  const [error, setError] = useState(""), [near, setNear] = useState<{ id: string; km: number }[] | null>(null), [locMsg, setLocMsg] = useState("");
  const open = useCallback((id: string) => router.push(`/place/${id}`), [router]);
  const stop = useCallback(() => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; }, []);
  useEffect(() => stop, [stop]);

  async function start() {
    setError(""); setPhoto(null); setGuess(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotSupportedError");
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      setPhase("live");
    } catch (e) {
      setPhase("idle");
      const n = e instanceof DOMException ? e.name : "";
      setError(n === "NotAllowedError" ? "لم تسمح باستخدام الكاميرا. اسمح بها من إعدادات المتصفح، أو ارفع صورة." : n === "NotFoundError" ? "لا توجد كاميرا في هذا الجهاز. ارفع صورة بدلًا منها." : "تعذر تشغيل الكاميرا. ارفع صورة بدلًا منها.");
    }
  }
  useEffect(() => {
    if (phase !== "live" || !video.current) return;
    const v = video.current; v.srcObject = stream.current; v.play().catch(() => {});
    let on = true;
    const t = setInterval(async () => {
      if (!v.videoWidth) return;
      const r = await readQr(toCanvas(v, 560)).catch(() => null);
      if (on && r?.id) { on = false; stop(); open(r.id); }
    }, 500);
    return () => { on = false; clearInterval(t); };
  }, [phase, open, stop]);

  async function identify(src: HTMLVideoElement | HTMLImageElement) {
    const canvas = toCanvas(src, 1024), image = canvas.toDataURL("image/jpeg", 0.82);
    setPhoto(image); setPhase("busy"); setGuess(null); stop();
    const qr = await readQr(canvas).catch(() => null);
    if (qr?.id) return open(qr.id);
    try {
      const r = await postJson<{ status: "match" | "unsure" | "offline"; placeId?: string | null }>("/api/identify", { image });
      setGuess(r.placeId && getPlace(r.placeId) ? r.placeId : null); setPhase(r.status);
    } catch { setPhase("offline"); }
  }
  function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    setError(""); const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); identify(img); };
    img.onerror = () => { URL.revokeObjectURL(url); setError("تعذرت قراءة الصورة. جرّب JPG أو PNG."); };
    img.src = url;
  }
  function locate() {
    if (!navigator.geolocation) return setLocMsg("متصفحك لا يدعم تحديد الموقع.");
    setLocMsg("نحدد موقعك…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const l = LANDMARKS.map((p) => ({ id: p.id, km: haversineKm({ lat: coords.latitude, lng: coords.longitude }, p.coords) })).sort((a, b) => a.km - b.km);
      setNear(l); setLocMsg(l[0].km > 5 ? "أنت بعيد عن المعالم الثلاثة. هذا ترتيبها حسب القرب:" : "الأقرب إليك تقريبًا:");
    }, () => setLocMsg("تعذر تحديد موقعك. اختر المعلم يدويًا."), { timeout: 10000 });
  }
  const g = guess ? getPlace(guess) : null, order = near ? near.map((n) => getPlace(n.id)!) : LANDMARKS;
  return (
    <div className="wrap stack">
      <div><h1>صوّر واسمع القصة</h1><p className="muted">نتعرف حاليًا على ثلاثة معالم: {names}.</p></div>
      <div className="viewer">
        {phase === "live" ? <><video ref={video} playsInline muted aria-label="معاينة الكاميرا" /><svg className="frame" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 16V0h16M84 0h16v16M100 104v16H84M16 120H0v-16" fill="none" stroke="#fff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg><button className="shutter" aria-label="التقط الصورة" onClick={() => video.current?.videoWidth && identify(video.current)} /></>
          : photo ? <><img src={photo} alt="الصورة الملتقطة" />{phase === "busy" && <div className="scan" role="status"><LoaderCircle className="spin" size={40} aria-hidden />نقارن الصورة بالمعالم الثلاثة…</div>}</>
          : <div className="center"><Camera size={58} strokeWidth={1.3} aria-hidden /><p>وجّه الكاميرا على المعلم أو على رمز QR.</p><button className="btn btn-primary" onClick={start}>شغّل الكاميرا</button></div>}
      </div>
      {error && <p className="notice bad" role="alert">{error}</p>}

      {phase === "match" && g && <section className="card stack rise" role="status"><h2>هل هذا {g.name}؟</h2><p className="muted">أكّد قبل أن نعرض القصة.</p><div className="choices c2"><button className="btn btn-green" onClick={() => open(g.id)}>نعم، اعرض القصة</button><button className="btn btn-line" onClick={() => { setGuess(null); setPhase("unsure"); }}>لا، ليس هو</button></div></section>}
      {phase === "unsure" && <section className="notice rise" role="status"><div className="row"><CircleHelp size={20} aria-hidden /><p><b>لست متأكدًا من هذا المعلم.</b> {g ? `قد يكون ${g.name}، لكن الصورة لا تكفي للجزم.` : "قد لا يكون من المعالم الثلاثة، أو الصورة غير واضحة."} جرّب صورة أوضح أو اختر بنفسك.</p></div>{g && <button className="btn btn-line btn-sm" onClick={() => open(g.id)}>نعم، هو {g.name}</button>}</section>}
      {phase === "offline" && <section className="notice rise" role="status"><div className="row"><WifiOff size={20} aria-hidden /><p><b>التعرف على الصور غير متاح الآن.</b> لم نحلل صورتك. استخدم موقعك أو رمز QR أو اختر المعلم من القائمة.</p></div></section>}

      <div className="choices c2">
        <label className="btn btn-green file"><ImageUp size={20} aria-hidden />ارفع صورة<input type="file" accept="image/*" onChange={upload} disabled={phase === "busy"} /></label>
        <button className="btn btn-line" onClick={start} disabled={phase === "busy" || phase === "live"}><RotateCcw size={18} aria-hidden />{photo ? "صورة جديدة" : "الكاميرا"}</button>
      </div>
      <p className="muted small">بعيد عن الموقع؟ ارفع صورة من جهازك. تُرسل الصورة إلى OpenAI للمطابقة فقط، ولا يحفظها التطبيق.</p>

      <section className="stack"><div className="row between"><h2>أو اختر المعلم</h2><button className="btn btn-line btn-sm" onClick={locate}><LocateFixed size={17} aria-hidden />الأقرب إليّ</button></div>
        {locMsg && <p role="status">{locMsg}</p>}
        <div className="pick">{order.map((p) => <Link className="option" key={p.id} href={`/place/${p.id}`} style={{ textDecoration: "none" }}><PlaceArt art={p.art} /><span><b>{p.name}</b><br /><span className="muted small num">{near ? `نحو ${near.find((n) => n.id === p.id)!.km.toFixed(1)} كم` : p.area}</span></span></Link>)}</div>
        <Link className="btn btn-line" href="/qr"><QrCode size={19} aria-hidden />رموز QR للمعالم الثلاثة</Link>
      </section>
    </div>
  );
}
