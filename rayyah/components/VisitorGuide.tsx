"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { HARVEST, MONTHS, monthsText } from "@/lib/seasons";
import { ASK, NEED_LABEL, search, understand, type Need } from "@/lib/visit";
import CropArt from "./CropArt";
import Icon from "./Icon";
import Strip from "./Strip";

const EXAMPLES: { icon: Need; label: string; text: string }[] = [
  { icon: "wheelchair", label: "كرسي متحرك", text: "تجربة ريفية تناسب الكرسي المتحرك" },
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
        <label htmlFor="visit-q">صف التجربة الريفية التي تريدها</label>
        <div className="search-box">
          <input id="visit-q" type="search" maxLength={200} enterKeyHint="search" placeholder="مثل: قطف الثمار مع الأطفال" value={text} onChange={(e) => setText(e.target.value)} />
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
          ? "تجارب ريفية ذكرتها الصحافة. ابحث لنعرض الأنسب لك."
          : understood.length
            ? `بحثنا عن: ${understood.join("، ")}. ${matches.some((m) => m.reasons.length) ? "الأقرب لطلبك أولاً." : "لا تذكر مصادرنا ما يطابقه، فالترتيب ليس تفضيلاً."}`
            : query.elsewhere
              ? "نعرض التجارب الريفية فقط، لا الفنادق أو المطاعم أو المعالم. هذه بعض التجارب."
              : "لم نفهم طلبك. هذه بعض التجارب، وجرّب كلمات مثل: قطف، أطفال، ورد، أبريل."}
      </p>
      {unsourced.length > 0 && (
        <p className="note">
          لم نجد مصدراً يؤكد هذا في أي تجربة: {unsourced.map((n) => NEED_LABEL[n]).join("، ")}. اتصل بالمزرعة قبل الزيارة.
        </p>
      )}

      <ul className="places">
        {matches.map(({ item, reasons, missing }) => {
          const ask = (missing.length ? missing : ACCESS.filter((n) => !item.facts[n])).filter((n) => ASK[n]).slice(0, 2);
          return (
            <li key={item.id} className="place-card">
              {item.photo ? (
                <figure className="shot">
                  <img src={item.photo.src} alt={item.photo.alt} loading="lazy" />
                  <figcaption>{item.photo.credit}</figcaption>
                </figure>
              ) : (
                <CropArt name={item.art} />
              )}
              <div className="place-body">
                <h3>{item.title}</h3>
                <p className="area">{item.place}</p>
                <p>{item.about}</p>
                <ul className="access" aria-label="الإتاحة">
                  {ACCESS.map((n) => (
                    <li key={n} className={item.facts[n] ? "known" : ""}>
                      <Icon name={n} size={26} />
                      <span>{NEED_LABEL[n]}</span>
                      <b>{item.facts[n] ? "مذكور" : "غير معروف"}</b>
                    </li>
                  ))}
                </ul>
                <h4>لماذا قد تناسبك</h4>
                {asked && understood.length > 0 && reasons.length === 0 ? (
                  <p>لا يذكر مصدرنا ما يطابق طلبك هنا.</p>
                ) : (
                  <ul className="ticks">{(reasons.length ? reasons : Object.values(item.facts)).map((r) => <li key={r}>{r}</li>)}</ul>
                )}
                <h4>ما لا نعرفه</h4>
                <p>{[...missing.map((n) => NEED_LABEL[n]), ...item.unknown].join("، ")}.</p>
                {ask.length > 0 && (
                  <details>
                    <summary>اسأل قبل أن تذهب</summary>
                    <ul className="plain">{ask.map((n) => <li key={n}>{ASK[n]}</li>)}</ul>
                  </details>
                )}
                <p className="sources">المصدر: {item.sources.map((s, i) => <span key={s.url}>{i > 0 && "، "}<a href={s.url} target="_blank" rel="noopener noreferrer"><bdi>{s.label}</bdi></a></span>)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">نعرض أيقونة المحصول حتى يرسل أصحاب المكان صورته. لم نتحقق من هذه التجارب بأنفسنا، ولا تربطنا بأصحابها شراكة، وقد تكون المعلومات تغيّرت منذ نشرها.</p>

      <Calendar />
    </>
  );
}

const CALENDAR = [
  { crop: "ورد طائفي", color: "#b63f68" },
  { crop: "فراولة", color: "#c2362f", harvest: { months: [4, 5, 6], basis: "مزرعة الفراولة في الهدا، Arab News (2024)", url: "https://www.arabnews.pk/node/2553206" } },
  { crop: "عنب", color: "#6b4a86" },
  { crop: "تفاح", color: "#6f7f2f" },
  { crop: "رمان", color: "#9a3b22" },
].map((c) => ({ harvest: HARVEST[c.crop], ...c }));

function Calendar() {
  // The month is read in the browser: the page itself is built ahead of time.
  const [now, setNow] = useState(0);
  useEffect(() => setNow(new Date().getMonth() + 1), []);
  return (
    <div className="calendar" id="seasons">
      <h3>تقويم المواسم</h3>
      <p>متى تُحصد محاصيل الطائف تقريباً؟{now > 0 && ` نحن الآن في ${MONTHS[now - 1]}.`}</p>
      <ul className="crop-rows">
        {CALENDAR.map(({ crop, color, harvest }) => (
          <li key={crop}>
            <p><strong>{crop}</strong> <span>{monthsText(harvest.months)}</span></p>
            <Strip months={harvest.months} color={color} now={now} />
            <p className="sources">المصدر: <a href={harvest.url} target="_blank" rel="noopener noreferrer">{harvest.basis}</a></p>
          </li>
        ))}
      </ul>
      <p className="hint">الأرقام داخل الشريط هي أرقام الشهور. كل المواعيد تقريبية، وقد تتأخر في مرتفعات الطائف عن بقية المنطقة.</p>
    </div>
  );
}
