import assert from "node:assert/strict";
import { test } from "node:test";
import journeys, { columnsFor } from "../src/screens/journeys.tsx";

test("landscape columns: equal widths, three as two stacked and the marked one alone", () => {
  assert.deepEqual(columnsFor(2, -1), [[0], [1]]);
  // Unmarked, or the last marked: as always, the last alone on the right
  assert.deepEqual(columnsFor(3, -1), [[0, 1], [2]]);
  assert.deepEqual(columnsFor(3, 2), [[0, 1], [2]]);
  // The first alone on the left; the middle one alone on the right, the others stacked in order
  assert.deepEqual(columnsFor(3, 0), [[0], [1, 2]]);
  assert.deepEqual(columnsFor(3, 1), [[0, 2], [1]]);
  // Four: two by two, a mark changes nothing
  assert.deepEqual(columnsFor(4, 1), [
    [0, 1],
    [2, 3],
  ]);
});

test('a route marked "+ " is read without the mark', () => {
  assert.equal(journeys.label({ routes: ["+ Giesing -> München Ost"] }), "Giesing → München Ost");
  assert.equal(
    journeys.label({ routes: ["Giesing -> München Ost", "+Giesing -> München Hbf"] }),
    "Giesing → München Ost (+1)",
  );
});
