import "server-only";
import sharp from "sharp";

const OPTS = { limitInputPixels: 4_000_000 };

/** Bytes of an uploaded picture, or null unless it is that type and size. */
export async function readUpload(file: unknown, format: "jpeg" | "png", width: number, height: number): Promise<Buffer | null> {
  if (!(file instanceof File) || file.size > 4_000_000) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(bytes, OPTS).metadata().catch(() => null);
  return meta?.format === format && meta.width === width && meta.height === height ? bytes : null;
}

export const toPng = (bytes: Buffer) => sharp(bytes, OPTS).png().toBuffer();

export async function readForm(req: Request) {
  const form = await req.formData().catch(() => null);
  let data: unknown = null;
  try {
    data = JSON.parse(String(form?.get("data")));
  } catch {}
  return { form, data };
}
