import { validSize } from "@/lib/photo-size";
import { TYPE_LABEL } from "@/lib/plan";
import { imageRequest } from "@/lib/schema";
import { fail, failFrom } from "@/lib/server/ai";
import { editPhoto } from "@/lib/server/gemini";
import { guard } from "@/lib/server/guard";
import { readForm, readUpload, toHardMask } from "@/lib/server/upload";

export const maxDuration = 300;

export async function POST(req: Request) {
  const blocked = guard(req, "image", 8);
  if (blocked) return blocked;

  const { form, data } = await readForm(req);
  const body = imageRequest.safeParse(data);
  if (!form || !body.success || !validSize(body.data.width, body.data.height)) return fail("bad_input");
  const { crops, facilities, moves, width, height } = body.data;
  const [photo, plan, mask] = await Promise.all([
    readUpload(form.get("photo"), "jpeg", width, height),
    readUpload(form.get("plan"), "jpeg", width, height),
    readUpload(form.get("mask"), "png", width, height),
  ]);
  if (!photo || !plan || !mask) return fail("bad_input");

  const list = [...new Set(facilities.map((f) => `${TYPE_LABEL[f.type]} (${f.label})`))].join("، ");
  const prompt = `Image 1 is a real straight-down drone photo of a working farm in Taif, Saudi Arabia (crops: ${crops.join("، ")}). Image 2 is the edit mask: only its white areas may change. Image 3 is the same photo with the development plan drawn on it as flat coloured shapes. Edit image 1 to show the farm after this plan is built.

Colours in image 3: dark maroon = entrance gate; grey = visitor parking on compacted gravel; sand yellow = walking path; pink = shaded seating; bright rose red = small café; teal = restrooms${moves ? "; white dashed outline = ground cleared of plants; green = the same plants replanted in matching rows" : ""}.
Facilities: ${list}.

Build each facility exactly where its colour is, at that size, seen from directly above. Paths are narrow, natural compacted gravel and join up. Use low, reversible structures in stone, timber and cream fabric.

Keep everything else identical: every other tree and crop row, terrain, buildings, roads, camera position, framing, scale, light and shadows. The black areas of the mask must not change.

Photorealistic drone photo. Do not reproduce the coloured shapes or outlines. No people, text, signs, logos or brand names.`;

  try {
    const after = await editPhoto({ photo, plan, mask: await toHardMask(mask), prompt, timeoutMs: 285_000 });
    return new Response(new Uint8Array(after), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    return failFrom(err, "gemini");
  }
}
