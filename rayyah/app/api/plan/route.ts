import { estimate, type Assumptions } from "@/lib/economics";
import { checkFarmReady, makeGrid, MAX_MOVED, countKind, resolveOption, SIDE_LABEL, terrainFits, TIERS, type Grid, type RawOption, type Terrain } from "@/lib/plan";
import { aiPlan, planRequest, type AiPlan, type Farm } from "@/lib/schema";
import { AiFailure, fail, failFrom, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";

export const maxDuration = 300;

const INSTRUCTIONS = `أنت مخطط مواقع للسياحة الزراعية في الطائف. تعمل على خريطة مستخرجة من صورة درون، وتحوّل المزرعة إلى وجهة للزوار مع بقاء مساحتها المزروعة كما هي.

أعد ثلاثة خيارات بالضبط، واحداً لكل tier: economy ثم balanced ثم full. يزيد كل خيار على سابقه في حجم المرافق أو عددها.

رموز الخريطة: P مزروع، B أرض فارغة، R طريق قائم، S مبنى أو خزان، O خارج المزرعة، U غير واضح.
الإحداثيات: (0,0) أعلى اليسار، x يزيد نحو اليمين وy نحو الأسفل. كل عنصر مستطيل يبدأ من x,y بعرض w وارتفاع h بعدد الخلايا.

أولاً، relocations: اقترح نقل مربعات مزروعة محددة إذا كان نقلها يفتح طريقاً للزوار أو يجمع مساحة صالحة للجلسات أو يصل بين جزأين معزولين.
- كل خلايا المربع الأصلي P، وكل خلايا الموقع الجديد (toX,toY بالحجم نفسه) B.
- لا يتجاوز مجموع المنقول الحد المذكور في البيانات. لا تنقل إلا ما له فائدة واضحة، والأفضل ألا ينقل economy شيئاً.
- قرّب الموقع الجديد من مزروعات قائمة. label يصف المربع، مثل «مربع شمال البئر». reason تشرح ما يفتحه النقل ولماذا هذا الموقع الجديد.
- لا تعد بنجاح النقل ولا تذكر نسباً. القرار للمالك بعد رأي مختص زراعي.

ثانياً، elements على الخريطة بعد النقل. كل عنصر يخالف قاعدة يُحذف آلياً:
1. يوضع العنصر على B أو R أو على خلايا P التي نُقلت فقط، ولا يوضع على الموقع الجديد للمزروعات. ينطبق هذا على الممرات أيضاً.
2. كل العناصر داخل حدود الشبكة، ولا تتداخل المرافق.
3. المدخل على حد المزرعة من جهة الطريق: حافة الشبكة، أو أول خلية بعد خلايا O إن كان الشارع العام ظاهراً على تلك الحافة. لا تضع شيئاً على O.
4. لا تضع جلسات أو مقهى أو دورات مياه فوق طريق قائم R.
5. builtAreaM2 هي المساحة المبنية الفعلية بالمتر المربع، أكبر من صفر ولا تتجاوز مساحة خلايا العنصر. إن كانت الخلية كبيرة فاجعل المبنى جزءاً منها. للممر ضع مساحة تقريبية.

في كل خيار: مدخل، ومواقف، وممرات، وجلسات، ومقهى، ودورات مياه. استفد من الطرق القائمة، وأضف ممرات من مستطيلات بعرض خلية واحدة تكمل شبكة متصلة من المدخل إلى كل مرفق وتمر بجوار المزروعات ليراها الزائر. اجعل المواقف قرب المدخل، ودورات المياه في متناول الجلسات والمقهى.

label اسم عربي قصير. reason جملة أو جملتان بالعربية تشرح سبب الموقع والحجم انطلاقاً من هذه الخريطة تحديداً. summary جملة واحدة تصف فكرة الخيار.
لا تذكر إحصائيات أو دراسات أو جهات أو شركاء، ولا تفترض معلومات لم ترد في البيانات.`;

function describeFarm(farm: Farm, grid: Grid, terrain: Terrain, a: Assumptions) {
  const map = terrain.map((row, y) => `y=${String(y).padStart(2)} ${row}`).join("\n");
  return `بيانات المزرعة:
- المحاصيل: ${farm.crops.join("، ")}
- الصورة تغطي ${farm.widthM.toFixed(0)} م عرضاً و${farm.lengthM.toFixed(0)} م طولاً
- الشبكة: ${grid.cols} عموداً (x من 0 إلى ${grid.cols - 1}) و${grid.rows} صفاً (y من 0 إلى ${grid.rows - 1})
- الخلية: ${grid.cellW.toFixed(1)} × ${grid.cellH.toFixed(1)} م، أي ${(grid.cellW * grid.cellH).toFixed(1)} م²
- جهة الطريق: ${SIDE_LABEL[farm.roadSide]} (${farm.roadSide})
- حد النقل: ${Math.floor(countKind(terrain, "P") * MAX_MOVED)} خلية في الخيار الواحد
- الميزانية القصوى: ${farm.budget} ر.س
- ملاحظات المالك: ${farm.notes || "لا توجد"}

الخريطة، وأول حرف في كل صف هو x=0:
${map}

حساب التكلفة: المدخل ${a.entranceUnit} ر.س للوحدة؛ م² المواقف ${a.parkingM2}؛ م² الممر ${a.pathM2} بعرض ${a.pathWidth} م على امتداد خلاياه؛ م² الجلسات ${a.seatingM2}؛ م² المقهى ${a.cafeM2}؛ م² دورات المياه ${a.restroomM2}؛ م² نقل المزروعات ${a.moveM2}؛ يضاف مبلغ ثابت ${a.fixedCost} ثم احتياطي ${a.contingency}٪.
استهدف نحو 50٪ من الميزانية للاقتصادي و75٪ للمتوازن، ولا يتجاوز المتكامل الميزانية.`;
}

/** Check all three options and list what the model should fix. */
function review(plan: AiPlan, farm: Farm, grid: Grid, terrain: Terrain, a: Assumptions) {
  const options: RawOption[] = [];
  const issues: string[] = [];
  let accepted = 0;
  for (const tier of TIERS) {
    const raw = plan.options.find((o) => o.tier === tier);
    if (!raw) return null;
    options.push(raw);
    const r = resolveOption(raw, terrain, grid, farm.roadSide);
    accepted += r.accepted.length;
    for (const m of r.relocations) if (m.status === "rejected") issues.push(`${tier}: نقل «${m.label}» (x=${m.x}, y=${m.y}, w=${m.w}, h=${m.h}, toX=${m.toX}, toY=${m.toY}): ${m.problems.join("، ")}`);
    for (const { element: e, problems } of r.rejected) issues.push(`${tier}: «${e.label}» (x=${e.x}, y=${e.y}, w=${e.w}, h=${e.h}): ${problems.join("، ")}`);
    issues.push(...r.warnings.map((w) => `${tier}: ${w}`));
    const { capex } = estimate(r.accepted, grid, a, r.movedCells);
    if (capex > farm.budget) issues.push(`${tier}: التكلفة ${Math.round(capex)} ر.س تتجاوز الميزانية`);
  }
  return { options, issues, accepted };
}

export async function POST(req: Request) {
  const blocked = guard(req, "plan", 12);
  if (blocked) return blocked;

  const body = planRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad_input");
  const { farm, terrain, assumptions } = body.data;
  const grid = makeGrid(farm.widthM, farm.lengthM);
  if (!terrainFits(terrain, grid) || checkFarmReady(terrain, grid, farm.roadSide)) return fail("bad_input");

  const started = Date.now();
  const input = describeFarm(farm, grid, terrain, assumptions);
  const ask = async (text: string, timeoutMs: number) => {
    const plan = await generateJson({ schema: aiPlan, name: "farm_layout", instructions: INSTRUCTIONS, text, effort: "medium", timeoutMs });
    const result = review(plan, farm, grid, terrain, assumptions);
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
        // The first answer is real and the rules still apply to it, so keep it.
        console.warn("Layout repair failed", err instanceof Error ? err.message : err);
      }
    }
    if (best.accepted === 0) throw new AiFailure("bad_output");
    return Response.json({ options: best.options });
  } catch (err) {
    return failFrom(err);
  }
}
