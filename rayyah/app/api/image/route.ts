import { toFile } from "openai";
import sharp from "sharp";
import { validSize } from "@/lib/photo-size";
import { TYPE_LABEL } from "@/lib/plan";
import { imageRequest } from "@/lib/schema";
import { AiFailure, fail, failFrom, IMAGE_MODEL, IMAGE_QUALITY, openai } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";

export const maxDuration = 300;

// Vercel rejects request bodies over 4.5 MB, so the browser compresses first.
const MAX_PHOTO = 4_000_000;

const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

export async function POST(req: Request) {
  const blocked = guard(req, "image", 8);
  if (blocked) return blocked;

  const form = await req.formData().catch(() => null);
  const photo = form?.get("photo");
  const mask = form?.get("mask");
  let raw: unknown = null;
  try {
    raw = JSON.parse(String(form?.get("data")));
  } catch {}
  const body = imageRequest.safeParse(raw);
  if (!body.success || !(photo instanceof File) || photo.size > MAX_PHOTO || !validSize(body.data.width, body.data.height)) return fail("bad_input");
  const photoBytes = new Uint8Array(await photo.arrayBuffer());
  if (!isJpeg(photoBytes)) return fail("bad_input");
  let maskBytes: Uint8Array | null = null;
  if (mask instanceof File) {
    maskBytes = new Uint8Array(await mask.arrayBuffer());
    if (!isPng(maskBytes)) return fail("bad_input");
  }

  const { crop, facilities, width, height } = body.data;

  // OpenAI requires the photo and its mask to share format and size. The photo
  // travels as JPEG to fit Vercel's limit and becomes PNG here.
  let image = { bytes: photoBytes as Uint8Array, name: "farm.jpg", type: "image/jpeg" };
  try {
    const opts = { limitInputPixels: 4_000_000 };
    const metas = await Promise.all([photoBytes, ...(maskBytes ? [maskBytes] : [])].map((b) => sharp(b, opts).metadata()));
    if (metas.some((m) => m.width !== width || m.height !== height)) return fail("bad_input");
    if (maskBytes) image = { bytes: await sharp(photoBytes, opts).png().toBuffer(), name: "farm.png", type: "image/png" };
  } catch {
    return fail("bad_input");
  }

  const list = [...new Set(facilities.map((f) => `${TYPE_LABEL[f.type]} (${f.label})`))].join("، ");
  const prompt = `Edit this real photograph of a working farm in Taif, Saudi Arabia (crop: ${crop}) to show how it could look after light agritourism development.

Keep unchanged: every existing tree, shrub and crop row (same position, count, size, species and shape), the terrain, mountains, sky, existing buildings, camera angle, framing, lens and lighting.

Add only where there is bare, unplanted ground visible in this photo, and only what fits its viewpoint: ${list}. Low, reversible structures in natural stone, timber and cream fabric, with compacted gravel paths. Do not remove, move or cover any plant to make room; leave out a facility if there is no open space for it.

Photorealistic, natural result. No people, text, signs, logos or brand names.${maskBytes ? " The opaque areas of the mask are protected plants and must stay exactly as they are." : ""}`;

  try {
    const res = await openai().images.edit(
      {
        model: IMAGE_MODEL,
        image: await toFile(image.bytes, image.name, { type: image.type }),
        ...(maskBytes && { mask: await toFile(maskBytes, "mask.png", { type: "image/png" }) }),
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
