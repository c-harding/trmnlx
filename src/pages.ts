import { CREDITS_SCRIPT, creditsHtml } from "./credits.ts";
import { LOADING_MARK, loadingMarkCss } from "./loading-mark.ts";
import { DEFAULT_PLAYLIST } from "./playlists.ts";
import { ROTATION_NAMES, sizeFor, type Rotation } from "./rotation.ts";
import { version } from "./version.ts";

const escapeHtml = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(title)}</title>
${body}
</html>
`;

export const loginPage = ({ error }: { error: boolean }) =>
  page(
    "TRMNLx login",
    `<h1>TRMNLx</h1>
${error ? "<p>Wrong username or password.</p>\n" : ""}<form method="post" action="/login">
<p><label>Username <input name="username" autocomplete="username" required autofocus></label></p>
<p><label>Password <input type="password" name="password" autocomplete="current-password" required></label></p>
<p><button>Log in</button></p>
</form>`,
  );

/** The time, with the date if it isn't today (a device can be offline for days). */
function formatTime(date: Date, now: Date, timeZone: string) {
  const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone });
  return new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short",
    ...(day(date) !== day(now) && { dateStyle: "medium" }),
    timeZone,
  }).format(date);
}

/** Which playlist the device shows, where it is in it, and what it got at its last check-in. */
export interface PlaylistStatus {
  /** The playlist's name (`default` for the device's `playlist`), and those the page offers */
  playlist: string;
  choices: string[];
  /** The entry shown now: its screen, and its label if it has one ("map: Graz") */
  screen: string;
  /** Its entry's index in the playlist, or -1 for the default screen (no entry applies) */
  index: number;
  /** Its position (from 1) among the entries that apply now, and how many apply */
  position: number;
  count: number;
  /** The entries that don't apply now, named the same way */
  otherTimes: string[];
  /**
   * Its last check-in: the index of the entry it was sent (-1 for the default screen, undefined if
   * unknown), and when the next is expected; undefined if it has never checked in
   */
  checkIn: { shown: number | undefined; next: Date } | undefined;
  /** Which way up the device hangs, and whether it was turned since its last check-in (see rotation.ts) */
  rotation: Rotation;
  turned: boolean;
  now: Date;
  timeZone: string;
}

/**
 * The screen page's text about the playlist, as plain text: sent with the page, and again with
 * each /screen.png (X-Status), so the page keeps up when the device checks in or another tab
 * moves the playlist. The position counts the entries that apply now, which First, Prev and Next
 * move through, so it can change during the day; `title` names the others, as a tooltip. The caption
 * says whether the preview is live: whether the device got this entry at its last check-in (by
 * entry, not image: the preview is rendered fresh, so its data can be newer), or when it will.
 * `orientation` says which way up the device hangs, as another tab may have turned it.
 */
export function statusText({
  playlist,
  screen,
  index,
  position,
  count,
  otherTimes,
  checkIn,
  rotation,
  turned,
  now,
  timeZone,
}: PlaylistStatus) {
  const showing =
    index < 0
      ? `Showing ${screen}, the default: nothing in the playlist applies now`
      : count > 1
        ? `Showing ${screen} (${position}/${count})`
        : `Showing ${screen}`;
  const title = otherTimes.length
    ? `Also in the playlist, at other times: ${otherTimes.join(", ")}`
    : "";
  let caption = "Preview (will be applied when device comes online):";
  // The same entry, the same way up
  if (checkIn?.shown === index && !turned) caption = "Live preview:";
  // An overdue device: it's offline, or its battery is flat
  else if (checkIn && checkIn.next >= now)
    caption = `Preview (will be applied at ${formatTime(checkIn.next, now, timeZone)}):`;
  // First, Prev and Next only with something to move to
  return {
    playlist,
    showing,
    title,
    caption,
    canMove: index >= 0 && count > 1,
    orientation: ROTATION_NAMES[rotation],
  };
}

/**
 * The choice of playlist: when there's another to switch to, with Next playlist and Home as the
 * device's first button has them. A device without its own `playlist` shows the default screen
 * before one is chosen, and after Home, which isn't a choice of its own: a disabled "none" option,
 * there also while another playlist shows, so another tab's Home can select it.
 */
export function playlistChoice({
  playlist,
  choices,
}: Pick<PlaylistStatus, "playlist" | "choices">) {
  // Without its own, Home goes back to the default screen: somewhere else to go
  const own = choices.includes(DEFAULT_PLAYLIST);
  if (choices.length < (own ? 2 : 1)) return "";
  const offered = choices.includes(playlist);
  const none = own
    ? ""
    : `<option value=""${offered ? "" : " selected"} disabled>none (default screen)</option>`;
  const options = choices.map(
    (choice) =>
      `<option value="${escapeHtml(choice)}"${choice === playlist ? " selected" : ""}>${escapeHtml(choice)}</option>`,
  );
  return `<form method="post" action="/playlist"><p><label>Playlist <select name="name" id="playlist">${none}${options.join("")}</select></label> <noscript><button>Switch</button></noscript> <button formaction="/next-playlist">Next playlist</button> <button formaction="/home">Home</button></p></form>\n`;
}

/**
 * Turning the device left or right, for when it hangs another way up, and how it hangs now: the
 * preview shows the screen the right way up for that.
 */
export const rotationChoice = (rotation: Rotation) =>
  `<form method="post" action="/rotate"><p><span id="orientation">${escapeHtml(ROTATION_NAMES[rotation])}</span> <button name="step" value="-1">Rotate left</button> <button name="step" value="1">Rotate right</button></p></form>\n`;

export const screenPage = (name: string, status: PlaylistStatus) => {
  const { rotation } = status;
  const { showing, title, caption, canMove } = statusText(status);
  // The moves show when there's something to move to, which can change with the time and the
  // playlist; Refresh always
  const playlist = `<form method="post" action="/next"><p><span id="showing" title="${escapeHtml(title)}">${escapeHtml(showing)}</span> <span id="moves"${canMove ? "" : " hidden"}><button formaction="/first">First</button> <button formaction="/previous">Prev</button> <button>Next</button></span> <button formaction="/refresh">Refresh</button></p></form>`;
  // The preview the right way up: taller than wide on a device hung in portrait
  const { width, height } = sizeFor(rotation);
  return page(
    `TRMNLx: ${name}`,
    `${playlistChoice(status)}${playlist}
