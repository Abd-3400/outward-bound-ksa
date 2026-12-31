import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Clock3, ExternalLink, Hourglass, Navigation, Ticket } from "lucide-react";
import audio from "@/data/audio.json";
import pronunciation from "@/data/pronunciation.json";
import { PlaceArt } from "@/components/Art";
import { StoryPlayer } from "@/components/StoryPlayer";
import { AskBox } from "@/components/AskBox";
import { TrialBadge } from "@/components/ui";
import { directionsUrl } from "@/lib/client";
import { PLACES, getPlace } from "@/lib/data";
import { formatDuration, formatHours, formatMoney } from "@/lib/format";
import { spokenText } from "@/lib/story";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => PLACES.map((p) => ({ id: p.id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: getPlace((await params).id)?.name }; }

export default async function Page({ params }: Props) {
  const p = getPlace((await params).id); if (!p) notFound();
  const text = p.story ? spokenText(p.story) : "";
  // يُستخدم التسجيل فقط إذا طابق النص الحالي؛ وإلا يقرأ المتصفح النص المحدّث.
  const src = p.story && (audio as Record<string, string>)[p.id] === text ? `/audio/${p.id}.mp3` : null;
  // نسخة النطق للصوت فقط، ولا تُستخدم إلا ما دامت مطابقة للنص المعروض.
  const speech = (src && (pronunciation as Record<string, string>)[p.id]) || text;
  return (
    <article>
      <div className="place-art"><PlaceArt art={p.art} /></div>
      <div className="wrap stack-lg">
        <header className="stack" style={{ gap: 8 }}><h1>{p.name}</h1><p className="muted">{p.description}</p><div className="row wrap-row"><span className="badge">{p.category}</span><span className="badge ok">{p.area}</span></div></header>
        {p.story ? <>
          <section className="stack"><h2>قصة المكان</h2><StoryPlayer facts={p.story.facts} text={speech} src={src} />
            <div className="card small"><b>المصادر</b>{p.story.sources.map((s) => <p key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}، {s.publisher} <ExternalLink size={13} aria-hidden style={{ display: "inline" }} /></a><br /><span className="muted">اطّلعنا عليه في {s.accessed}. {s.note ?? "النص ملخص منه بصياغتنا."}</span></p>)}</div></section>
          <AskBox placeId={p.id} story={p.story} />
        </> : <section className="notice"><h2>قصة المكان</h2><p>غير موثق لدينا. لن نعرض قصة لهذا المكان حتى نضيف نصًا له مصدر.</p></section>}
        <section className="card stack"><div className="row between"><h2>معلومات الزيارة</h2><TrialBadge /></div>
          <p className="row"><Clock3 size={19} aria-hidden />{formatHours(p.hours)}</p><p className="row"><Ticket size={19} aria-hidden />{p.costPerPerson ? `${formatMoney(p.costPerPerson)} للشخص` : "مجاني"}</p><p className="row"><Hourglass size={19} aria-hidden />مدة مقترحة: {formatDuration(p.visitMinutes)}</p>
          {p.note && <p className="muted">{p.note}</p>}<p className="muted small">الساعات والتكلفة غير مؤكدة. تحقق منها قبل الذهاب.</p>
          <a className="btn btn-green" target="_blank" rel="noopener noreferrer" href={directionsUrl([p])}><Navigation size={18} aria-hidden />الاتجاهات</a></section>
      </div>
    </article>
  );
}
