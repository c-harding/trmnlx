// A button press at a check-in (/api/display): which it is, how the check-in renders for it, what
// its response must say, and how it shows in the device's log. Apart from device-api.ts, which needs
// the config, so it can be tested on its own.
import { withFreshData } from "./define-source.ts";
import { buttonAction, type ButtonAction } from "./device-state.ts";

// The buttons' special function (double click or 1–5 s hold) that the firmware is told to use, and
// that the server treats as a hold (see buttonAction): the firmware runs whichever one the server
// last sent, and guest_mode is the one that downloads image_url and takes refresh_rate like a normal
// check-in. (rewind would fit by name, but only redraws the device's previous image from flash.)
export const HOLD_FUNCTION = "guest_mode";

// How a press shows in the device's log
const ACTION_NAMES: Record<ButtonAction, string> = {
  next: "next",
  back: "back",
  nextPlaylist: "next playlist",
  home: "home",
  first: "first entry",
  refresh: "refresh now",
};

// After a "refresh now" that took too long, the device asks again this soon (s), by when its data
// has likely loaded
export const REFRESH_FALLBACK_TTL = 30;

/** A button press: what it does, whether it was a hold, and which button (if the firmware says). */
export interface Press {
  action: ButtonAction;
  hold: boolean;
  button: string | undefined;
}

/** The press a check-in's headers describe, or undefined if a button didn't wake the device. */
export function readPress(header: (name: string) => string | undefined): Press | undefined {
  const button = header("Button");
  const action = buttonAction(header("Update-Source"), header("special_function"), button);
  return action && { action, hold: header("special_function") === "true", button };
}

/** How a press shows in the device's log, e.g. "button 2 hold: first entry". */
export const describePress = ({ action, hold, button }: Press) =>
  `${button ? `button ${button} ${hold ? "hold" : "click"}: ` : ""}${ACTION_NAMES[action]}`;

/**
 * Renders the check-in's screen: for "refresh now", with its data loaded again, and if that took
 * too long, valid for at most REFRESH_FALLBACK_TTL seconds, so the device soon gets the new data.
 */
export async function renderForPress<T extends { ttl: number }>(
  press: Press | undefined,
  render: () => Promise<T>,
): Promise<T> {
  if (press?.action !== "refresh") return render();
  const { value, timedOut } = await withFreshData(render);
  return timedOut ? { ...value, ttl: Math.min(value.ttl, REFRESH_FALLBACK_TTL) } : value;
}

/**
 * Renders with the data loaded again, for the screen page's Refresh: whether that took too long (so
 * the preview asks again within REFRESH_FALLBACK_TTL), or the error if it failed.
 */
export async function refreshData(
  render: () => Promise<unknown>,
): Promise<{ timedOut: boolean } | { error: Error }> {
  try {
    const { timedOut } = await withFreshData(render);
    return { timedOut };
  } catch (error) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
}

/**
 * The response's special function fields: the function saved for the next hold, and, answering a
 * hold (whatever it does), its name again, or the firmware ignores the response and draws nothing.
 */
export const specialFunctionFields = (press: Press | undefined) => ({
  special_function: HOLD_FUNCTION,
  ...(press?.hold && { action: HOLD_FUNCTION }),
});