${rotationChoice(rotation)}<p id="caption">${escapeHtml(caption)}</p>
<style>
/* The page is a column as high as the window, its lines evenly spaced; the preview shrinks to the
   height the other lines leave */
html { height: 100%; }
body { height: 100%; margin: 0; padding: 8px; box-sizing: border-box; display: flex; flex-direction: column; gap: 1em; }
p { margin: 0; }
.preview-area { --w: ${width}; --h: ${height}; flex: 0 1 calc(min(var(--h) * 1px, (100vw - 18px) * var(--h) / var(--w)) + 2px); min-height: 0; container-type: size; }
/* At the bottom of the window, or of the page once it scrolls */
.footer { margin-top: auto; }
/* The preview fits that space, keeping its image's shape (--w × --h: 5:3, or 3:5 in portrait; from the device's rotation
   until the first image loads), shrunk and never enlarged (at most its image's size inside its
   border: the image's own shape is its content box's, so the border can't stretch it), white like the screen, its
   space kept while it loads; a click toggles its actual size, with the page
   scrolling. While the next image loads, it shows TRMNL's mark (see loading-mark.ts) */
#preview { display: grid; grid-template: 1fr / 1fr; width: min(var(--w) * 1px, 100cqw - 2px, (100cqh - 2px) * var(--w) / var(--h)); aspect-ratio: var(--w) / var(--h); box-sizing: content-box; border: 1px solid; background: #fff; cursor: zoom-in; }
#preview img { display: block; width: 100%; height: 100%; }
/* Before the first image (no src yet): nothing, rather than the browser's broken-image icon */
#preview img:not([src]) { visibility: hidden; }
body.actual-size { height: auto; min-height: 100%; }
body.actual-size .preview-area { flex: none; container-type: normal; }
body.actual-size #preview { width: calc(var(--w) * 1px); cursor: zoom-out; }
${loadingMarkCss("#preview")}
</style>
<div class="preview-area" id="preview-area"><div id="preview"><img id="screen" width="${width}" height="${height}" alt="Screen for ${escapeHtml(name)}">${LOADING_MARK}</div></div>
${creditsHtml([])}
<noscript><p><img src="/screen.png" width="${width}" height="${height}" alt="Screen for ${escapeHtml(name)}" style="max-width: 100%; height: auto"></p></noscript>
<form method="post" action="/logout" class="footer"><p>${version ? `Version <code>${escapeHtml(version)}</code> • ` : ""}Logged in as: <strong>${escapeHtml(name)}</strong> • <a href="/logs">Logs</a> <button>Log out</button></p></form>
<script>
// Fetches the screen, shows it, and fetches it again when its X-TTL (seconds) runs out, or soon
// after the device's expected check-in (X-Check-In, in ms) if that's sooner, to update the text
// from X-Status. An X-TTL of Infinity means the screen never changes: no further fetch then. It
// also fetches it whenever the device's state changes (/screen/events), e.g. at a button press.
const img = document.getElementById("screen");
const preview = document.getElementById("preview");
// Each image's shape, as the device may have been turned since the page loaded (e.g. in another tab)
img.addEventListener("load", () => {
  const area = document.getElementById("preview-area");
  area.style.setProperty("--w", img.naturalWidth);
  area.style.setProperty("--h", img.naturalHeight);
});
preview.addEventListener("click", () => document.body.classList.toggle("actual-size"));
// Choosing a playlist switches to it straight away (without JavaScript, the Switch button does)
const choice = document.getElementById("playlist");
choice?.addEventListener("change", () => choice.form.submit());
${CREDITS_SCRIPT}
// One fetch at a time: a change while one is under way brings one more after it
let timer;
let fetching = false;
let again = false;
async function refresh() {
  if (fetching) return void (again = true);
  fetching = true;
  clearTimeout(timer);
  let delay = 30;
  preview.classList.add("loading");
  try {
    const res = await fetch("/screen.png", { cache: "no-store" });
    if (res.status === 401) return location.assign("/login");
    if (res.ok) {
      // Its credits come with each image, as they can depend on what it shows
      showCredits(JSON.parse(decodeURIComponent(res.headers.get("X-Credits") ?? "%5B%5D")));
      const old = img.src;
      img.src = URL.createObjectURL(await res.blob());
      if (old) URL.revokeObjectURL(old);
      // Number(null) would be 0, so a missing header needs its own check
      const header = res.headers.get("X-TTL");
      const ttl = header === null ? NaN : Number(header);
      delay = Number.isNaN(ttl) ? 60 : Math.max(ttl, 1);
      const status = res.headers.get("X-Status");
      if (status) {
        const { playlist, showing, title, caption, canMove, orientation } = JSON.parse(decodeURIComponent(status));
        // Another tab may have switched it (to the default screen, not offered: the "none" option)
        if (choice) choice.value = [...choice.options].some((option) => option.value === playlist) ? playlist : "";
        document.getElementById("showing").textContent = showing;
        document.getElementById("showing").title = title;
        document.getElementById("moves").hidden = !canMove;
        document.getElementById("caption").textContent = caption;
        document.getElementById("orientation").textContent = orientation;
      }
      const untilCheckIn = (Number(res.headers.get("X-Check-In")) - Date.now()) / 1000 + 30;
      if (untilCheckIn > 0) delay = Math.min(delay, untilCheckIn);
    }
  } catch {
  } finally {
    preview.classList.remove("loading");
    fetching = false;
  }
  if (again) {
    again = false;
    return refresh();
  }
  // setTimeout treats delays beyond 2^31 - 1 ms (about 24.8 days), and Infinity, as 0
  if (Number.isFinite(delay)) timer = setTimeout(refresh, Math.min(delay * 1000, 2 ** 31 - 1));
}
refresh();
// On each change, and on reconnecting (after a deploy, say) for the changes missed meanwhile. It
// stops for good on an error response, e.g. a 401 once the session has ended: the fetches above
// then go to the login page.
const changes = new EventSource("/screen/events");
let connected = false;
changes.addEventListener("open", () => {
  if (connected) refresh();
  connected = true;
});
changes.addEventListener("message", refresh);
</script>`,
  );
};

/**
 * The device's live logs (see logs.ts): entries as they arrive from /logs/stream, newest at the
 * bottom, kept only while the page is open. "Autoscroll" (on after every load) keeps the newest in
 * view. Laid out like the dev server's playlist page: a breadcrumb back to the screen page and a bar
 * stay at the top, the entries scroll below.
 */
export const logsPage = (name: string) =>
  page(
    `TRMNLx logs: ${name}`,
    `<style>
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; padding: 0 8px; box-sizing: border-box; }
h1, #bar { flex: none; }
/* The breadcrumb's link in the text's colour, still underlined */
h1 a { color: inherit; }
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; margin: 0 0 16px; }
/* The connection's status, after the buttons, with a dot: green while live, amber while
   reconnecting, red once disconnected for good */
