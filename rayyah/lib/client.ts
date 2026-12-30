"use client";
import { outputSize } from "./photo-size";
import { isProtected, type Mask } from "./plan";
import type { Photo } from "./project";

const LOST = "انقطع الاتصال قبل وصول النتيجة. تحقق من الشبكة ثم أعد المحاولة.";

/** fetch that always fails with a message we can show the user. */
export async function callApi(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(300_000), ...init });
  } catch (err) {
    throw new Error(err instanceof DOMException && err.name === "TimeoutError" ? "استغرق الطلب وقتاً أطول من المسموح. أعد المحاولة." : LOST);
  }
  if (res.ok) return res;
  // A platform timeout or size limit answers with something other than our JSON.
  const body = await res.json().catch(() => null);
  throw new Error(body?.error?.message ?? (res.status === 504 ? "استغرق الطلب وقتاً أطول من المسموح. أعد المحاولة." : `تعذّر إكمال الطلب (رمز ${res.status}). أعد المحاولة.`));
}

export async function postJson<T>(url: string, data: unknown): Promise<T> {
  const res = await callApi(url, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  return res.json();
}

function canvas(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return { c, ctx: c.getContext("2d")! };
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّرت معالجة الصورة."))), type, q));

/** Resize to a size the image model accepts. Re-encoding also drops GPS metadata. */
export async function readPhoto(file: File): Promise<Photo> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("تعذّر فتح هذا الملف. استخدم صورة بصيغة JPG أو PNG أو WebP.");
  }
  const { width, height } = outputSize(bmp.width, bmp.height);
  const { c, ctx } = canvas(width, height);
  const scale = Math.max(width / bmp.width, height / bmp.height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, (width - bmp.width * scale) / 2, (height - bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
  bmp.close();
  return { dataUrl: c.toDataURL("image/jpeg", 0.88), width, height };
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("وصلت صورة تالفة. أعد المحاولة."));
    img.src = src;
  });

function eachProtected(mask: Mask, width: number, height: number, draw: (x: number, y: number, w: number, h: number) => void) {
  const cw = width / mask[0].length;
  const ch = height / mask.length;
  mask.forEach((row, y) => [...row].forEach((_, x) => isProtected(mask, x, y) && draw(x * cw, y * ch, cw, ch)));
}

/** Edit mask: opaque where trees are protected, transparent where edits may go. */
export async function maskPng(mask: Mask, width: number, height: number): Promise<Blob> {
  const { c, ctx } = canvas(width, height);
  ctx.fillStyle = "#000";
  eachProtected(mask, width, height, (x, y, w, h) => ctx.fillRect(x, y, w, h));
  return toBlob(c, "image/png");
}

export async function dataUrlBlob(url: string) {
  return (await fetch(url)).blob();
}

/**
 * Put the original pixels back over the marked trees, so they survive whatever
 * the model did, then stamp the picture as imaginary.
 */
export async function finishImage(result: Blob, photo: Photo, mask: Mask | null): Promise<string> {
  const url = URL.createObjectURL(result);
  try {
    const { width, height } = photo;
    const after = await load(url);
    const { c, ctx } = canvas(width, height);
    ctx.drawImage(after, 0, 0, width, height);

    if (mask) {
      const layer = canvas(width, height);
      const feather = Math.round(width / 160);
      // Solid core plus a soft edge just outside it, so marked cells stay exact.
      layer.ctx.shadowColor = "#000";
      layer.ctx.shadowBlur = feather * 2;
      eachProtected(mask, width, height, (x, y, w, h) => layer.ctx.fillRect(x, y, w, h));
      layer.ctx.shadowBlur = 0;
      eachProtected(mask, width, height, (x, y, w, h) => layer.ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w) + 1, Math.ceil(h) + 1));
      layer.ctx.globalCompositeOperation = "source-in";
      layer.ctx.drawImage(await load(photo.dataUrl), 0, 0, width, height);
      ctx.drawImage(layer.c, 0, 0);
    }

    const size = Math.round(Math.max(width, height) / 48);
    await document.fonts.load(`600 ${size}px "IBM Plex Sans Arabic"`, "صورة");
    ctx.font = `600 ${size}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.direction = "rtl";
    const text = "صورة تخيلية بالذكاء الاصطناعي";
    const w = ctx.measureText(text).width + size * 1.6;
    ctx.fillStyle = "rgba(43,51,24,.82)";
    ctx.fillRect(width - w, height - size * 2.2, w, size * 2.2);
    ctx.fillStyle = "#fbf6ea";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width - size * 0.8, height - size * 1.1);
    return c.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}
