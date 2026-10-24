import assert from "node:assert/strict";
import { test } from "node:test";
import {
  labelLines,
  LINE_MAX_WIDTH,
  LINE_MAX_WIDTH_PORTRAIT,
} from "../src/components/departures.tsx";
import type { Departure, DepartureKind } from "../src/departure.ts";

const departure = (line: string, kind: DepartureKind): Departure => ({
  line,
  type: "",
  kind,
  lineId: "",
  destination: "",
  time: 0,
  planned: 0,
  cancelled: false,
  messages: [],
});

// As Satori draws them in LineBadge (checked against its SVG): one line, or wrapped onto two
test("a line label's lines: in a badge, or beside a written-out Bus, in both orientations", () => {
  const lines = (line: string, kind: DepartureKind) => [
    labelLines(departure(line, kind), LINE_MAX_WIDTH),
    labelLines(departure(line, kind), LINE_MAX_WIDTH_PORTRAIT),
  ];
  // Short labels aren't wrapped
  assert.deepEqual(lines("REX", "other"), [1, 1]);
  assert.deepEqual(lines("RJX 19977", "other"), [1, 1]);
  // Narrower in portrait
  assert.deepEqual(lines("SCHIENENERSATZ", "other"), [1, 1]);
  assert.deepEqual(lines("SCHIENENERSATZ", "bus"), [1, 2]);
  // A word too wide for a line breaks across lines
  assert.deepEqual(lines("SCHIENENERSATZVERKEHR", "other"), [2, 2]);
  assert.deepEqual(lines("LUFTHANSA EXPRESS BUS", "other"), [2, 2]);
  assert.deepEqual(lines("ALPEN SHUTTLE EXPRESS LINIE", "other"), [2, 2]);
});
