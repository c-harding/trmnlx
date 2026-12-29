import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler } from "express";
import {
  checkOnly,
  devices,
  findDeviceByUsername,
  serverDomain,
  setupEnabled,
  stravaApp,
  type Device,
} from "./config.ts";
import { REFRESH_FALLBACK_TTL, refreshData } from "./button-press.ts";
import { deviceApi } from "./device-api.ts";
import { serverLog, streamLogs } from "./logs.ts";
import { loginPage, logsPage, screenPage, statusText, type PlaylistStatus } from "./pages.ts";
import {
  activePlaylist,
  choosePlaylist,
  currentEntry,
  goHome,
  lastCheckIn,
  moveOn,
  moveToFirst,
  nextPlaylist,
} from "./device-state.ts";
import type { MapView } from "./map-drawing.ts";
import type { PlaylistEntry } from "./playlists.ts";
import { rotate, rotationOf, turnedSinceCheckIn } from "./rotation.ts";
import {
  renderDeviceScreen,
  screens,
  screenSize,
  warmAtWindowChanges,
  warmDeviceScreens,
} from "./screen.ts";
import { streamScreenChanges } from "./screen-events.ts";
import { loadMap, removeUnusedMaps } from "./sources/map.ts";
import { configureStrava, savedTokenStore, stravaRoutes } from "./sources/strava.ts";
import { checkLogin, endSession, sessionDevice, startSession } from "./session.ts";
import { flushState, persistTo, savedState, stateChanged } from "./state-file.ts";

const port = Number(process.env.SERVER_PORT ?? 7777);

// Loading the config (on import) has checked it, and would have stopped here if it were wrong
if (checkOnly) {
  console.log(`Config OK: ${devices.length} device(s)`);
  process.exit(0);
}

// Next to server.js: a Docker volume on the server (see docker-compose.yml)
persistTo(new URL("./state/", import.meta.url));

// Strava's tokens, per device, in its state file (see sources/strava.ts)
configureStrava(
  stravaApp,
  savedTokenStore(
    (account) => {
      const device = findDeviceByUsername(account);
      return device && savedState(device, "strava");
    },
    (account, tokens) => {
      const device = findDeviceByUsername(account);
      if (device) stateChanged(device, "strava", () => tokens);
    },
  ),
);

// Saved maps of views no longer in devices.yaml, or drawn in an older style, take up space for nothing.
// The views in use: what every entry's of every playlist (and default screen's) render would ask the
// map source for, in landscape and portrait (the screen page can turn a device either way)
const mapViews = devices.flatMap((device) =>
  [...device.playlists.flatMap((playlist) => playlist.entries), device.defaultScreen].flatMap(
    (entry) =>
      ([0, 1] as const).flatMap((rotation) =>
        screens[entry.screen]
          .calls({
            device,
            size: screenSize(screens[entry.screen], rotation),
            now: new Date(),
            telemetry: undefined,
            inputs: entry.inputs,
          })
          .filter((call) => call.source === loadMap)
          .map((call) => call.params as MapView),
      ),
  ),
);
removeUnusedMaps(mapViews).catch((error) => console.error("Removing unused maps failed:", error));

// What each device can show next, so the first switch after a deploy needn't wait for slow data,
// and again whenever its `when` windows change that
for (const device of devices) {
  warmDeviceScreens(device);
  warmAtWindowChanges(device);
}

const app = express();
app.disable("x-powered-by");
// Caddy on the host sets X-Forwarded-Proto, so req.secure reflects HTTPS. Requests arrive from
// Docker's bridge network rather than loopback, so trust any proxy: the port is only published on
// 127.0.0.1, so nothing else can reach the server to fake these headers.
app.set("trust proxy", true);
app.use(deviceApi);
app.use(cookieParser());

app.get("/", (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.redirect(303, "/login");
  res.type("html").send(screenPage(device.username, playlistStatus(device)));
});

/** An entry as the page names it: its screen, and its label if it has one, e.g. "map: Graz". */
function entryName({ screen, inputs }: PlaylistEntry) {
  const label = screens[screen].label(inputs);
  return label ? `${screen}: ${label}` : screen;
}

function playlistStatus(device: Device): PlaylistStatus {
  const { entry, index, applying } = currentEntry(device);
  const checkIn = lastCheckIn(device);
  const playlist = activePlaylist(device);
  return {
    playlist: playlist.name,
    choices: device.playlists.filter((p) => p.offered).map((p) => p.name),
    screen: entryName(entry),
    index,
    position: applying.indexOf(index) + 1,
    count: applying.length,
    otherTimes: [
      ...new Set(playlist.entries.filter((_entry, i) => !applying.includes(i)).map(entryName)),
    ],
    checkIn,
    rotation: rotationOf(device),
    turned: turnedSinceCheckIn(device),
    now: new Date(),
    timeZone: device.timeZone,
  };
}

// Move the device's playlist as its buttons do (see button-press.ts); the device shows it from its
// next check-in. Those that switch playlists also watch the new one's `when` windows.
for (const [path, move, switches] of [
  ["/next", (device: Device) => moveOn(device, 1), false],
  ["/previous", (device: Device) => moveOn(device, -1), false],
  ["/first", (device: Device) => moveToFirst(device), false],
  ["/next-playlist", (device: Device) => nextPlaylist(device), true],
  ["/home", (device: Device) => goHome(device), true],
] as const) {
  app.post(path, (req, res) => {
    const device = sessionDevice(req);
    if (!device) return res.redirect(303, "/login");
    move(device);
    warmDeviceScreens(device);
    if (switches) warmAtWindowChanges(device);
    res.redirect(303, "/");
  });
}

