// Server-Sent Events to a browser: the device's logs (see logs.ts), and the screen page's changes
// (see screen-events.ts)
import type { Request, Response } from "express";

// A comment line this often, as Cloudflare closes connections that stay silent for about 100 s
const PING_MS = 30_000;

/**
 * Streams events to a browser from now until it disconnects (its EventSource reconnects by
 * itself): `watch` gets a function sending one event's data, and returns one that stops watching.
 */
export function eventStream(
  req: Request,
  res: Response,
  watch: (send: (data: string) => void) => () => void,
  pingMs = PING_MS,
) {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    // So a proxy passes each event on straight away
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  // Something to read straight away, so the page knows it's connected
  res.write(": connected\n\n");
  let closed = false;
  const stop = watch((data) => {
    if (!closed) res.write(`data: ${data}\n\n`);
  });
  const ping = setInterval(() => res.write(": ping\n\n"), pingMs);
  req.on("close", () => {
    closed = true;
    stop();
    clearInterval(ping);
  });
}
