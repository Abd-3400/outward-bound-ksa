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
        <img className="hero-photo" src="/img/hero-1200.webp" srcSet="/img/hero-800.webp 800w, /img/hero-1200.webp 1200w, /img/hero-1728.webp 1728w" sizes="(max-width: 899px) 85vw, 55vw" width={1728} height={2304} fetchPriority="high" alt="عائلة سعودية وزائر على كرسي متحرك يسيرون في ممر حجري مستوٍ نحو ساحة وجلسات، وخلفها مدرجات الورد وجبال الطائف" />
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
            <p>حرّك الفاصل لتشاهد فكرة التطوير.</p>
          </header>
          <figure className="ba">
            <BeforeAfter photo={{ dataUrl: "/img/before-1400.webp", width: 1400, height: 1050 }} after="/img/after-1400.webp" imagined
              srcSets={{ before: "/img/before-800.webp 800w, /img/before-1400.webp 1400w", after: "/img/after-800.webp 800w, /img/after-1400.webp 1400w", sizes: "(max-width: 1040px) 100vw, 1008px" }}
              alt="فكرة تطوير المزرعة: ساحة وممرات حجرية وجلسات مظللة ومقهى وركن تقطير ورد وغرف نزل، أمام المدرجات نفسها" />
            <figcaption>مزرعة غير حقيقية، والفكرة مبدئية. غرف النزل الظاهرة في «بعد» مرحلة ثانية تحتاج إلى ترخيص، ولا تشملها تقديرات التكلفة.</figcaption>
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
