import { estimate, type Assumptions } from "@/lib/economics";
import { checkFarmReady, checkLayout, makeGrid, maskFits, SIDE_LABEL, TIERS, type Grid, type Mask, type PlanOption } from "@/lib/plan";
import { aiPlan, planRequest, type AiPlan, type Farm } from "@/lib/schema";
import { AiFailure, fail, failFrom, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";

export const maxDuration = 300;

const INSTRUCTIONS = `أنت مخطط مواقع للسياحة الزراعية في الطائف. توزّع مرافق الزوار داخل مزرعة منتجة دون المساس بالمناطق المزروعة.

أعد ثلاثة خيارات بالضبط، واحداً لكل tier: economy ثم balanced ثم full. يزيد كل خيار على سابقه في حجم المرافق أو عددها.

نظام الإحداثيات: الخلية (x,y) تبدأ من (0,0) في أعلى يسار المخطط. x يزيد نحو اليمين وy يزيد نحو الأسفل. كل عنصر مستطيل يبدأ من x,y بعرض w وارتفاع h بعدد الخلايا.

قواعد إلزامية، وكل عنصر يخالفها يُحذف آلياً:
1. لا يلمس أي عنصر خلية محمية (#)، ولا حتى الممرات.
2. كل العناصر داخل حدود الشبكة.
3. لا تتداخل المرافق فيما بينها.
4. المدخل على حافة جهة الطريق.
5. builtAreaM2 هي المساحة المبنية الفعلية بالمتر المربع، أكبر من صفر ولا تتجاوز مساحة خلايا العنصر. إن كانت الخلية كبيرة فاجعل المبنى جزءاً منها ولا تملأها. للممر ضع مساحة تقريبية.

في كل خيار: مدخل، ومواقف، وممرات، وجلسات، ومقهى، ودورات مياه. ابنِ الممرات من مستطيلات بعرض خلية واحدة متصلة ببعضها، تبدأ بجوار المدخل وتصل إلى كل مرفق. اجعل المواقف قرب المدخل، ودورات المياه في متناول الجلسات والمقهى وبعيدة عن المحصول قدر الإمكان.

label اسم عربي قصير. reason جملة أو جملتان بالعربية تشرح سبب الموقع والحجم انطلاقاً من هذا المخطط تحديداً. summary جملة واحدة تصف فكرة الخيار.
لا تذكر إحصائيات أو دراسات أو جهات أو شركاء، ولا تفترض معلومات لم ترد في بيانات المزرعة.`;

function describeFarm(farm: Farm, grid: Grid, mask: Mask, a: Assumptions) {
  const map = mask.map((row, y) => `y=${String(y).padStart(2)} ${row.replace(/0/g, ".").replace(/1/g, "#")}`).join("\n");
  return `بيانات المزرعة:
- المحصول: ${farm.crop}
- العرض ${farm.widthM} م والطول ${farm.lengthM} م
- الشبكة: ${grid.cols} عموداً (x من 0 إلى ${grid.cols - 1}) و${grid.rows} صفاً (y من 0 إلى ${grid.rows - 1})
- الخلية: ${grid.cellW.toFixed(1)} × ${grid.cellH.toFixed(1)} م، أي ${(grid.cellW * grid.cellH).toFixed(0)} م²
- جهة الطريق: ${SIDE_LABEL[farm.roadSide]} (${farm.roadSide})
- الميزانية القصوى: ${farm.budget} ر.س
- ملاحظات المالك: ${farm.notes || "لا توجد"}

المخطط (# محمي، . متاح)، وأول حرف في كل صف هو x=0:
${map}

حساب التكلفة: المدخل ${a.entranceUnit} ر.س للوحدة؛ م² المواقف ${a.parkingM2}؛ م² الممر ${a.pathM2} بعرض ${a.pathWidth} م على امتداد خلاياه؛ م² الجلسات ${a.seatingM2}؛ م² المقهى ${a.cafeM2}؛ م² دورات المياه ${a.restroomM2}؛ يضاف مبلغ ثابت ${a.fixedCost} ثم احتياطي ${a.contingency}٪.
استهدف نحو 50٪ من الميزانية للاقتصادي و75٪ للمتوازن، ولا يتجاوز المتكامل الميزانية.`;
}

function review(plan: AiPlan, farm: Farm, grid: Grid, mask: Mask, a: Assumptions) {
  const options: PlanOption[] = [];
  const issues: string[] = [];
  for (const tier of TIERS) {
    const raw = plan.options.find((o) => o.tier === tier);
    if (!raw) return null;
    const checked = checkLayout(raw.elements, grid, mask, farm.roadSide);
    options.push({ tier, summary: raw.summary, ...checked });
    for (const r of checked.rejected) {
      const e = r.element;
      issues.push(`${tier}: «${e.label}» (x=${e.x}, y=${e.y}, w=${e.w}, h=${e.h}): ${r.problems.join("، ")}`);
    }
    issues.push(...checked.warnings.map((w) => `${tier}: ${w}`));
    const { capex } = estimate(checked.accepted, grid, a);
    if (capex > farm.budget) issues.push(`${tier}: التكلفة ${Math.round(capex)} ر.س تتجاوز الميزانية`);
  }
  return { options, issues };
}

export async function POST(req: Request) {
  const blocked = guard(req, "plan", 12);
  if (blocked) return blocked;

  const body = planRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad_input");
  const { farm, mask, assumptions } = body.data;
  const grid = makeGrid(farm.widthM, farm.lengthM);
  if (!maskFits(mask, grid) || checkFarmReady(mask, grid, farm.roadSide)) return fail("bad_input");

  const started = Date.now();
  const input = describeFarm(farm, grid, mask, assumptions);
  const ask = async (text: string, timeoutMs: number) => {
    const plan = await generateJson({ schema: aiPlan, name: "farm_layout", instructions: INSTRUCTIONS, input: text, effort: "medium", timeoutMs });
    const result = review(plan, farm, grid, mask, assumptions);
    if (!result) throw new AiFailure("bad_output");
    return { plan, ...result };
  };

  try {
    let best = await ask(input, 200_000);
    // One chance to fix its own mistakes, if there is time left.
    const left = 280_000 - (Date.now() - started);
    if (best.issues.length && left > 60_000) {
      try {
        const retry = await ask(
          `${input}\n\nمحاولتك السابقة:\n${JSON.stringify(best.plan)}\n\nمشكلات اكتشفها الفحص الآلي، أصلحها كلها وأعد الخيارات الثلاثة كاملة:\n- ${best.issues.join("\n- ")}`,
          left,
        );
        if (retry.issues.length < best.issues.length) best = retry;
      } catch (err) {
        // The first answer is real and already filtered, so keep it.
        console.warn("Layout repair failed", err instanceof Error ? err.message : err);
      }
    }
    if (best.options.every((o) => o.accepted.length === 0)) throw new AiFailure("bad_output");
    return Response.json({ options: best.options });
  } catch (err) {
    return failFrom(err);
  }
}
