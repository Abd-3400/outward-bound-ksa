import Link from "next/link";
import { BookOpen, Clock3, MapPinned, MessageCircle, MessageCircleQuestion, Repeat2, Route, Wallet } from "lucide-react";
import { HeroArt, Logo, StepArt } from "@/components/Art";
import { SampleButton } from "@/components/SampleButton";

const PAINS = [
  { Icon: MapPinned, c: "#b4285a", t: "وين أروح؟", d: "الهدا والشفا وعكاظ في جهات متباعدة، وترتيب خاطئ يضيّع وقتك في الطريق." },
  { Icon: Wallet, c: "#2c6447", t: "يكفيني المبلغ؟", d: "الدخول والتنقل يتجمعان، ولا تعرف المجموع إلا بعد أن تدفع." },
  { Icon: Clock3, c: "#7a5514", t: "المكان فاتح؟", d: "تصل فتجده مغلقًا، وتبدأ البحث من جديد." },
  { Icon: MessageCircleQuestion, c: "#b4285a", t: "وش قصة اللي قدامي؟", d: "تقف أمام المعلم ولا تجد من يحكي لك حكايته." },
];
const VALUES = [
  { Icon: Route, c: "#b4285a", t: "برنامج على وقتك وميزانيتك", d: "محطات مرتبة، ولكل محطة وقتها وتكلفتها وسبب اختيارها." },
  { Icon: Repeat2, c: "#2c6447", t: "بديل عند الإغلاق", d: "أخبرنا أن المكان مغلق، ونبحث لك عن بديل يناسب وقتك وميزانيتك." },
  { Icon: MessageCircle, c: "#7a5514", t: "تعديل بالكلام", d: "اكتب «خطة أرخص» أو «خفف علينا»، وتتعدل خطتك." },
  { Icon: BookOpen, c: "#b4285a", t: "قصة بمصدرها", d: "تقرأ حكاية المعلم أو تسمعها، ومصدرها أمامك." },
];
const STEPS = [
  { t: "أخبرنا عنك", d: "وقتك، وميزانيتك، ومن معك، وما تحب." },
  { t: "استلم برنامجًا واقعيًا", d: "محطات مرتبة بالوقت والتكلفة والتنقل، تعدّلها كما تشاء." },
  { t: "وجّه كاميرتك واسمع", d: "تتعرف على المعلم، وتسمع قصته من نص له مصدر." },
];
const Cards = ({ items }: { items: typeof PAINS }) => <div className="pains four">{items.map(({ Icon, c, t, d }) => <div className="card pain" key={t}><Icon color={c} strokeWidth={1.6} aria-hidden /><div><h3>{t}</h3><p className="muted">{d}</p></div></div>)}</div>;
export default function Home() {
  return (
    <>
      <section className="hero">
        <HeroArt />
        <div className="hero-text rise"><Logo size={58} /><b>مرشد الطائف</b><h1>في جيبك مرشد يمشي معك</h1></div>
        <div className="hero-cta"><Link className="btn btn-primary" href="/plan"><Route size={21} aria-hidden />خطط رحلتك</Link><SampleButton /></div>
      </section>
      <section className="section"><h2>لماذا تتعب زيارة الطائف؟</h2>
        <Cards items={PAINS} />
      </section>
      <section className="section"><h2>وش يعطيك مرشد الطائف؟</h2>
        <Cards items={VALUES} />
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
        <h2 style={{ textAlign: "center", marginTop: 28 }}>يومك على قد وقتك وجيبك، ولكل مكان حكاية</h2>
      </section>
    </>
  );
}
