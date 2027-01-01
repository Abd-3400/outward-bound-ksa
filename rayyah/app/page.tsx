/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import BeforeAfter from "@/components/BeforeAfter";
import HowSteps from "@/components/HowSteps";
import Icon from "@/components/Icon";
import SamplePlan from "@/components/SamplePlan";
import { SampleSeasons } from "@/components/SeasonPlans";
import { Logo } from "@/components/ui";
import VisitorGuide from "@/components/VisitorGuide";

const PARTS = [
  { icon: "build", name: "بناء", text: "أين المدخل والمواقف والجلسات والممرات، دون البناء فوق المزروع.", result: "ثلاثة تصاميم فوق صورة مزرعتك" },
  { icon: "grow", name: "تطوير", text: "كم يكلف كل تصميم، وكم قد يعود به، وما الذي يناسب ميزانيتك.", result: "أرقام تقديرية تعدّل افتراضاتها" },
  { icon: "market", name: "تسويق", text: "متى موسم كل محصول، ومن تستهدف فيه، وبأي تجربة ريفية.", result: "تقويم وخطة مواسم ومنشور وصفحة حجز تجريبية" },
];

export default function Home() {
  return (
    <div className="home">
      <header className="hero">
        <picture>
          <source media="(max-width: 719px)" srcSet="/img/hero-m.webp" width={1080} height={1440} />
          <img src="/img/hero.webp" srcSet="/img/hero-1280.webp 1280w, /img/hero.webp 2000w" sizes="100vw" width={2000} height={1127} fetchPriority="high" alt="رسم تخيلي لمزرعة ورد على مدرجات حجرية في جبال الطائف، وعائلة وزائر على كرسي متحرك في ممر مستوٍ بين الجلسات" />
        </picture>
        <div className="hero-in">
          <nav className="bar" aria-label="الرئيسية">
            <Logo />
            <Link className="link" href="/project">مشروعي</Link>
          </nav>
          <h1>من مزارع موسمية إلى وجهات للجميع</h1>
          <p>رَيّة تدلّ الزائر على تجارب الطائف الريفية، وتساعد المزارع على استقباله دون أن يخسر محصوله.</p>
        </div>
        <span className="imagined">صورة تخيلية</span>
      </header>

      <main>
        <nav className="gates" aria-label="اختر وجهتك">
          <a className="gate visit" href="#visitors"><strong>للزوار والسكان</strong><span>ابحث عن تجربة ريفية تناسبك، واعرف موسمها.</span></a>
          <a className="gate farm" href="#farmers"><strong>للمزارعين والمطورين</strong><span>شاهد مزرعتك وجهةً قبل أن تبني شيئاً.</span></a>
        </nav>

        <section id="visitors" className="side visitors" aria-labelledby="visitors-h">
          <header>
            <h2 id="visitors-h">للزوار والسكان</h2>
            <p>اكتب ما تحتاجه بكلامك. نعرض التجارب الريفية فقط، ونقول لك ما لا نعرفه عنها.</p>
          </header>
          <VisitorGuide />
        </section>

        <section id="farmers" className="side farmers" aria-labelledby="farmers-h">
          <header>
            <h2 id="farmers-h">للمزارعين والمطورين</h2>
            <p>حرّك الفاصل: المزروع في مكانه، والتطوير على الأرض الفارغة.</p>
          </header>
          <figure className="ba">
            <BeforeAfter photo={{ dataUrl: "/img/before.webp", width: 1280, height: 960 }} after="/img/after.webp" alt="المزرعة المرسومة بعد التطوير: ممرات وجلسات ومقهى ومواقف أمام مدرجات الورد" />
            <figcaption>صورة تخيلية لمزرعة غير حقيقية، قبل التطوير وبعده.</figcaption>
          </figure>
          <Link className="btn primary start-btn" href="/project">ابدأ مشروع مزرعتك أو أكمله</Link>

          <h3>ست خطوات من الصورة إلى الإعلان</h3>
          <HowSteps />

          <h3>مخطط تقرؤه من ألوانه</h3>
          <SamplePlan />

          <h3>خطة لكل موسم من مواسم مزرعتك</h3>
          <SampleSeasons />

          <h3>ثلاثة أقسام لمشروعك</h3>
          <ul className="parts">
            {PARTS.map((p) => (
              <li key={p.name}><Icon name={p.icon} size={34} /><h4>{p.name}</h4><p>{p.text}</p><p className="result">{p.result}</p></li>
            ))}
          </ul>
          <Link className="btn primary start-btn" href="/project">ابدأ مشروع مزرعتك أو أكمله</Link>
        </section>
      </main>

      <footer className="site-foot">
        <div>
          <Logo />
          <p>التصميم مبدئي، والصور تخيلية، والأرقام تقديرية. لا يغني الموقع عن مهندس أو دراسة جدوى أو التراخيص اللازمة.</p>
        </div>
      </footer>
    </div>
  );
}