// Devices whose last Refresh took too long, by MAC: their preview asks again soon, once
const refreshesPending = new Set<string>();

// Load the current entry's data again, as "refresh now" on the device's third button does: the page
// and the device's next check-in show it. A failure goes to the device's logs, and back to the page.
app.post("/refresh", async (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.redirect(303, "/login");
  const result = await refreshData(() => renderDeviceScreen(device));
  if ("error" in result) serverLog(device, "error", `Refresh failed: ${result.error.message}`);
  else if (result.timedOut) refreshesPending.add(device.mac);
  res.redirect(303, "/");
});

// Turn the device a quarter turn, left (step -1) or right (1), for when it's hung another way up;
// the device shows it from its next check-in
app.post("/rotate", express.urlencoded({ extended: false, limit: "4kb" }), (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.redirect(303, "/login");
  const step = Number(req.body?.step);
  if (step === 1 || step === -1) {
    rotate(device, step);
    // Maps, for one, are drawn at the new size
    warmDeviceScreens(device);
  }
  res.redirect(303, "/");
});

// Switch the device to another of its playlists; the device shows it from its next check-in
app.post("/playlist", express.urlencoded({ extended: false, limit: "4kb" }), (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.redirect(303, "/login");
  const { name } = req.body ?? {};
  if (typeof name === "string") {
    choosePlaylist(device, name);
    warmDeviceScreens(device);
    // Its `when` windows are another playlist's
    warmAtWindowChanges(device);
  }
  res.redirect(303, "/");
});

app.get("/screen.png", async (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.status(401).type("text").send("Not logged in\n");
  // Before rendering, so the screens one press away load while this one renders
  warmDeviceScreens(device);
  // Before rendering too, so it describes the same entry even if another request moves on meanwhile
  const status = playlistStatus(device);
  // The right way up, as someone in front of the device sees it
  const rendered = await renderDeviceScreen(device, { upright: true });
  const { png, credits } = rendered;
  // After a Refresh that took too long, the new data has likely loaded by then
  const ttl = refreshesPending.delete(device.mac)
    ? Math.min(rendered.ttl, REFRESH_FALLBACK_TTL)
    : rendered.ttl;
  // X-TTL tells the page's script when to fetch the next image; X-Status and X-Check-In keep its
  // text up to date (URI-encoded, as header values can't take all of Unicode)
  res
    .type("png")
    .set({
      "Cache-Control": "no-store",
      "X-TTL": String(ttl),
      "X-Status": encodeURIComponent(JSON.stringify(statusText(status))),
      "X-Check-In": String(status.checkIn?.next.getTime() ?? ""),
      // What this image shows may need crediting (see credits.ts)
      "X-Credits": encodeURIComponent(JSON.stringify(credits)),
    })
    .send(png);
});

// When the page should fetch /screen.png again (see screen-events.ts)
app.get("/screen/events", (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.status(401).type("text").send("Not logged in\n");
  streamScreenChanges(device, req, res);
});

// The logged-in user's device's logs, live (see logs.ts)
app.get("/logs", (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.redirect(303, "/login");
  res.type("html").send(logsPage(device.username));
});

app.get("/logs/stream", (req, res) => {
  const device = sessionDevice(req);
  if (!device) return res.status(401).type("text").send("Not logged in\n");
  streamLogs(device, req, res);
});

// Connecting Strava, for the logged-in user's device
stravaRoutes(app, (req) => sessionDevice(req)?.username);

app.get("/login", (req, res) => {
  if (sessionDevice(req)) return res.redirect(303, "/");
  res.type("html").send(loginPage({ error: "error" in req.query }));
});

app.post("/login", express.urlencoded({ extended: false, limit: "4kb" }), (req, res) => {
  const { username, password } = req.body ?? {};
  // Repeated form fields arrive as arrays, so only plain strings count as a login attempt
  const device =
    typeof username === "string" && typeof password === "string" && checkLogin(username, password);
  if (!device) return res.redirect(303, "/login?error");
  startSession(req, res, device);
  res.redirect(303, "/");
});

app.post("/logout", (req, res) => {
  endSession(req, res);
  res.redirect(303, "/login");
});

app.use(((err, req, res, next) => {
  // Client errors (e.g. 413 from body parsing) come with a status and need no stack trace
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  if (res.headersSent) return next(err);
  res
    .status(status)
    .type("text")
    .send(status === 500 ? "Internal error\n" : `${err.message}\n`);
}) satisfies ErrorRequestHandler);

const server = app.listen(port, () => {
  console.log(`Listening on port ${port}`);
  if (!serverDomain)
    console.warn("SERVER_DOMAIN is not set: image URLs are built from each request's Host header");
  if (setupEnabled)
    console.warn(
      "SETUP_ENABLED=1: /api/setup hands out tokens to any listed MAC. Turn it off after pairing.",
    );
});

// docker stop sends SIGTERM (node as PID 1 would otherwise ignore it until killed): end open
// requests, save pending state and stop
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
    flushState();
    process.exit(0);
  });
}
