"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadProject, type Project } from "@/lib/project";
import { sar } from "@/lib/text";
import { Field, Logo } from "./ui";

export default function Booking() {
  const [p, setP] = useState<Project | null | undefined>(undefined);
  const [guests, setGuests] = useState(2);
  const [today, setToday] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    loadProject().then(setP);
    const d = new Date();
    setToday(new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10));
  }, []);

  if (p === undefined) return <main className="loading" aria-busy="true"><Logo /></main>;
  if (!p?.content)
    return (
      <main className="loading">
        <Logo />
        <p>لا توجد صفحة حجز على هذا الجهاز بعد. ولّد النصوص أولاً من خطوة التسويق.</p>
        <Link className="btn primary" href="/project">العودة إلى المشروع</Link>
      </main>
    );

  const { booking } = p.content.data;
  return (
    <>
      <p className="demo">
        <span>صفحة تجريبية. لا تستقبل حجوزات فعلية.</span> <Link href="/project">العودة إلى المشروع</Link>
      </p>
      <main className="booking">
        {p.image && (
          <figure>
            <img src={p.image.dataUrl} alt="تصور تخيلي للمزرعة بعد التطوير" />
            <figcaption>صورة تخيلية لتصور لم يُنفّذ بعد</figcaption>
          </figure>
        )}
        <header className="step-head">
          {p.farm.name && <p className="place">{p.farm.name}، الطائف</p>}
          <h1>{booking.headline}</h1>
          <p>{booking.subtitle}</p>
        </header>
        <div className="two">
          <div>
            <h2>في زيارتك</h2>
            <ul className="plain">{booking.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
            <h2>قبل أن تأتي</h2>
            <ul className="plain">{booking.visitNotes.map((h, i) => <li key={i}>{h}</li>)}</ul>
          </div>
          {sent ? (
            <div className="card" role="status">
              <h2>هكذا سيرى الزائر التأكيد</h2>
              <p>هذه تجربة فقط. لم يُرسل أي حجز، ولم تُحفظ البيانات التي أدخلتها.</p>
              <button type="button" className="btn" onClick={() => setSent(false)}>جرّب مرة أخرى</button>
            </div>
          ) : (
            <form className="card form" onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
              <h2>احجز زيارتك</h2>
              <Field label="الاسم">{(id) => <input id={id} required maxLength={80} autoComplete="off" />}</Field>
              <Field label="تاريخ الزيارة">{(id) => <input id={id} type="date" required min={today} />}</Field>
              <Field label="عدد الزوار">
                {(id) => (
                  <select id={id} value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
                    {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                  </select>
                )}
              </Field>
              <p className="price"><span>الإجمالي التجريبي</span><strong>{sar(guests * p.assumptions.ticket)}</strong></p>
              <button className="btn primary">جرّب الحجز</button>
            </form>
          )}
        </div>
      </main>
    </>
  );
}
