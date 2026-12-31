import Link from "next/link";
import { Clock3, MapPinned, MessageCircleQuestion, Route } from "lucide-react";
import { HeroArt, Logo, StepArt } from "@/components/Art";
import { SampleButton } from "@/components/SampleButton";

const PAINS = [
  { Icon: Clock3, c: "#b4285a", t: "الوقت يضيع في الطريق", d: "الهدا والشفا وعكاظ في جهات متباعدة، وترتيب خاطئ يأكل نصف يومك." },
  { Icon: MapPinned, c: "#2c6447", t: "تصل فتجده مغلقًا", d: "قوائم الأماكن لا تراعي ساعة وصولك ولا ما تبقى من ميزانيتك." },
  { Icon: MessageCircleQuestion, c: "#7a5514", t: "تقف أمام المعلم ولا تعرف قصته", d: "لوحة صغيرة أو لا شيء، ومعلومات بلا مصدر." },
];
const STEPS = [
  { t: "أخبرنا عنك", d: "وقتك، وميزانيتك، ومن معك، وما تحب." },
  { t: "استلم برنامجًا واقعيًا", d: "محطات مرتبة بالوقت والتكلفة والتنقل، تعدّلها كما تشاء." },
  { t: "وجّه كاميرتك واسمع", d: "تتعرف على المعلم، وتسمع قصته من نص له مصدر." },
];
export default function Home() {
  return (
    <>
      <section className="hero">
        <HeroArt />
        <div className="hero-text rise"><Logo size={58} /><h1>مرشد الطائف</h1><p>برنامج يناسب وقتك وميزانيتك، وقصة كل معلم في أذنك.</p></div>
        <div className="hero-cta"><Link className="btn btn-primary" href="/plan"><Route size={21} aria-hidden />خطط رحلتك</Link><SampleButton /></div>
      </section>
      <section className="section"><h2>لماذا تتعب زيارة الطائف؟</h2>
        <div className="pains">{PAINS.map(({ Icon, c, t, d }) => <div className="card pain" key={t}><Icon color={c} strokeWidth={1.6} aria-hidden /><div><h3>{t}</h3><p className="muted">{d}</p></div></div>)}</div>
      </section>
      <section className="section" style={{ paddingBottom: 48 }}><h2>الحل في ثلاث خطوات</h2>
        <ol className="steps">{STEPS.map((s, i) => <li className="card step" key={s.t}><StepArt n={(i + 1) as 1 | 2 | 3} /><div><h3>{i + 1}. {s.t}</h3><p className="muted">{s.d}</p></div></li>)}</ol>
        <Link className="btn btn-green" href="/plan">ابدأ التخطيط</Link>
      </section>
      <section className="section" style={{ paddingBottom: 48 }}><h2>مصادر بياناتنا</h2>
        <div className="card stack">
          <p><b>قصص المعالم:</b> سعوديبيديا (وزارة الإعلام)، وتقارير وكالة الأنباء السعودية، وإعلان هيئة التراث عن تسجيل مواقع الطائف. تجد الروابط أسفل كل قصة.</p>
          <p><b>الخريطة ومواقع أغلب الوجهات:</b> OpenStreetMap.</p>
          <p className="muted">ساعات العمل والتكلفة ومدد الزيارة تقديرات تجريبية لم تؤكدها أي جهة رسمية بعد.</p>
        </div>
      </section>
    </>
  );
}
