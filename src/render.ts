import { readFile } from "node:fs/promises";
import opentype from "opentype.js";
import type { JSXNode } from "satori/jsx";
import satori, { type Font, type FontWeight } from "satori";
import sharp from "sharp";
import { fourGrayPng, MAX_SCREEN_BYTES } from "./four-grays.ts";
import { encodePng1Bit } from "./png1bit.ts";

// Screens are rendered one at a time and rarely, so sharp's cache and thread pool only cost
// memory: without them the process used about 65 MB less, for about 3 ms more per render.
sharp.cache(false);
sharp.concurrency(1);

export const WIDTH = 800;
export const HEIGHT = 480;

// Noto Sans for text of 32 px and more (scripts/build copies assets/fonts next to the server).
// Satori takes a character the font lacks from the next font listed that has it: so Noto Sans
// Georgian and Noto Sans Armenian give titles in those scripts ("Tbilisi · თბილისი"), Noto Sans
// Symbols the arrow (→), and Noto Emoji black and white emoji (e.g. in a Strava activity's name;
// without the modifiers it can't combine, see plainEmoji in components/type.ts). Not Arabic, Hebrew or Indian scripts: Satori loses the spaces in
// right-to-left text, and doesn't apply the fonts' mark positioning (Arabic dots, Indian vowel signs).
//
// Smaller text uses TRMNL's pixel fonts (see `textSize` in components/type.ts), each drawn on a
// pixel grid at one size: 12, 16 and 21 px. They stay crisp in black and white, where anti-aliased
// edges are cut off unevenly. They come last, so they're never a large text's fallback.
const loadFont = async (name: string, file: string, weight: FontWeight): Promise<Font> => ({
  name,
  weight,
  style: "normal",
  data: await readFile(new URL(`./fonts/${file}`, import.meta.url)),
});

const fonts = await Promise.all([
  ...[
    "Noto Sans",
    "Noto Sans Georgian",
    "Noto Sans Armenian",
    "Noto Sans Symbols",
    "Noto Emoji",
  ].flatMap((name) => [
    loadFont(name, `${name.replaceAll(" ", "")}-Regular.ttf`, 400),
    loadFont(name, `${name.replaceAll(" ", "")}-Bold.ttf`, 700),
  ]),
  ...[12, 16, 21].flatMap((size) => [
    loadFont(`TRMNL${size}`, `TRMNL${size}-Regular.ttf`, 400),
    loadFont(`TRMNL${size}`, `TRMNL${size}-Bold.ttf`, 700),
  ]),
]);

// The fonts as opentype.js reads them, for measuring text (see textWidth): each parsed when first
// needed
const parsed = new Map<Font, opentype.Font>();
const opentypeFont = (font: Font) => {
  let result = parsed.get(font);
  if (!result) {
    const data = font.data as Buffer;
    result = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    parsed.set(font, result);
  }
  return result;
};

/**
 * How wide `text` is drawn in `family` at `size` px (and `weight`), in px: each character from the
 * first font that has it, the family's, then the others in the order Satori falls back to them. E.g.
 * to place a label by its width. Without kerning, which the pixel fonts don't have.
 */
export function textWidth(text: string, family: string, size: number, weight: FontWeight = 400) {
  const candidates = [
    ...fonts.filter((font) => font.name === family && font.weight === weight),
    ...fonts.filter((font) => font.name !== family && font.weight === weight),
  ];
  let width = 0;
  for (const char of text) {
    const font = candidates.find((candidate) => opentypeFont(candidate).charToGlyphIndex(char) > 0);
    if (font) width += opentypeFont(font).getAdvanceWidth(char, size);
  }
  return width;
}

/**
 * Renders a layout to a PNG the display can show, 800 × 480. The firmware picks its display mode
 * from the bit depth:
 * - 4 colours (2 bits per pixel, palette): 4-gray mode, always a full refresh, which flashes. The
 *   firmware maps the palette colours to gray itself;
 * - 2 colours (1 bit per pixel, grayscale): black and white, with a fast partial refresh unless
 *   the device gets full refreshes (fullRefresh, the default).
 *   Anti-aliased edges are thresholded, so nothing in between survives. Not a palette PNG, which
 *   the firmware would show inverted (see png1bit.ts).
 */
export async function renderPng(layout: JSXNode, { colors = 4 }: { colors?: 2 | 4 } = {}) {
  const svg = await satori(layout, { width: WIDTH, height: HEIGHT, fonts });
  const image = sharp(Buffer.from(svg)).grayscale();
  if (colors === 2) {
    const { data, info } = await image
      .threshold(128)
      .extractChannel(0)
      .raw()
      .toBuffer({ resolveWithObject: true });
    return encodePng1Bit(data, info.width, info.height);
  }
  // (A 1-bit image can't get that large: 48,000 bytes uncompressed)
  return fourGrayPng(image, { maxBytes: MAX_SCREEN_BYTES });
}
