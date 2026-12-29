// Tells the screen page when to fetch the device's screen again: whenever its state changes, e.g. at
// a button press, a check-in, or another tab's Next or Rotate
import type { Request, Response } from "express";
import { eventStream } from "./event-stream.ts";
import { watchState, type StateDevice } from "./state-file.ts";

/**
 * Streams an event ("changed") to a browser at each change to the device's state, as Server-Sent
 * Events, from now until it disconnects. Changes made together, e.g. a check-in's telemetry and
 * the button press it brought, send one event.
 */
export function streamScreenChanges(
  device: StateDevice,
  req: Request,
  res: Response,
  pingMs?: number,
) {
  eventStream(
    req,
    res,
    (send) => {
      let queued = false;
      return watchState(device, () => {
        if (queued) return;
        queued = true;
        setImmediate(() => {
          queued = false;
          send("changed");
        });
      });
    },
    pingMs,
  );
}
