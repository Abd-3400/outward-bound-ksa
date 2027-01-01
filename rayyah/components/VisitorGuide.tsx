"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { ASK, MONTHS, NEED_LABEL, search, SEASONS_CALENDAR, understand, type Need } from "@/lib/visit";
import Icon from "./Icon";

const EXAMPLES: { icon: Need; label: string; text: string }[] = [
  { icon: "wheelchair", label: "كرسي متحرك", text: "مزرعة تناسب الكرسي المتحرك" },
  { icon: "stroller", label: "عربة طفل", text: "نزهة مع عربة طفل" },
  { icon: "seating", label: "جلسة عائلية", text: "جلسة عائلية هادئة" },
];
/** Shown on every card, so a gap in the sources is always visible. */
const ACCESS: Need[] = ["wheelchair", "stroller", "seating", "kids"];

export default function VisitorGuide() {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const results = useRef<HTMLParagraphElement>(null);

  const query = understand(asked);
  const understood = [...query.needs.map((n) => NEED_LABEL[n]), ...query.months.map((m) => MONTHS[m - 1])];
  const matches = search(query);
  const unsourced = query.needs.filter((n) => matches.every((m) => m.missing.includes(n)));

  const run = (value: string) => {
    setText(value);
    setAsked(value.trim());
    if (value.trim()) requestAnimationFrame(() => results.current?.scrollIntoView({ block: "start" }));
  };

  return (
    <>
      <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); run(text); }}>
        <label htmlFor="visit-q">صف الزيارة التي تريدها</label>
        <div className="search-box">
          <input id="visit-q" type="search" maxLength={200} enterKeyHint="search" placeholder="مثل: نقطف فراولة مع الأطفال" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="btn primary"><Icon name="search" /><span>ابحث</span></button>
        </div>
        <div className="examples" role="group" aria-label="أمثلة جاهزة">
          {EXAMPLES.map((x) => (
            <button key={x.icon} type="button" aria-pressed={asked === x.text} onClick={() => run(x.text)}><Icon name={x.icon} />{x.label}</button>
          ))}
        </div>
      </form>

      <p ref={results} className="understood" role="status">
        {!asked
          ? "ثلاثة أماكن ذكرتها الصحافة. ابحث لنرتبها حسب حاجتك."
          : understood.length
            ? `بحثنا عن: ${understood.join("، ")}. ${matches.some((m) => m.reasons.length) ? "الأقرب لطلبك أولاً." : "لا تذكر مصادرنا ما يطابقه، فالترتيب ليس تفضيلاً."}`
            : "لم نفهم طلبك، فعرضنا الأماكن كلها. جرّب كلمات مثل: جلسات، أطفال، ورد، أبريل."}
      </p>
      {unsourced.length > 0 && (
        <p className="note">
          لم نجد مصدراً يؤكد هذا في أي مكان: {unsourced.map((n) => NEED_LABEL[n]).join("، ")}. اتصل بالمزرعة قبل الزيارة.
        </p>
      )}

      <ul className="places">
        {matches.map(({ place, reasons, missing }) => {
          const ask = (missing.length ? missing : ACCESS.filter((n) => !place.facts[n])).filter((n) => ASK[n]).slice(0, 2);
          return (
            <li key={place.id} className="place-card">
              <figure className="shot">
                <img src={place.image} alt={place.imageAlt} width={1000} height={750} loading="lazy" />
                <figcaption>صورة تخيلية</figcaption>
              </figure>
              <div className="place-body">
                <h3>{place.name}</h3>
                <p className="area">{place.area}</p>
                <p>{place.about}</p>
                <ul className="access" aria-label="الإتاحة">
                  {ACCESS.map((n) => (
                    <li key={n} className={place.facts[n] ? "known" : ""}>
                      <Icon name={n} size={26} />
                      <span>{NEED_LABEL[n]}</span>
                      <b>{place.facts[n] ? "مذكور" : "غير معروف"}</b>
                    </li>
                  ))}
                </ul>
                <h4>لماذا قد تناسبك</h4>
                {asked && understood.length > 0 && reasons.length === 0 ? (
                  <p>لا يذكر مصدرنا ما يطابق طلبك هنا.</p>
                ) : (
                  <ul className="ticks">{(reasons.length ? reasons : Object.values(place.facts)).map((r) => <li key={r}>{r}</li>)}</ul>
                )}
                <h4>ما لا نعرفه</h4>
                <p>{[...missing.map((n) => NEED_LABEL[n]), ...place.unknown].join("، ")}.</p>
                {ask.length > 0 && (
                  <details>
                    <summary>اسأل قبل أن تذهب</summary>
                    <ul className="plain">{ask.map((n) => <li key={n}>{ASK[n]}</li>)}</ul>
                  </details>
                )}
                <p className="sources">المصدر: {place.sources.map((s, i) => <span key={s.url}>{i > 0 && "، "}<a href={s.url} target="_blank" rel="noopener noreferrer"><bdi>{s.label}</bdi></a></span>)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">الصور مرسومة وليست للمزارع نفسها. لم نزر هذه الأماكن ولا تربطنا بها شراكة، وقد تكون المعلومات تغيّرت منذ نشرها.</p>

      <Calendar />
    </>
  );
}

function Calendar() {
  // The month is read in the browser: the page itself is built ahead of time.
  const [now, setNow] = useState(0);
  useEffect(() => setNow(new Date().getMonth() + 1), []);
  return (
    <div className="calendar" id="seasons">
      <h3>تقويم المواسم</h3>
      <p>متى تُحصد محاصيل الطائف؟{now > 0 && ` نحن الآن في ${MONTHS[now - 1]}.`}</p>
      <ul>
        {SEASONS_CALENDAR.map((s) => (
          <li key={s.crop}>
            <p><strong>{s.crop}</strong> <span>{MONTHS[s.months[0] - 1]} إلى {MONTHS[s.months.at(-1)! - 1]}</span></p>
            <div className="strip" aria-hidden>
              {MONTHS.map((m, i) => <i key={m} className={i + 1 === now ? "now" : ""} style={s.months.includes(i + 1) ? { background: s.color, color: "#fff" } : undefined}>{i + 1}</i>)}
            </div>
            <p className="sources">{s.region && `${s.region}. `}المصدر: <a href={s.source.url} target="_blank" rel="noopener noreferrer"><bdi>{s.source.label}</bdi></a></p>
          </li>
        ))}
      </ul>
      <p className="hint">الأرقام داخل الشريط هي أرقام الشهور. مواعيد الوزارة لمنطقة مكة المكرمة كلها، وقد تختلف في مرتفعات الطائف. ويبدأ موسم الطائف بالمشمش والبخارة، وينتهي بالعنب والرمان والبرشومي <a href="https://www.okaz.com.sa/news/local/2202965" target="_blank" rel="noopener noreferrer">حسب مزارعين تحدثوا إلى عكاظ</a>.</p>
    </div>
  );
}
