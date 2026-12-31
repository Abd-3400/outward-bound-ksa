"use client";
import Link from "next/link";
import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, BookOpen, Car, CarTaxiFront, Clock3, DoorClosed, Footprints, Info, ListOrdered, MapPin, MessageCircle, Repeat2, SlidersHorizontal, Trash2, TriangleAlert, Wallet } from "lucide-react";
import { TRANSPORT, getPlace } from "@/lib/data";
import { countStops, formatDuration, formatHours, formatMoney, formatTime, riyal } from "@/lib/format";
import { alternatives, buildSchedule, handleClosed, optimizeOrder, planByRules, travel, withStops } from "@/lib/planner";
import { unmetMessage } from "@/lib/unmet";
import type { Trip } from "@/lib/types";
import { PlaceArt } from "./Art";
import { ChatSheet } from "./ChatSheet";
import { SampleButton } from "./SampleButton";
import { useTrip } from "./TripProvider";
import { Sheet, TrialBadge, isTrial } from "./ui";

const LEG_ICON = { car: Car, taxi: CarTaxiFront, walk: Footprints };

export function TripView() {
  const { trip, ready, setTrip } = useTrip();
  const [swap, setSwap] = useState<string | null>(null), [chat, setChat] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo: Trip } | null>(null);
  if (!ready) return <div className="wrap" style={{ minHeight: "60dvh" }} />;
  if (!trip) return (
    <div className="wrap stack" style={{ textAlign: "center" }}>
      <div className="place-art" style={{ borderRadius: 28 }}><PlaceArt art="rosefarm" /></div>
      <h1>لا توجد خطة بعد</h1><p className="muted">أخبرنا بوقتك وميزانيتك، وسنرتب لك المحطات.</p>
      <Link className="btn btn-primary" href="/plan">خطط رحلتك</Link><SampleButton />
    </div>
  );
  const s = buildSchedule(trip.stopIds, trip.prefs, trip.closedIds), { prefs } = trip;
  const change = (next: Trip, text: string) => { setToast({ text, undo: trip }); setTrip(next); };
  const move = (i: number, d: number) => { const ids = [...trip.stopIds]; [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; change(withStops(trip, ids), "غيّرنا الترتيب وأعدنا حساب الأوقات."); };
  const fixed = s.issues.length ? optimizeOrder(trip.stopIds, prefs, trip.closedIds) : null;
  const LegIcon = LEG_ICON[prefs.transport], over = s.totalCost > prefs.budget;
  const last = getPlace(trip.stopIds.at(-1) ?? ""), back = last && travel(last.coords, TRANSPORT.origin, prefs.transport);

  return (
    <div className="wrap stack">
      <div className="row between"><h1>خطتي</h1><Link className="btn btn-line btn-sm" href="/plan"><SlidersHorizontal size={17} aria-hidden />عدّل الشروط</Link></div>
      <div className="row wrap-row">
        <span className="badge">{trip.source === "ai" ? "اختيار الذكاء الاصطناعي، وتحقق منه الكود" : trip.source === "rules" ? "مخطط بالقواعد" : "معدّلة بيدك"}</span><TrialBadge />
      </div>
      {trip.aiNote && <p className="muted small">{trip.aiNote}</p>}

      <section className="card stack" aria-label="ملخص الرحلة">
        <div>
          <div className="row between"><span className="row"><Wallet size={20} color="var(--green)" aria-hidden /><b>الميزانية</b></span><span className="num"><b>{riyal(s.totalCost)}</b> من {riyal(prefs.budget)}</span></div>
          <div className={`meter${over ? " over" : ""}`} style={{ marginBlock: 8 }} role="meter" aria-label="المصروف من الميزانية" aria-valuemin={0} aria-valuemax={prefs.budget} aria-valuenow={Math.min(s.totalCost, prefs.budget)}><i style={{ width: `${Math.min(100, prefs.budget ? (s.totalCost / prefs.budget) * 100 : s.totalCost ? 100 : 0)}%` }} /></div>
          <p className="small muted num">{over ? `تجاوزت بمقدار ${riyal(s.totalCost - prefs.budget)}` : `يتبقى ${riyal(prefs.budget - s.totalCost)}`} · دخول {riyal(s.entryCost)} · تنقل {riyal(s.travelCost)} تقريبًا</p>
        </div>
        <dl className="facts num"><div><dt>من</dt><dd>{formatTime(s.startMin)}</dd></div><div><dt>إلى</dt><dd>{formatTime(s.endMin)}</dd></div><div><dt>المدة</dt><dd>{formatDuration(s.totalMin)}</dd></div></dl>
      </section>

      {!!trip.unmet?.length && <section className="notice" role="status"><div className="row"><Info size={20} aria-hidden /><p>{unmetMessage(trip.unmet)}</p></div></section>}
      {trip.shortfall && <section className="notice" role="status">
        <div className="row"><Info size={20} aria-hidden /><p>{trip.shortfall.message}</p></div>
        <div className="chips">{trip.shortfall.suggestions.map((x) => <button key={x.label} className="chip" onClick={() => change({ ...planByRules({ ...prefs, ...x.patch }, trip.closedIds), unmet: trip.unmet }, `طبّقنا: ${x.label}.`)}>{x.label}</button>)}</div>
      </section>}
      {s.issues.length > 0 && <section className="notice bad" role="alert">
        <div className="row"><TriangleAlert size={20} aria-hidden /><div>{s.issues.map((i) => <p key={i.message}>{i.message}</p>)}</div></div>
        <div className="chips">
          {fixed && <button className="chip" onClick={() => change(withStops(trip, fixed), "رتبنا المحطات لتناسب وقتك وساعات العمل.")}><ListOrdered size={16} aria-hidden style={{ display: "inline", verticalAlign: "-3px" }} /> رتّبها تلقائيًا</button>}
          {!fixed && <button className="chip" onClick={() => change({ ...planByRules(prefs, trip.closedIds), unmet: trip.unmet }, "أعدنا بناء الخطة ضمن شروطك.")}>أعد بناء الخطة ضمن شروطي</button>}
        </div>
      </section>}

      <button className="btn btn-green btn-block" onClick={() => setChat(true)}><MessageCircle size={20} aria-hidden />عدّل خطتك بالمحادثة</button>

      <ol className="timeline">
        {s.stops.map((st, i) => {
          const p = getPlace(st.placeId)!, bad = s.issues.some((x) => x.placeId === p.id);
          return (
            <Fragment key={p.id}>
              <li className="leg num"><LegIcon size={18} aria-hidden /><span>{i === 0 ? `من ${TRANSPORT.origin.name}: ` : ""}{formatDuration(st.travelMin)} · نحو {st.travelKm} كم · {riyal(st.travelCost)}{st.waitMin > 0 && ` · انتظار ${st.waitMin} د حتى يفتح`}</span></li>
              <li className={`card stop rise${bad ? " bad" : ""}`} style={{ animationDelay: `${i * 70}ms` }}>
                <div className="stop-art"><PlaceArt art={p.art} /><span className="stop-num">{i + 1}</span></div>
                <div className="stop-body">
                  <div><h2>{p.name}</h2><p className="muted">{p.description}</p></div>
                  <div className="row wrap-row num"><span className="badge ok"><Clock3 size={13} aria-hidden />{formatTime(st.start)} – {formatTime(st.end)}</span><span className="badge">{formatMoney(st.entryCost)}{st.entryCost > 0 && prefs.people > 1 ? ` لـ${prefs.people} أشخاص` : ""}</span>{isTrial(p) && <TrialBadge />}</div>
                  <p className="why"><b>لماذا؟ </b>{trip.reasons[p.id]}</p>
                  <p className="small muted">العمل: {formatHours(p.hours)}{p.note && ` · ${p.note}`}</p>
                  <div className="actions">
                    <button className="btn btn-line btn-sm" onClick={() => setSwap(p.id)}><Repeat2 size={17} aria-hidden />استبدال</button>
                    <button className="btn btn-line btn-sm" onClick={() => { const r = handleClosed(trip, p.id); change(r.trip, r.message); }}><DoorClosed size={17} aria-hidden />المكان مغلق؟</button>
                  </div>
                  <div className="row between"><div className="row">
                    <button className="icon-btn" aria-label={`قدّم ${p.name}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={19} /></button>
                    <button className="icon-btn" aria-label={`أخّر ${p.name}`} disabled={i === s.stops.length - 1} onClick={() => move(i, 1)}><ArrowDown size={19} /></button></div>
                    <Link className="btn btn-line btn-sm grow" href={`/place/${p.id}`}><BookOpen size={17} aria-hidden />القصة</Link>
                    <button className="icon-btn" aria-label={`احذف ${p.name}`} onClick={() => change(withStops(trip, trip.stopIds.filter((x) => x !== p.id)), `حذفنا ${p.name}.`)}><Trash2 size={19} /></button></div>
                </div>
              </li>
            </Fragment>
          );
        })}
      </ol>
      {back && <p className="muted small num">العودة إلى وسط الطائف نحو {formatDuration(back.min)}، وهي غير محسوبة في المدة والتكلفة أعلاه.</p>}
      {s.stops.length > 0 && <Link className="btn btn-primary btn-block" href="/map"><MapPin size={20} aria-hidden />اعرض {countStops(s.stops.length, true)} على الخريطة</Link>}
      <p className="muted small">{TRANSPORT.note} تأكد من الأسعار والساعات قبل الذهاب.</p>

      {swap && <SwapSheet trip={trip} placeId={swap} onClose={() => setSwap(null)} onPick={(ids, name) => { setSwap(null); change(withStops(trip, ids), `استبدلنا المحطة بـ${name}.`); }} />}
      {chat && <ChatSheet trip={trip} onTrip={setTrip} onClose={() => setChat(false)} />}
      {toast && !chat && <div className="toast" role="status"><span className="grow">{toast.text}</span><button onClick={() => { setTrip(toast.undo); setToast(null); }}>تراجع</button><button aria-label="إخفاء الرسالة" onClick={() => setToast(null)}>✕</button></div>}
    </div>
  );
}

function SwapSheet({ trip, placeId, onClose, onPick }: { trip: Trip; placeId: string; onClose: () => void; onPick: (ids: string[], name: string) => void }) {
  const list = alternatives(trip, placeId);
  return (
    <Sheet title={`بديل لـ${getPlace(placeId)?.name}`} onClose={onClose}>
      <div className="stack">
        <p className="muted">{list.length ? "كلها مفتوحة وقت وصولك وضمن وقتك وميزانيتك:" : "لا يوجد بديل ضمن وقتك وميزانيتك. جرّب زيادة الوقت أو الميزانية من «عدّل الشروط»."}</p>
        {list.map(({ place, schedule, stopIds }) => (
          <button className="option" key={place.id} onClick={() => onPick(stopIds, place.name)}><PlaceArt art={place.art} />
            <span><b>{place.name}</b><br /><span className="muted small">{place.description}</span><br /><span className="small num">الإجمالي {riyal(schedule.totalCost)} · تنتهي {formatTime(schedule.endMin)}</span></span></button>
        ))}
      </div>
    </Sheet>
  );
}
