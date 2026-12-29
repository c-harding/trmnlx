import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import { streamScreenChanges } from "../src/screen-events.ts";
import { stateChanged, watchState } from "../src/state-file.ts";

const device = (username: string) => ({ username, mac: "AA:00:00:00:00:F1" });

test("state changes go to the device's watchers only, until they stop", () => {
  let seen = 0;
  const stop = watchState(device("kitchen"), () => seen++);
  stateChanged(device("kitchen"), "playlist", () => ({}));
  stateChanged(device("hallway"), "playlist", () => ({}));
  stop();
  stateChanged(device("kitchen"), "playlist", () => ({}));
  assert.equal(seen, 1);
});

test("the stream sends one event for changes made together", async () => {
  const app = express();
  app.get("/events", (req, res) => streamScreenChanges(device("study"), req, res, 20));
  const server = app.listen(0);
  try {
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/events`, {
      signal: controller.signal,
    });
    assert.match(res.headers.get("content-type") ?? "", /^text\/event-stream/);
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = (await reader.read()).value ?? "";
    assert.match(text, /^: connected/);
    // E.g. a check-in's telemetry and the button press it brought
    stateChanged(device("study"), "telemetry", () => ({}));
    stateChanged(device("study"), "playlist", () => ({}));
    while (!text.includes("data: changed\n\n")) text += (await reader.read()).value ?? "";
    // Then another change, alone: everything before its event is the first one's and pings
    stateChanged(device("study"), "rotation", () => ({}));
    const first = text.indexOf("data: ");
    while (text.indexOf("data: ", first + 1) < 0) text += (await reader.read()).value ?? "";
    assert.equal(text.match(/data: changed/g)?.length, 2);
    controller.abort();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
