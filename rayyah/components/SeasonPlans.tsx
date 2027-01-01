"use client";
import { useState } from "react";
import type { SeasonPlan } from "@/lib/schema";
import { SEASON_LABEL } from "@/lib/schema";
import { cropsIn, HARVEST, harvestMonths, monthsText, type YearSeason } from "@/lib/seasons";
import { num } from "@/lib/text";
import Strip from "./Strip";

const COLORS = ["#b63f68", "#6b4a86", "#4c5a2c", "#9a3b22", "#2f6f72"];

/** Approximate harvest months, one row per crop of this farm. */
export function CropCalendar({ crops, own, onChange }: { crops: string[]; own: Record<string, number[]>; onChange: (own: Record<string, number[]>) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <ul className="crop-rows">
      {crops.map((c, i) => {
        const months = harvestMonths(c, own);
        const source = own[c] ? null : HARVEST[c];
        const open = editing === c;
        return (
          <li key={c}>
            <p><strong>{c}</strong> <span>{monthsText(months) || "موعده غير معروف"}</span></p>
            <Strip months={months} color={COLORS[i % COLORS.length]} label={`أشهر حصاد ${c}`} onToggle={open ? (m) => onChange({ ...own, [c]: months.includes(m) ? months.filter((x) => x !== m) : [...months, m].sort((a, b) => a - b) }) : undefined} />
            <p className="sources">{own[c] ? "موعد أدخلته أنت." : source ? <>تقريبي. المصدر: <a href={source.url} target="_blank" rel="noopener noreferrer">{source.basis}</a></> : "لم نجد مصدراً لموعده. أدخله من خبرتك."}</p>
            <button type="button" className="btn small" aria-expanded={open} onClick={() => setEditing(open ? null : c)}>{open ? "انتهيت" : "عدّل الأشهر"}</button>
            {open && <p className="hint">اضغط على رقم الشهر لإضافته أو إزالته.</p>}
          </li>
        );
      })}
    </ul>
  );
}

/** One plan at a time, behind a tab per season. */
export function SeasonTabs({ plans, crops, own, onWrite }: { plans: SeasonPlan[]; crops: string[]; own: Record<string, number[]>; onWrite?: (season: YearSeason) => void }) {
  const [at, setAt] = useState<YearSeason>("spring");
  const plan = plans.find((p) => p.season === at)!;
  const harvest = cropsIn(at, crops, own);
  return (
    <div className="season-tabs">
      <div className="segmented wide" role="group" aria-label="الموسم">
        {plans.map((p) => <button key={p.season} type="button" aria-pressed={p.season === at} onClick={() => setAt(p.season)}>{SEASON_LABEL[p.season]}</button>)}
      </div>
      <div aria-live="polite">
        <p className="in-season">{harvest.length ? `يُحصد فيه تقريباً: ${harvest.join("، ")}` : "لا نعرف محصولاً يُحصد فيه"}</p>
        <dl className="season-plan">
          <dt>العميل المستهدف</dt><dd>{plan.customer}</dd>
          <dt>كيف تجذبه</dt><dd>{plan.attract}</dd>
          <dt>التجربة الريفية</dt><dd>{plan.experience}</dd>
        </dl>
        {onWrite && <button type="button" className="btn small" onClick={() => onWrite(at)}>اكتب نصوص {SEASON_LABEL[at]}</button>}
      </div>
    </div>
  );
}

const SAMPLE_CROPS = ["ورد طائفي", "رمان"];
const SAMPLE: SeasonPlan[] = [
  { season: "spring", customer: "عائلات تبحث عن نزهة صباحية يشاهد فيها الأطفال الورد وهو يُقطف.", attract: "انشر مقاطع قصيرة من الحقل قبل موسم الورد، واستقبل الحجز برسالة مباشرة لعدد محدود كل صباح.", experience: "يرافق الزائر القاطفين من الممر في الصباح الباكر، ثم يجلس ليشم الورد ويتذوق ماءه." },
  { season: "summer", customer: "زوار قادمون من مدن حارة يريدون يوماً ريفياً في المرتفعات.", attract: "اعرض صور نضج الرمان أسبوعاً بعد أسبوع، واذكر بوضوح متى يبدأ القطف.", experience: "يقطف الزائر الرمان من الصفوف المسموحة مع المزارع، ويفرطه في جلسة مظللة." },
  { season: "autumn", customer: "مجموعات أصدقاء يحبون الأعمال اليدوية والجلسات الهادئة.", attract: "ادعُ زوار الصيف برسالة شكر فيها تفاصيل الورشة التالية.", experience: "ورشة صغيرة لإعداد أكياس ورد مجفف من مخزون المزرعة، يأخذ كل زائر ما صنعه." },
  { season: "winter", customer: "مهتمون بالزراعة ومدارس تبحث عن درس خارج الفصل.", attract: "اعرض على المدارس القريبة زيارة قصيرة، وانشر خطوات تقليم الورد مصورة.", experience: "يتعلم الزائر التقليم من المزارع على شجيرات محددة، ثم يشرب شيئاً دافئاً حول الجلسة." },
];

export function SampleSeasons() {
  return (
    <div className="card sample-seasons">
      <p className="hint">مثال كتبناه لمزرعة غير حقيقية فيها ورد ورمان. في مشروعك تُبنى الخطة على محاصيلك.</p>
      <ul className="crop-rows">
        {SAMPLE_CROPS.map((c, i) => (
          <li key={c}>
            <p><strong>{c}</strong> <span>{monthsText(HARVEST[c].months)}</span></p>
            <Strip months={HARVEST[c].months} color={[COLORS[0], COLORS[3]][i]} />
            <p className="sources">تقريبي. المصدر: <a href={HARVEST[c].url} target="_blank" rel="noopener noreferrer">{HARVEST[c].basis}</a></p>
          </li>
        ))}
      </ul>
      <SeasonTabs plans={SAMPLE} crops={SAMPLE_CROPS} own={{}} />
      <p className="hint">لدينا مواعيد تقريبية لـ{num(Object.keys(HARVEST).length)} محاصيل من الطائف، وتدخل أنت موعد أي محصول آخر.</p>
    </div>
  );
}