#status { color: GrayText; }
#status::before { content: "●"; margin-right: 0.4em; color: GrayText; }
#status.live::before { color: #1a7f37; }
#status.reconnecting::before { color: #d29922; }
#status.disconnected::before { color: #cf222e; }
#log { flex: 1; min-height: 0; overflow: auto; padding-bottom: 8px; }
#empty { margin: 0; }
table { border-collapse: collapse; font: 13px/1.4 ui-monospace, monospace; width: 100%; }
td { padding: 2px 8px 2px 0; vertical-align: top; }
td.time, td.level, td.source { white-space: nowrap; }
td.message { width: 100%; overflow-wrap: anywhere; }
.details { color: GrayText; }
tr.warn td.level { color: #b26b00; font-weight: bold; }
tr.error td.level, tr.fatal td.level { color: #c00; font-weight: bold; }
tr.debug { color: GrayText; }
/* Where entries are missing, while the page was disconnected */
tr.gap td { color: GrayText; font-style: italic; padding: 4px 0; }
#empty { color: GrayText; }
</style>
<h1><a href="/">TRMNLx: ${escapeHtml(name)}</a> › logs</h1>
<p id="bar"><label><input type="checkbox" id="autoscroll" checked> Autoscroll</label> <button id="clear">Clear</button> <span id="status">Connecting…</span></p>
<div id="log">
<p id="empty">Nothing yet: entries show here as they happen, from the device (after a failure) and from the server (each check-in). Nothing earlier is kept.</p>
<table><tbody id="entries"></tbody></table>
</div>
<script>
const entries = document.getElementById("entries");
const status = document.getElementById("status");
const autoscroll = document.getElementById("autoscroll");
const empty = document.getElementById("empty");
const log = document.getElementById("log");
const toEnd = () => (log.scrollTop = log.scrollHeight);
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "medium" });
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });
const cell = (className, text) => {
  const td = document.createElement("td");
  td.className = className;
  td.textContent = text;
  return td;
};
function append(row) {
  entries.append(row);
  empty.hidden = true;
  if (autoscroll.checked) toEnd();
}
function show(entry) {
  const row = document.createElement("tr");
  row.className = entry.level;
  const message = cell("message", entry.message);
  const details = Object.entries(entry.details ?? {}).map(([key, value]) => key + ": " + value).join(" · ");
  if (details) {
    const span = document.createElement("div");
    span.className = "details";
    span.textContent = details;
    message.append(span);
  }
  row.append(cell("time", time.format(entry.time)), cell("source", entry.source), cell("level", entry.level), message);
  append(row);
}
// A row where entries are missing: from when the connection was lost until it was back
function showGap(from, to) {
  const row = document.createElement("tr");
  row.className = "gap";
  const td = cell("message", "Disconnected " + clock.format(from) + "–" + clock.format(to) + ": entries in between are missing");
  td.colSpan = 4;
  row.append(td);
  append(row);
}
document.getElementById("clear").addEventListener("click", () => {
  entries.replaceChildren();
  empty.hidden = false;
});
autoscroll.addEventListener("change", () => {
  if (autoscroll.checked) toEnd();
});
// Reconnects by itself after a dropped connection (e.g. a server restart); entries from while it
// was away are lost, which a row in the list says
const source = new EventSource("/logs/stream");
let live = false;
let lostAt;
const setStatus = (state, text) => {
  status.className = state;
  status.textContent = text;
};
source.addEventListener("open", () => {
  setStatus("live", "Live");
  live = true;
  if (lostAt) showGap(lostAt, Date.now());
  lostAt = undefined;
});
source.addEventListener("message", (event) => show(JSON.parse(event.data)));
source.addEventListener("error", () => {
  if (live) lostAt = Date.now();
  live = false;
  // Closed for good (e.g. 401 after logging out elsewhere) rather than reconnecting
  if (source.readyState === EventSource.CLOSED) {
    setStatus("disconnected", "Disconnected: ");
    const link = document.createElement("a");
    link.href = "/logs";
    link.textContent = "reload";
    status.append(link);
  } else setStatus("reconnecting", "Reconnecting…");
});
</script>`,
  );
