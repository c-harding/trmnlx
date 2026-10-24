import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  layoutRotation,
  recordRotationSent,
  rotate,
  rotationOf,
  sizeFor,
  turn,
  turnedSinceCheckIn,
  turnPixels,
  type Rotation,
} from "../src/rotation.ts";
import { flushState, persistTo } from "../src/state-file.ts";

test("in portrait, a screen is laid out taller than wide", () => {
  assert.deepEqual(sizeFor(0), { width: 800, height: 480 });
  assert.deepEqual(sizeFor(1), { width: 480, height: 800 });
  assert.deepEqual(sizeFor(2), { width: 800, height: 480 });
  assert.deepEqual(sizeFor(3), { width: 480, height: 800 });
});

test("turning goes round in quarter turns, either way", () => {
  assert.equal(turn(0, 1), 1);
  assert.equal(turn(3, 1), 0);
  assert.equal(turn(0, -1), 3);
  assert.equal(turn(1, -3), 2);
});

test("a screen laid out only one way shows sideways on a device hung the other way", () => {
  // Both: as the device hangs
  for (const rotation of [0, 1, 2, 3] as const) assert.equal(layoutRotation(rotation), rotation);
  // Landscape only: as the device hangs if it's landscape, else a quarter turn back
  assert.equal(layoutRotation(0, "landscape"), 0);
  assert.equal(layoutRotation(2, "landscape"), 2);
  assert.equal(layoutRotation(1, "landscape"), 0);
  assert.equal(layoutRotation(3, "landscape"), 2);
  // Portrait only, likewise
  assert.equal(layoutRotation(1, "portrait"), 1);
  assert.equal(layoutRotation(0, "portrait"), 3);
  assert.equal(layoutRotation(2, "portrait"), 1);
});

test("a device's rotation: devices.yaml's to start with, turned and kept across restarts until devices.yaml changes it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "trmnl-rotation-"));
  try {
    persistTo(pathToFileURL(`${dir}/`));
    const device = (rotation: Rotation, mac = "AA:BB:CC:DD:EE:01") => ({
      mac,
      username: "hallway",
      rotation,
    });
    const hallway = device(1);
    assert.equal(rotationOf(hallway), 1);
    rotate(hallway, 1);
    rotate(hallway, 1);
    rotate(hallway, -1);
    assert.equal(rotationOf(hallway), 2);
    flushState();
    // After a restart (a new MAC stands in for a fresh process: nothing in memory)
    assert.equal(rotationOf(device(1, "AA:BB:CC:DD:EE:02")), 2);
    // devices.yaml says otherwise now: its rotation, not the one saved
    assert.equal(rotationOf(device(3, "AA:BB:CC:DD:EE:03")), 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("pixels turned counter-clockwise, as many quarter turns as asked, either way", () => {
  // 3 × 2:  a b c
  //         d e f
  const pixels = Buffer.from("abcdef");
  const turned = (turns: number) => {
    const t = turnPixels(pixels, 3, 2, turns);
    return [t.width, t.height, t.pixels.toString()];
  };
  assert.deepEqual(turned(0), [3, 2, "abcdef"]);
  // c f / b e / a d
  assert.deepEqual(turned(1), [2, 3, "cfbead"]);
  assert.deepEqual(turned(2), [3, 2, "fedcba"]);
  // d a / e b / f c
  assert.deepEqual(turned(3), [2, 3, "daebfc"]);
  assert.deepEqual(turned(-1), turned(3));
});

test("turned since its last check-in: until it's sent an image that way up", () => {
  const device = { mac: "AA:BB:CC:DD:EE:10", username: "porch", rotation: 0 as Rotation };
  // Never checked in: unknown, so not
  assert.equal(turnedSinceCheckIn(device), false);
  recordRotationSent(device, 0);
  assert.equal(turnedSinceCheckIn(device), false);
  rotate(device, -1);
  assert.equal(turnedSinceCheckIn(device), true);
  recordRotationSent(device, 3);
  assert.equal(turnedSinceCheckIn(device), false);
});
