import { toFile } from "openai";
import { validSize } from "@/lib/photo-size";
import { TYPE_LABEL } from "@/lib/plan";
import { imageRequest } from "@/lib/schema";
import { AiFailure, fail, failFrom, IMAGE_MODEL, IMAGE_QUALITY, openai } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { MAKES_PHOTOS } from "@/lib/server/provider";
import { readForm, readUpload, toPng } from "@/lib/server/upload";

export const maxDuration = 300;

export async function POST(req: Request) {
  const blocked = guard(req, "image", 8);
  if (blocked) return blocked;

  if (!MAKES_PHOTOS) return fail("no_image");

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
  const prompt = `Image 1 is a real straight-down drone photo of a working farm in Taif, Saudi Arabia (crops: ${crops.join("، ")}). Image 2 is the same photo with the development plan drawn on it as flat coloured shapes. Edit image 1 to show the farm after this plan is built.

Colours in image 2: dark maroon = entrance gate; grey = visitor parking on compacted gravel; sand yellow = walking path; pink = shaded seating; bright rose red = small café; teal = restrooms${moves ? "; white dashed outline = ground cleared of plants; green = the same plants replanted in matching rows" : ""}.
Facilities: ${list}.

Build each facility exactly where its colour is, at that size, seen from directly above. Paths are narrow, natural compacted gravel and join up. Use low, reversible structures in stone, timber and cream fabric.

Keep everything else identical: every other tree and crop row, terrain, buildings, roads, camera position, framing, scale, light and shadows. The opaque areas of the mask must not change.

Photorealistic drone photo. Do not reproduce the coloured shapes or outlines. No people, text, signs, logos or brand names.`;

  try {
    const res = await openai().images.edit(
      {
        model: IMAGE_MODEL,
        // The mask applies to the first image and must share its format and size.
        image: [await toFile(await toPng(photo), "farm.png", { type: "image/png" }), await toFile(plan, "plan.jpg", { type: "image/jpeg" })],
        mask: await toFile(mask, "mask.png", { type: "image/png" }),
        prompt,
        size: `${width}x${height}`,
        quality: IMAGE_QUALITY,
        output_format: "jpeg",
        output_compression: 88,
        n: 1,
      },
      { timeout: 285_000, maxRetries: 0 },
    );
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new AiFailure("bad_output");
    return new Response(Buffer.from(b64, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    return failFrom(err);
  }
}
