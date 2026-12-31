"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Baby, Camera, Car, CarTaxiFront, Clock3, Flower2, Footprints, Heart, Hourglass, Landmark, MapPin, Minus, Mountain, PencilLine, Plus, ShoppingBag, Sparkles, Tent, User, Users, UsersRound, Wallet, Building2 } from "lucide-react";
import { COMPANIONS, DEFAULT_PREFS, DURATIONS, INTERESTS, LIMITS, TRANSPORT } from "@/lib/data";
import { postJson } from "@/lib/client";
import { countStops } from "@/lib/format";
import { planByRules } from "@/lib/planner";
import type { Companion, Interest, Prefs, Transport, Trip } from "@/lib/types";
import { Rose } from "./Art";
import { useTrip } from "./TripProvider";

const I_ICON = { roses: Flower2, nature: Mountain, heritage: Landmark, museum: Building2, family: Baby, adventure: Tent, shopping: ShoppingBag, photo: Camera };
const C_ICON = { solo: User, couple: Heart, family: UsersRound, friends: Users };
const T_ICON = { car: Car, taxi: CarTaxiFront, walk: Footprints };

export function PlannerForm() {
  const { trip, ready, setTrip } = useTrip(), router = useRouter();
  const [p, setP] = useState<Prefs>(DEFAULT_PREFS), [busy, setBusy] = useState(false);
  useEffect(() => { if (ready && trip) setP(trip.prefs); /* مرة واحدة عند التحميل */ }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Prefs>) => setP((x) => ({ ...x, ...patch }));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    let next: Trip;
    try { next = (await postJson<{ trip: Trip }>("/api/plan", { prefs: p, closedIds: [] })).trip; }
    catch { next = planByRules(p); }
    setTrip(next); router.push("/trip");
  }
  if (busy) return (
    <div className="wrap stack" role="status" style={{ minHeight: "60dvh", placeContent: "center", justifyItems: "center", textAlign: "center" }}>
      <svg className="spin" style={{ animationDuration: "5s" }} width="130" height="130" viewBox="-28 -28 56 56" aria-hidden="true"><Rose /></svg>
      <h2>نبني برنامجك…</h2><p className="muted">نختار المحطات، ثم نتحقق من الوقت والميزانية وساعات العمل.</p>
    </div>
  );
  return (
    <form className="wrap stack-lg" onSubmit={submit}>
      <h1>خطط رحلتك</h1>
      <div className="card">
        <label className="label" htmlFor="budget"><Wallet size={20} aria-hidden />الميزانية الإجمالية</label>
        <div className="row between"><span className="money num">{p.budget} ريال</span><input aria-label="الميزانية بالريال" className="field num" style={{ width: 120 }} type="number" inputMode="numeric" min={0} max={LIMITS.budgetMax} placeholder="0" value={p.budget || ""} onChange={(e) => set({ budget: Math.min(LIMITS.budgetMax, Math.max(0, Math.round(Number(e.target.value)) || 0)) })} /></div>
        <input id="budget" type="range" min={0} max={1500} step={10} value={Math.min(1500, p.budget)} onChange={(e) => set({ budget: Number(e.target.value) })} />
        <p className="muted small">لكل المجموعة: رسوم الدخول والتنقل فقط، دون الطعام والمشتريات.</p>
      </div>
      <fieldset><legend><Hourglass size={20} aria-hidden />كم وقتك؟</legend><div className="choices c3">
        {DURATIONS.map((d) => <label className="choice" key={d.min}><input type="radio" name="dur" checked={p.durationMin === d.min} onChange={() => set({ durationMin: d.min })} /><span>{d.label}</span></label>)}
      </div></fieldset>
      <div className="choices c2">
        <fieldset><legend><MapPin size={20} aria-hidden />المحطات</legend><div className="stepper">
          <button type="button" className="icon-btn" aria-label="أقل" disabled={p.stops <= LIMITS.stopsMin} onClick={() => set({ stops: p.stops - 1 })}><Minus size={18} /></button>
          <output aria-label={countStops(p.stops)}>{p.stops}</output>
          <button type="button" className="icon-btn" aria-label="أكثر" disabled={p.stops >= LIMITS.stopsMax} onClick={() => set({ stops: p.stops + 1 })}><Plus size={18} /></button>
        </div></fieldset>
        <div><label className="label" htmlFor="start"><Clock3 size={20} aria-hidden />البداية</label><input id="start" className="field" type="time" required value={p.start} onChange={(e) => set({ start: e.target.value })} /></div>
      </div>
      <fieldset><legend><Users size={20} aria-hidden />مع من؟</legend><div className="choices c4">
        {(Object.keys(COMPANIONS) as Companion[]).map((c) => { const Icon = C_ICON[c]; return <label className="choice" key={c}><input type="radio" name="with" checked={p.companion === c} onChange={() => set({ companion: c, people: COMPANIONS[c].people })} /><span><Icon size={22} aria-hidden />{COMPANIONS[c].label}</span></label>; })}
      </div>
        {(p.companion === "family" || p.companion === "friends") && <div className="stepper" style={{ marginTop: 12 }}><span className="grow">عدد الأشخاص (لحساب الدخول)</span>
          <button type="button" className="icon-btn" aria-label="أقل" disabled={p.people <= 2} onClick={() => set({ people: p.people - 1 })}><Minus size={18} /></button><output>{p.people}</output>
          <button type="button" className="icon-btn" aria-label="أكثر" disabled={p.people >= LIMITS.peopleMax} onClick={() => set({ people: p.people + 1 })}><Plus size={18} /></button></div>}
      </fieldset>
      <fieldset><legend><Car size={20} aria-hidden />وسيلة التنقل</legend><div className="choices c3">
        {(Object.keys(TRANSPORT.modes) as Transport[]).map((t) => { const Icon = T_ICON[t]; return <label className="choice" key={t}><input type="radio" name="mode" checked={p.transport === t} onChange={() => set({ transport: t })} /><span><Icon size={22} aria-hidden />{TRANSPORT.modes[t].label}</span></label>; })}
      </div></fieldset>
      <fieldset><legend><Heart size={20} aria-hidden />ماذا تحب؟</legend><div className="choices c4">
        {(Object.keys(INTERESTS) as Interest[]).map((i) => { const Icon = I_ICON[i], on = p.interests.includes(i); return <label className="choice green" key={i}><input type="checkbox" checked={on} onChange={() => set({ interests: on ? p.interests.filter((x) => x !== i) : [...p.interests, i] })} /><span style={{ fontSize: ".9rem" }}><Icon size={24} aria-hidden />{INTERESTS[i]}</span></label>; })}
      </div></fieldset>
      <div><label className="label" htmlFor="note"><PencilLine size={20} aria-hidden />اكتب رغبتك (اختياري)</label>
        <textarea id="note" className="field" maxLength={LIMITS.noteMax} placeholder="مثال: نبي مكان هادئ نشوف منه الغروب، ومعنا طفلان" value={p.note} onChange={(e) => set({ note: e.target.value })} /></div>
      <button className="btn btn-primary btn-block" style={{ minHeight: 60, fontSize: "1.12rem" }}><Sparkles size={21} aria-hidden />ابنِ برنامجي</button>
    </form>
  );
}
