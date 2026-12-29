import assert from "node:assert/strict";
import { test } from "node:test";
import { creditsHtml } from "../src/credits.ts";
import { playlistChoice, screenPage, statusText } from "../src/pages.ts";

// journeys, the second of three entries that apply now; departures applies at other times
const status = {
  playlist: "default",
  choices: ["default"],
  screen: "journeys",
  index: 1,
  position: 2,
  count: 3,
  otherTimes: ["departures"],
  rotation: 0 as const,
  turned: false,
  now: new Date("2026-10-12T10:00:00Z"),
  timeZone: "Europe/Berlin",
};
const caption = (
  checkIn: { shown: number | undefined; next: string } | undefined,
  turned = false,
) =>
  statusText({
    ...status,
    checkIn: checkIn && { shown: checkIn.shown, next: new Date(checkIn.next) },
    turned,
  }).caption;

test("the screen page says which entry is showing, among those that apply now", () => {
  const text = statusText({ ...status, checkIn: undefined });
  assert.equal(text.showing, "Showing journeys (2/3)");
  assert.equal(text.title, "Also in the playlist, at other times: departures");
  assert.equal(text.canMove, true);
  assert.equal(
    statusText({ ...status, count: 1, position: 1, otherTimes: [], checkIn: undefined }).showing,
    "Showing journeys",
  );
  assert.equal(
    statusText({ ...status, count: 1, position: 1, otherTimes: [], checkIn: undefined }).canMove,
    false,
  );
});

test("with nothing applying, it says the default screen is showing", () => {
  const text = statusText({
    ...status,
    screen: "placeholder",
    index: -1,
    position: 0,
    count: 0,
    otherTimes: ["journeys"],
    checkIn: undefined,
  });
  assert.equal(
    text.showing,
    "Showing placeholder, the default: nothing in the playlist applies now",
  );
  assert.equal(text.canMove, false);
});

test("the preview is live once the device got the entry", () => {
  assert.equal(caption({ shown: 1, next: "2026-10-12T10:05:00Z" }), "Live preview:");
  // Still live when the device is overdue: it keeps showing what it got
  assert.equal(caption({ shown: 1, next: "2026-10-12T09:58:00Z" }), "Live preview:");
});

test("otherwise it says when the device will pick it up", () => {
  assert.equal(
    caption({ shown: 0, next: "2026-10-12T10:05:00Z" }),
    "Preview (will be applied at 12:05):",
  );
  assert.equal(
    caption({ shown: 0, next: "2026-10-13T06:05:00Z" }),
    "Preview (will be applied at 13 Oct 2026, 08:05):",
  );
  // Overdue, or no check-in since the server started
  assert.equal(
    caption({ shown: 0, next: "2026-10-12T09:58:00Z" }),
    "Preview (will be applied when device comes online):",
  );
  assert.equal(caption(undefined), "Preview (will be applied when device comes online):");
  // The same entry, but turned since: it still shows it the old way up
  assert.equal(
    caption({ shown: 1, next: "2026-10-12T10:05:00Z" }, true),
    "Preview (will be applied at 12:05):",
  );
});

test("a playlist can be chosen when there's another to switch to", () => {
  // Only its own playlist: nothing to choose
  assert.equal(playlistChoice({ playlist: "default", choices: ["default"] }), "");
  assert.equal(
    playlistChoice({ playlist: "travel", choices: ["default", "travel", "<maps>"] }),
    '<form method="post" action="/playlist"><p><label>Playlist <select name="name" id="playlist"><option value="default">default</option><option value="travel" selected>travel</option><option value="&#60;maps&#62;">&#60;maps&#62;</option></select></label> <noscript><button>Switch</button></noscript> <button formaction="/next-playlist">Next playlist</button> <button formaction="/home">Home</button></p></form>\n',
  );
  // Without a playlist of its own, it shows the default screen until one is chosen, even if there's only one
  const before = playlistChoice({ playlist: "default", choices: ["travel"] });
  assert.match(
    before,
    /<option value="" selected disabled>none \(default screen\)<\/option><option value="travel">travel<\/option>/,
  );
});

test("without a playlist of its own, Home can always go back to the default screen", () => {
  // Its only other playlist chosen: still the choice, for Home
  const after = playlistChoice({ playlist: "travel", choices: ["travel"] });
  assert.match(
    after,
    /<option value="" disabled>none \(default screen\)<\/option><option value="travel" selected>travel<\/option>/,
  );
  assert.match(after, /<button formaction="\/home">Home<\/button>/);
  // With its own, the "none" option isn't there, as nothing is ever unchosen
  assert.doesNotMatch(
    playlistChoice({ playlist: "travel", choices: ["default", "travel"] }),
    /none \(default screen\)/,
  );
});

test("Prev and Next are on the page even when there's nothing to move to, for a switch from another tab", () => {
  const html = screenPage("kitchen", { ...status, count: 1, position: 1, checkIn: undefined });
  assert.match(html, /<span id="moves" hidden>/);
});

test("the page has the device's buttons' moves: First, Prev, Next, and Refresh outside them", () => {
  const html = screenPage("kitchen", { ...status, checkIn: undefined });
  assert.match(
    html,
    /<span id="moves"><button formaction="\/first">First<\/button> <button formaction="\/previous">Prev<\/button> <button>Next<\/button><\/span> <button formaction="\/refresh">Refresh<\/button>/,
  );
});

test("the preview takes the shape of how the device hangs, which the page can turn either way", () => {
  const landscape = screenPage("kitchen", { ...status, checkIn: undefined });
  assert.match(landscape, /--w: 800; --h: 480;/);
  assert.match(landscape, /<img id="screen" width="800" height="480"/);
  assert.match(
    landscape,
    /<form method="post" action="\/rotate"><p><span id="orientation">landscape<\/span> /,
  );
  const portrait = screenPage("kitchen", { ...status, checkIn: undefined, rotation: 3 });
  assert.match(portrait, /--w: 480; --h: 800;/);
  assert.match(portrait, /<img id="screen" width="480" height="800"/);
  assert.match(portrait, /<span id="orientation">portrait, turned left<\/span>/);
  // Sent with each image too, as another tab may turn it
  assert.equal(
    statusText({ ...status, checkIn: undefined, rotation: 1 }).orientation,
    "portrait, turned right",
  );
  assert.match(portrait, /<button name="step" value="-1">Rotate left<\/button>/);
  assert.match(portrait, /<button name="step" value="1">Rotate right<\/button>/);
});

test("credits are linked under the preview, in a new tab, escaped", () => {
  const credits = [{ text: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" }];
  assert.equal(
    creditsHtml(credits),
    '<p id="credits" style="min-height: 1lh"><a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a></p>',
  );
  // Without any, still there, keeping its line
  assert.equal(creditsHtml([]), '<p id="credits" style="min-height: 1lh"></p>');
  // Without a url, plain text
  assert.equal(
    creditsHtml([{ text: "Landscape: 19.0 × 10.0 km at zoom 12.10" }]),
    '<p id="credits" style="min-height: 1lh">Landscape: 19.0 × 10.0 km at zoom 12.10</p>',
  );
  assert.equal(
    creditsHtml([{ text: "<b>", url: '"x' }]),
    '<p id="credits" style="min-height: 1lh"><a href="&#34;x" target="_blank">&#60;b&#62;</a></p>',
  );
});
