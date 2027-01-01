"use client";
import { outputSize } from "./photo-size";
import { groundWidth, readDroneInfo } from "./drone";
import { cellsOf, gapCells, isProtected, type CheckedRelocation, type Grid, type Mask, type PlanOption } from "./plan";
import { TYPE_COLOR } from "./colors";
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
export async function readPhoto(file: File): Promise<{ photo: Photo; widthM: number | null }> {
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
  const info = readDroneInfo(await file.arrayBuffer());
  const full = groundWidth(info, bmp.width, bmp.height);
  // Very long photos lose their ends above, so count only the part we kept.
  const widthM = full && Math.round(full * Math.min(1, width / (bmp.width * scale)));
  bmp.close();
  const photo = { dataUrl: c.toDataURL("image/jpeg", 0.88), width, height, altitudeM: widthM ? info.altitudeM : null, oblique: info.pitch !== null && info.pitch > -75 };
  return { photo, widthM };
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

/** Edit mask: opaque where the photo must stay, transparent where it may change. */
export async function maskPng(mask: Mask, width: number, height: number): Promise<Blob> {
  const { c, ctx } = canvas(width, height);
  ctx.fillStyle = "#000";
  eachProtected(mask, width, height, (x, y, w, h) => ctx.fillRect(x, y, w, h));
  return toBlob(c, "image/png");
}

/** "1" everywhere except the cells this design builds on, clears or replants. */
export function keepMask(o: PlanOption, grid: Grid): Mask {
  const change = new Set<string>();
  for (const e of o.accepted) cellsOf(e).forEach((c) => change.add(String(c)));
  for (const r of moved(o)) [...cellsOf(r), ...cellsOf({ ...r, x: r.toX, y: r.toY })].forEach((c) => change.add(String(c)));
  return Array.from({ length: grid.rows }, (_, y) => Array.from({ length: grid.cols }, (_, x) => (change.has(`${x},${y}`) ? "0" : "1")).join(""));
}
export const moved = (o: PlanOption): CheckedRelocation[] => o.relocations.filter((r) => r.status === "moved");

/** The photo with a numbered grid, so the model can tell which cell is which. */
export async function griddedPhoto(photo: Photo, grid: Grid): Promise<Blob> {
  const { width, height } = photo;
  const { c, ctx } = canvas(width, height);
  ctx.drawImage(await load(photo.dataUrl), 0, 0);
  const cw = width / grid.cols;
  const ch = height / grid.rows;
  ctx.strokeStyle = "rgba(255,255,255,.85)";
  ctx.lineWidth = Math.max(1, width / 1000);
  ctx.beginPath();
  for (let x = 1; x < grid.cols; x++) ctx.moveTo(x * cw, 0), ctx.lineTo(x * cw, height);
  for (let y = 1; y < grid.rows; y++) ctx.moveTo(0, y * ch), ctx.lineTo(width, y * ch);
  ctx.stroke();
  const size = Math.round(Math.min(cw, ch) * 0.34);
  ctx.font = `700 ${size}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const mark = (n: number, x: number, y: number) => {
    ctx.fillStyle = "rgba(0,0,0,.75)";
    ctx.fillRect(x - size * 0.8, y - size * 0.65, size * 1.6, size * 1.3);
    ctx.fillStyle = "#fff";
    ctx.fillText(String(n), x, y);
  };
  for (let x = 0; x < grid.cols; x++) mark(x, (x + 0.5) * cw, size * 0.65);
  for (let y = 0; y < grid.rows; y++) mark(y, size * 0.8, (y + 0.6) * ch);
  return toBlob(c, "image/jpeg", 0.85);
}

/** The photo with the plan painted on it, as a position guide for the edit. */
export const planOnPhoto = async (photo: Photo, o: PlanOption, grid: Grid) => toBlob((await paintPlan(photo, o, grid)).c, "image/jpeg", 0.85);

async function paintPlan(photo: Photo, o: PlanOption, grid: Grid) {
  const { width, height } = photo;
  const { c, ctx } = canvas(width, height);
  ctx.drawImage(await load(photo.dataUrl), 0, 0);
  const cw = width / grid.cols;
  const ch = height / grid.rows;
  for (const r of moved(o)) {
    ctx.fillStyle = "rgba(60,150,50,.75)";
    ctx.fillRect(r.toX * cw, r.toY * ch, r.w * cw, r.h * ch);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = width / 300;
    ctx.setLineDash([width / 90, width / 130]);
    ctx.strokeRect(r.x * cw, r.y * ch, r.w * cw, r.h * ch);
  }
  for (const e of [...o.accepted].sort((a, b) => Number(b.type === "path") - Number(a.type === "path"))) {
    // Draw buildings at their built size, not the whole zone.
    const k = e.type === "path" || e.type === "garden" ? 1 : Math.min(1, Math.sqrt(e.builtAreaM2 / (e.w * e.h * grid.cellW * grid.cellH)));
    const [w, h] = [e.w * cw, e.h * ch];
    // The edge of a zone its building does not fill is planted with roses.
    ctx.fillStyle = TYPE_COLOR.garden;
    if (k < 1 && e.type !== "entrance" && gapCells(grid) > 0) ctx.fillRect(e.x * cw, e.y * ch, w, h);
    ctx.fillStyle = TYPE_COLOR[e.type];
    ctx.fillRect(e.x * cw + (w * (1 - k)) / 2, e.y * ch + (h * (1 - k)) / 2, w * k, h * k);
  }
  return { c, ctx };
}

/** The plan drawn over the photo for the owner to see. No AI is involved. */
export async function planPicture(photo: Photo, o: PlanOption, grid: Grid): Promise<string> {
  const { c, ctx } = await paintPlan(photo, o, grid);
  await stamp(ctx, photo, "رسم توضيحي للمخطط");
  return c.toDataURL("image/jpeg", 0.9);
}

export async function dataUrlBlob(url: string) {
  return (await fetch(url)).blob();
}

/**
 * Put the original pixels back everywhere the plan does not touch, so the crops
 * survive whatever the model did, then stamp the picture as imaginary.
 */
export async function finishImage(result: Blob, photo: Photo, mask: Mask): Promise<string> {
  const url = URL.createObjectURL(result);
  try {
    const { width, height } = photo;
    const after = await load(url);
    const { c, ctx } = canvas(width, height);
    ctx.drawImage(after, 0, 0, width, height);

    const layer = canvas(width, height);
    // Solid core plus a soft edge just outside it, so kept cells stay exact.
    layer.ctx.shadowColor = "#000";
    layer.ctx.shadowBlur = Math.round(width / 160);
    eachProtected(mask, width, height, (x, y, w, h) => layer.ctx.fillRect(x, y, w, h));
    layer.ctx.shadowBlur = 0;
    eachProtected(mask, width, height, (x, y, w, h) => layer.ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w) + 1, Math.ceil(h) + 1));
    layer.ctx.globalCompositeOperation = "source-in";
    layer.ctx.drawImage(await load(photo.dataUrl), 0, 0, width, height);
    ctx.drawImage(layer.c, 0, 0);

    await stamp(ctx, photo, "صورة تخيلية بالذكاء الاصطناعي");
    return c.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Say on the picture itself what it is, so the label survives a download. */
async function stamp(ctx: CanvasRenderingContext2D, { width, height }: Photo, text: string) {
  const size = Math.round(Math.max(width, height) / 48);
  await document.fonts.load(`600 ${size}px "IBM Plex Sans Arabic"`, "صورة");
  ctx.font = `600 ${size}px "IBM Plex Sans Arabic", sans-serif`;
  ctx.direction = "rtl";
  const w = ctx.measureText(text).width + size * 1.6;
  ctx.fillStyle = "rgba(43,51,24,.82)";
  ctx.fillRect(width - w, height - size * 2.2, w, size * 2.2);
  ctx.fillStyle = "#fbf6ea";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width - size * 0.8, height - size * 1.1);
}
