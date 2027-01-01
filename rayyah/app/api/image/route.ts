import { cookies } from "next/headers";
import OpenAI, { toFile } from "openai";
import { validSize } from "@/lib/photo-size";
import { TYPE_LABEL } from "@/lib/plan";
import { imageRequest } from "@/lib/schema";
import { AiFailure, fail, failFrom, IMAGE_MODEL, IMAGE_QUALITY, openai } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { PER_VISITOR, release, reserve } from "@/lib/server/quota";
import { readForm, readUpload, toPng } from "@/lib/server/upload";

export const maxDuration = 300;

const COOKIE = "rayyah_visitor";

/** A random id that only counts pictures. */
async function visitor(): Promise<string> {
  const jar = await cookies();
  const known = jar.get(COOKIE)?.value;
  if (known && /^[0-9a-f-]{36}$/.test(known)) return known;
  const id = crypto.randomUUID();
  jar.set(COOKIE, id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/image", maxAge: 31_536_000 });
  return id;
}

/** OpenAI answered with an error, so it made no picture. A timeout is not proof of that. */
const notMade = (err: unknown) => err instanceof OpenAI.APIError && err.status !== undefined;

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
  const prompt = `Image 1 is a real straight-down drone photo of a working farm in Taif, Saudi Arabia (crops: ${crops.join("، ")}). Image 2 is the same photo with the development plan drawn on it as flat coloured shapes. Edit image 1 to show the farm after this plan is built.

Colours in image 2: dark maroon = entrance gate; grey = visitor parking on compacted gravel; sand yellow = walking path; pink = shaded seating; bright rose red = small café; teal = restrooms; mauve = low ornamental rose beds, clearly different from the crop rows${moves ? "; white dashed outline = ground cleared of plants; green = the same plants replanted in matching rows" : ""}.
Facilities: ${list}.

Build each facility exactly where its colour is, at that size, seen from directly above. Paths are natural compacted gravel and join up. The coloured zones touch, so the result is one continuous, finished place: leave no bare soil between facilities. Use low, reversible structures in stone, timber and cream fabric.

Keep everything else identical: every other tree and crop row, terrain, buildings, roads, camera position, framing, scale, light and shadows. The opaque areas of the mask must not change.

Photorealistic drone photo. Do not reproduce the coloured shapes or outlines. No people, text, signs, logos or brand names.`;

  let client: OpenAI;
  try {
    client = openai();
  } catch (err) {
    return failFrom(err, "openai");
  }
  const id = await visitor();
  const left = await reserve(id).catch((err) => {
    console.error("Image counter failed", err);
    return "no_counter" as const;
  });
  // Without a count there is no limit, so make nothing.
  if (typeof left === "string") return fail(left, undefined, "openai");

  try {
    const res = await client.images.edit(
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
    console.info("Image usage", JSON.stringify({ model: IMAGE_MODEL, quality: res.quality, size: res.size, usage: res.usage }));
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new AiFailure("bad_output");
    return new Response(Buffer.from(b64, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Images-Left": `${left}/${PER_VISITOR}` } });
  } catch (err) {
    if (notMade(err)) await release(id).catch((e) => console.error("Image counter failed", e));
    return failFrom(err, "openai");
  }
}
