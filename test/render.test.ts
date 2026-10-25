import assert from "node:assert/strict";
import { test } from "node:test";
import { textWidth } from "../src/render.ts";

// As Satori lays them out (measured from its SVG)
test("text is measured kerned, as Satori draws it, a fallback font's characters in that font", () => {
  assert.equal(textWidth("fTo", "TRMNL21", 21), 32);
  assert.equal(textWidth("AVATAR WAVE", "TRMNL21", 21), 148);
  assert.equal(textWidth("SCHIENENERSATZ", "TRMNL16", 16, 700), 127);
  // "→" from Noto Sans: no kerning across the change of font, but on both sides of it
  assert.equal(textWidth("Wien→Graz", "TRMNL21", 21), 117);
});
