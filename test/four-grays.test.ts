import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { fourGrayPng, LEVELS } from "../src/four-grays.ts";

const grays = async (png: Buffer) => sharp(png).extractChannel(0).raw().toBuffer();

test("an image becomes the display's four grays, whatever grays it has", async () => {
  // A gradient: every shade from black to white
  const width = 256,
    height = 8;
  const gradient = Buffer.alloc(width * height);
  for (let i = 0; i < gradient.length; i++) gradient[i] = i % width;
  const out = await grays(
    await fourGrayPng(sharp(gradient, { raw: { width, height, channels: 1 } })),
  );
  assert.deepEqual(new Set(out), new Set(LEVELS));
});

test("flat areas keep their gray exactly, also a dark gray between black and lighter grays", async () => {
  // Bands of dark gray (a railway's #555) and light gray (water) next to white, each wider than a pixel
  const width = 30,
    height = 10;
  const image = Buffer.alloc(width * height, 255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < 10; x++) {
      image[y * width + x] = 85;
      image[y * width + x + 10] = 170;
    }
  const out = await grays(await fourGrayPng(sharp(image, { raw: { width, height, channels: 1 } })));
  assert.deepEqual([out[5 * width + 4], out[5 * width + 14], out[5 * width + 24]], [85, 170, 255]);
});

test("an edge between grays keeps its darkness, mixed from the two nearest levels", async () => {
  // A checkerboard of 100 and 140 (no pixel flat): its average, 120, from dark and light gray only
  const width = 40,
    height = 40;
  const image = Buffer.alloc(width * height);
  for (let i = 0; i < image.length; i++)
    image[i] = ((i % width) + Math.floor(i / width)) % 2 ? 100 : 140;
  const out = await grays(await fourGrayPng(sharp(image, { raw: { width, height, channels: 1 } })));
  assert.deepEqual(new Set(out), new Set([85, 170]));
  const mean = out.reduce((a, b) => a + b, 0) / out.length;
  assert.ok(Math.abs(mean - 120) < 3, `mean ${mean}`);
});

test("an image too large for the firmware has rows at the bottom made white until it fits", async () => {
  const width = 800,
    height = 480;
  // Random grays: about 96,700 bytes as a PNG, more than any real screen
  const noise = Buffer.alloc(width * height);
  for (let i = 0; i < noise.length; i++) noise[i] = LEVELS[(Math.random() * 4) | 0];
  const image = () => sharp(noise, { raw: { width, height, channels: 1 } });
  assert.ok((await fourGrayPng(image())).length > 90_000);
  const png = await fourGrayPng(image(), { maxBytes: 90_000 });
  assert.ok(png.length <= 90_000, `${png.length}`);
  const out = await grays(png);
  // The top unchanged, the bottom white, and not much of it: about 7% too large
  assert.ok(out.subarray(0, 400 * width).equals(noise.subarray(0, 400 * width)));
  assert.ok(out.subarray((height - 1) * width).every((gray) => gray === 255));
  const white = Array.from({ length: height }, (_, y) =>
    out.subarray(y * width, (y + 1) * width).every((gray) => gray === 255),
  ).filter(Boolean).length;
  assert.ok(white > 0 && white < 80, `${white} rows`);
  // One that fits is left alone
  const small = Buffer.alloc(width * height, 255);
  const fits = await fourGrayPng(sharp(small, { raw: { width, height, channels: 1 } }), {
    maxBytes: 90_000,
  });
  assert.ok((await grays(fits)).every((gray) => gray === 255));
});

test("turned for a device hung another way up: a corner lands where that way up puts it", async () => {
  // Upright, 30 × 20 with a black square in its top-left corner
  const width = 30,
    height = 20;
  const image = Buffer.alloc(width * height, 255);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) image[y * width + x] = 0;
  // As sent: a device turned right shows the panel's left edge at the top, so the corner is at the
  // panel's bottom left; and so on round
  const corners = ["top-left", "bottom-left", "bottom-right", "top-right"];
  for (const [turns, corner] of corners.entries()) {
    const png = await fourGrayPng(sharp(image, { raw: { width, height, channels: 1 } }), { turns });
    const { width: w, height: h } = await sharp(png).metadata();
    assert.deepEqual([w, h], turns % 2 ? [height, width] : [width, height]);
    const out = await grays(png);
    const at = (x: number, y: number) => out[y * w! + x];
    const found = {
      "top-left": at(0, 0),
      "bottom-left": at(0, h! - 1),
      "bottom-right": at(w! - 1, h! - 1),
      "top-right": at(w! - 1, 0),
    };
    assert.deepEqual(
      Object.keys(found).filter((key) => found[key as keyof typeof found] === 0),
      [corner],
      `turns ${turns}`,
    );
  }
});

test("too large and turned: the rows made white are at the bottom as seen in front of the device", async () => {
  // Noise, which compresses badly: 457 bytes as it is
  const width = 60,
    height = 40;
  const noise = Buffer.alloc(width * height);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919) % 256;
  const png = await fourGrayPng(sharp(noise, { raw: { width, height, channels: 1 } }), {
    maxBytes: 300,
    turns: 1,
  });
  // Turned counter-clockwise, the upright bottom is the panel's right edge
  const out = await grays(png);
  const column = (x: number) => Array.from({ length: width }, (_, y) => out[y * height + x]);
  assert.ok(column(height - 1).every((gray) => gray === 255));
  assert.ok(!column(0).every((gray) => gray === 255));
});
