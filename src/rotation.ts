// Which way up each device hangs (see Rotation): devices.yaml's `rotation` to start with, then
// turned left or right on the screen page. Saved across restarts in the device's file (see
// state-file.ts), with the configured rotation it started from: once devices.yaml says otherwise,
// the device starts afresh from the new one. Screens are laid out the right way up for it, and
// turned to the panel's own size by renderPng.
import { PANEL } from "./panel.ts";
import { savedState, stateChanged, type StateDevice } from "./state-file.ts";

/**
 * Which way up the device hangs: how many quarter turns clockwise from its normal landscape
 * position. 0 landscape, 1 portrait (turned right), 2 landscape upside down, 3 portrait (turned left).
 */
export type Rotation = 0 | 1 | 2 | 3;

/** How a device hangs, by rotation, as the screen page and the dev server say it. */
export const ROTATION_NAMES = [
  "landscape",
  "portrait, turned right",
  "landscape, upside down",
  "portrait, turned left",
];

/** Whether a rotation leaves the device in portrait, taller than wide. */
export const isPortrait = (rotation: Rotation) => rotation % 2 === 1;

/** The size a screen is laid out at, the right way up for someone in front of the device. */
export const sizeFor = (rotation: Rotation) =>
  isPortrait(rotation) ? { width: PANEL.height, height: PANEL.width } : { ...PANEL };

/**
 * The landscape size, for screens with `orientation: "landscape"`: they lay out at this rather than
 * at their props' `size`, which is always this for them (see layoutRotation).
 */
export const LANDSCAPE = sizeFor(0);

/** A rotation stepped by quarter turns: 1 clockwise, -1 counter-clockwise. */
export const turn = (rotation: Rotation, step: number) =>
  ((((rotation + step) % 4) + 4) % 4) as Rotation;

/**
 * An image of one byte per pixel turned counter-clockwise by `turns` quarter turns (negative:
 * clockwise): back from a device's rotation to the panel's own orientation.
 */
export function turnPixels(pixels: Buffer, width: number, height: number, turns: number) {
  const quarter = turn(0, turns);
  if (quarter === 0) return { pixels, width, height };
  const across = quarter === 2 ? width : height;
  const turned = Buffer.alloc(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Where (x, y) lands: a counter-clockwise quarter turn takes the top-right corner to the top-left
      const [tx, ty] =
        quarter === 1
          ? [y, width - 1 - x]
          : quarter === 2
            ? [width - 1 - x, height - 1 - y]
            : [height - 1 - y, x];
      turned[ty * across + tx] = pixels[y * width + x];
    }
  }
  return quarter === 2
    ? { pixels: turned, width, height }
    : { pixels: turned, width: height, height: width };
}

/** A screen laid out only one way (see `orientation` in define-screen.ts). */
export type Orientation = "landscape" | "portrait";

/**
 * The rotation a screen is laid out for on a device hung `rotation`: the device's, unless the screen
 * is laid out only the other way (its `orientation`), which then shows sideways.
 */
export const layoutRotation = (rotation: Rotation, orientation?: Orientation): Rotation =>
  orientation && isPortrait(rotation) !== (orientation === "portrait")
    ? turn(rotation, -1)
    : rotation;

/** What this module needs of a device. */
interface RotationDevice extends StateDevice {
  /** devices.yaml's `rotation`, in quarter turns */
  rotation: Rotation;
}

const SECTION = "rotation";

const isRotation = (value: unknown): value is Rotation =>
  value === 0 || value === 1 || value === 2 || value === 3;

interface RotationState {
  /** How it hangs now */
  rotation: Rotation;
  /** How it hung for the last image it was sent, if known: until its next check-in, it shows that */
  sent?: Rotation;
}

// By MAC
const states = new Map<string, RotationState>();

function stateOf(device: RotationDevice) {
  let state = states.get(device.mac);
  if (!state) {
    const saved = savedState(device, SECTION) as Record<string, unknown> | undefined;
    // What was saved for another rotation in devices.yaml no longer counts, nor what it was sent
    state =
      saved?.configured === device.rotation && isRotation(saved.rotation)
        ? { rotation: saved.rotation, ...(isRotation(saved.sent) && { sent: saved.sent }) }
        : { rotation: device.rotation };
    states.set(device.mac, state);
  }
  return state;
}

function changed(device: RotationDevice) {
  stateChanged(device, SECTION, () => ({ ...stateOf(device), configured: device.rotation }));
}

/** How the device hangs now: as last turned on the screen page, or as devices.yaml says. */
export const rotationOf = (device: RotationDevice) => stateOf(device).rotation;

/** Turns the device a quarter turn: 1 clockwise (right), -1 counter-clockwise (left). */
export function rotate(device: RotationDevice, step: 1 | -1) {
  const state = stateOf(device);
  state.rotation = turn(state.rotation, step);
  changed(device);
}

/** Records which way up the image the device was sent at a check-in was. */
export function recordRotationSent(device: RotationDevice, rotation: Rotation) {
  const state = stateOf(device);
  if (state.sent === rotation) return;
  state.sent = rotation;
  changed(device);
}

/**
 * Whether the device was turned since its last check-in, so it still shows its screen the old way
 * up. False if that's unknown (it hasn't checked in since devices.yaml's rotation changed).
 */
export function turnedSinceCheckIn(device: RotationDevice) {
  const { rotation, sent } = stateOf(device);
  return sent !== undefined && sent !== rotation;
}
