// Size rules for GPT Image 2.x custom sizes: multiples of 16, ratio 1:3 to 3:1,
// 655,360 to 8,294,400 pixels. We stay near 2 MP: enough to tell crops apart, small enough to upload.
const TARGET = 2_000_000;

export function outputSize(w: number, h: number) {
  const ratio = Math.min(2.8, Math.max(1 / 2.8, w / h));
  const snap = (n: number) => Math.round(n / 16) * 16;
  return { width: snap(Math.sqrt(TARGET * ratio)), height: snap(Math.sqrt(TARGET / ratio)) };
}

export function validSize(w: number, h: number) {
  const px = w * h;
  return w % 16 === 0 && h % 16 === 0 && w > 0 && h > 0 && px >= 655_360 && px <= 2_500_000 && w / h <= 3 && h / w <= 3;
}
