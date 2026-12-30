import { z } from "zod";
import { validSize } from "@/lib/photo-size";
import { aiAnalysis, analyzeRequest } from "@/lib/schema";
import { AiFailure, fail, failFrom, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { readForm, readUpload } from "@/lib/server/upload";

export const maxDuration = 300;

const INSTRUCTIONS = `أنت محلل صور جوية زراعية. تصلك صورتان لمزرعة في الطائف: الأولى صورة درون عمودية، والثانية الصورة نفسها فوقها شبكة مرقمة.

صنّف كل خلية في الشبكة بحرف واحد حسب ما يغطي معظمها:
P مزروع: أشجار أو شجيرات أو صفوف محصول، ومنه المدرجات المزروعة والمسافات الضيقة بين الصفوف.
B أرض فارغة تصلح للاستخدام: تراب أو حصى أو حشائش متفرقة.
R طريق أو ممر قائم.
S مبنى أو خزان أو بئر أو بيت محمي أو منشأة.
O خارج حدود المزرعة: أرض جار أو شارع عام أو وادٍ.
U غير واضح: ظل كثيف أو تفصيل لا تستطيع تمييزه.

إذا احتوت الخلية على أي جزء واضح من شجرة أو صف مزروع فصنّفها P. وإذا احتوت على أي جزء واضح من مبنى أو خزان فصنّفها S، فيغطي S المبنى كاملاً بأطرافه. إذا ترددت بين فارغة وغيرها فاستخدم U، لأن خطأ البناء فوق الزرع أسوأ من ترك أرض فارغة.
أرقام الأعمدة x مكتوبة أعلى الصورة الثانية من اليسار بدءاً من 0، وأرقام الصفوف y على يسارها من الأعلى بدءاً من 0. رتّب الصفوف من y=0، والخلايا في كل صف من x=0.

roadSide: حافة الصورة الأقرب إلى الطريق الذي يصل المزرعة (top أو bottom أو right أو left). إن لم يظهر طريق فاختر الحافة الأقرب لأوضح مدخل.
observations: من 2 إلى 4 ملاحظات عربية قصيرة عما يظهر فعلاً ويؤثر في التخطيط، مثل مواقع الأرض الفارغة والطرق. لا تذكر أرقام مساحات ولا أنواعاً لا تستطيع تأكيدها من الصورة.
suitable: ضع false إذا لم تكن الصورة ملتقطة من الأعلى، أو لا تظهر فيها أرض زراعية، أو كانت غير واضحة، واشرح السبب للمالك في issue بجملة عربية واحدة. وإلا فضع true واترك issue فارغة.`;

const parts = z.object({ width: z.number().int(), height: z.number().int() });

export async function POST(req: Request) {
  const blocked = guard(req, "analyze", 12);
  if (blocked) return blocked;

  const { form, data } = await readForm(req);
  const body = analyzeRequest.extend(parts.shape).safeParse(data);
  if (!form || !body.success || !validSize(body.data.width, body.data.height)) return fail("bad_input");
  const { cols, rows, crops, width, height } = body.data;
  const [photo, gridded] = await Promise.all([readUpload(form.get("photo"), "jpeg", width, height), readUpload(form.get("grid"), "jpeg", width, height)]);
  if (!photo || !gridded) return fail("bad_input");

  const started = Date.now();
  const ask = (timeoutMs: number) =>
    generateJson({
      schema: aiAnalysis(cols, rows),
      name: "farm_analysis",
      instructions: INSTRUCTIONS,
      text: `الشبكة: ${cols} عموداً و${rows} صفاً. أعد ${rows} صفاً بالضبط، وفي كل صف ${cols} حرفاً بالضبط. المحاصيل كما ذكرها المالك: ${crops.join("، ")}.`,
      images: [photo, gridded],
      effort: "medium",
      timeoutMs,
    });
  try {
    const result = await ask(285_000).catch((err) => {
      // A miscounted row is the usual fault, and a second reading often fixes it.
      const left = 285_000 - (Date.now() - started);
      if (err instanceof AiFailure && err.code === "bad_output" && left > 60_000) return ask(left);
      throw err;
    });
    if (!result.suitable) throw new AiFailure("bad_photo", result.issue);
    const terrain = [...result.rows].sort((a, b) => a.y - b.y);
    if (terrain.some((r, i) => r.y !== i)) throw new AiFailure("bad_output");
    return Response.json({ terrain: terrain.map((r) => r.cells.join("")), roadSide: result.roadSide, observations: result.observations });
  } catch (err) {
    return failFrom(err);
  }
}
