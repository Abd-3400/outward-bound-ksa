import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { toHardMask } from "../lib/server/upload";

test("the mask sent to Gemini is white only where the photo may change", async () => {
  // Two pixels from the browser: opaque (keep), then transparent (may change).
  const png = await sharp(Buffer.from([0, 0, 0, 255, 0, 0, 0, 0]), { raw: { width: 2, height: 1, channels: 4 } }).png().toBuffer();
  const { data, info } = await sharp(await toHardMask(png)).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([data[0], data[info.channels]], [0, 255]);
});
