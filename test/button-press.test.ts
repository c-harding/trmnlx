import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {
  describePress,
  readPress,
  REFRESH_FALLBACK_TTL,
  refreshData,
  renderForPress,
  specialFunctionFields,
} from "../src/button-press.ts";
import { defineSource, paramsOf } from "../src/define-source.ts";

// A clock the tests move by hand
let clock = 0;
const realNow = Date.now;
beforeEach(() => {
  clock = 1_000_000_000_000;
  Date.now = () => clock;
});
afterEach(() => {
  Date.now = realNow;
});

/** A check-in's headers, as `req.get` reads them. */
const headers =
  (values: Record<string, string>) =>
  (name: string): string | undefined =>
    values[name];

const click = (button?: string) =>
  readPress(headers({ "Update-Source": "EXT1", ...(button && { Button: button }) }));
const hold = (button?: string) =>
  readPress(
    headers({
      "Update-Source": "EXT1",
      special_function: "true",
      ...(button && { Button: button }),
    }),
  );

test("a check-in not woken by a button isn't a press", () => {
  assert.equal(readPress(headers({ "Update-Source": "timer" })), undefined);
  assert.equal(readPress(headers({})), undefined);
});

test("a press says what it does, whether it was a hold, and which button", () => {
  assert.deepEqual(click(), { action: "next", hold: false, button: undefined });
  assert.deepEqual(hold(), { action: "back", hold: true, button: undefined });
  assert.deepEqual(hold("2"), { action: "first", hold: true, button: "2" });
});

test("every hold is answered with the special function's name, whatever it does", () => {
  for (const button of [undefined, "1", "2", "3"]) {
    assert.deepEqual(specialFunctionFields(hold(button)), {
      special_function: "guest_mode",
      action: "guest_mode",
    });
    // Saved for the next hold, but not answering one
    assert.deepEqual(specialFunctionFields(click(button)), { special_function: "guest_mode" });
  }
  assert.deepEqual(specialFunctionFields(undefined), { special_function: "guest_mode" });
});

test("a press shows in the log with its button, if the firmware says", () => {
  assert.equal(describePress(click()!), "next");
  assert.equal(describePress(hold()!), "back");
  assert.equal(describePress(click("1")!), "button 1 click: next playlist");
  assert.equal(describePress(hold("3")!), "button 3 hold: refresh now");
});

/** A screen's render reading one source, which counts its loads; `slow` makes them take 10 s. */
function screenWithSource() {
  let loads = 0;
  let slow = false;
  const source = defineSource({
    name: "test",
    params: paramsOf<{ n: number }>(),
    async load() {
      loads++;
      if (!slow) return loads;
      // 10 s pass before the result comes
      clock += 10_001;
      return new Promise<number>(() => {});
    },
    maxAge: 10 * 60_000,
  });
  const render = async () => ({ value: await source({ n: 1 }), ttl: 300 });
  return {
    render,
    loads: () => loads,
    slowDown: () => (slow = true),
  };
}

test("only refresh now loads the screen's data again", async () => {
  const screen = screenWithSource();
  await screen.render();
  clock += 60_000;
  for (const press of [undefined, click(), hold(), click("1"), hold("1"), click("2"), hold("2")]) {
    assert.deepEqual(await renderForPress(press, screen.render), { value: 1, ttl: 300 });
  }
  assert.equal(screen.loads(), 1);
  assert.deepEqual(await renderForPress(hold("3"), screen.render), { value: 2, ttl: 300 });
  assert.equal(screen.loads(), 2);
});

test("a refresh now that takes too long shows the data it had, and asks again soon", async () => {
  const screen = screenWithSource();
  await screen.render();
  clock += 60_000;
  screen.slowDown();
  const realError = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await renderForPress(hold("3"), screen.render), {
      value: 1,
      ttl: REFRESH_FALLBACK_TTL,
    });
  } finally {
    console.error = realError;
  }
});

test("the page's Refresh loads the data again, and says whether that took too long", async () => {
  const screen = screenWithSource();
  await screen.render();
  clock += 60_000;
  assert.deepEqual(await refreshData(screen.render), { timedOut: false });
  assert.equal(screen.loads(), 2);
  clock += 60_000;
  screen.slowDown();
  const realError = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await refreshData(screen.render), { timedOut: true });
  } finally {
    console.error = realError;
  }
});

test("the page's Refresh gives back a render's error rather than throwing", async () => {
  const result = await refreshData(async () => {
    throw new Error("boom");
  });
  assert.ok("error" in result && result.error.message === "boom");
});
