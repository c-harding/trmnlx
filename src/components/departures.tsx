// The parts of the departures screens (departures from Transitous, mvg-departures from MVG). Not in
// src/screens/, where every file is built as a screen.
import type { JSXNode } from "satori/jsx";
import { isPortraitSize, type ScreenSize } from "../define-screen.ts";
import type { Departure, DepartureKind } from "../departure.ts";
import { textWidth } from "../render.ts";
import type { Telemetry } from "../telemetry.ts";
import { formatTime } from "../time.ts";
import {
  BatteryAndClock,
  ellipsis,
  Header,
  HEADER_GAP,
  HEADER_HEIGHT,
  PADDING_X,
  PADDING_Y,
} from "./header.tsx";
import { textSize } from "./type.ts";

const ROW_HEIGHT = 38;
// A row with notes gets a second, smaller line under the destination
const NOTE_ROW_HEIGHT = 54;
// In portrait, a row with notes has three lines: the destination, the notes, then the times
const THREE_LINE_ROW_HEIGHT = 72;
// The space left for rows on a screen `height` high: fixed heights of everything around them
const rowsHeight = (height: number) => height - 2 * PADDING_Y - HEADER_HEIGHT - HEADER_GAP;
// The thicker line above pinned departures
const PINNED_RULE = 3;

// Line labels longer than this (e.g. "RJX 19977", "LUFTHANSA EXPRESS BUS") are set smaller and
// wrapped onto at most two lines, within LINE_MAX_WIDTH. Only one that takes two lines there (see
// labelLines) gets a row as tall as one with notes, so the others keep the usual height.
const LONG_LINE_LENGTH = 7;
export const LINE_MAX_WIDTH = 180;
// In portrait, where the row is narrower: "SCHIENENERSATZ" still on one line in a badge (beside a
// written-out "Bus", on two), "LUFTHANSA" / "EXPRESS BUS" on two
export const LINE_MAX_WIDTH_PORTRAIT = 150;
// In a label of more than 4 characters, a number after the letters ("RJ 1293", "NJ 40490") is set
// smaller, with a narrower space, so the letters keep the badge's size; only the letters count
// towards a long label
const LETTERS_AND_NUMBER = /^(\D*\D)\s+(\d+)$/;
const splitNumber = (line: string) =>
  line.length > 4
    ? (LETTERS_AND_NUMBER.exec(line)?.slice(1, 3) as [string, string] | undefined)
    : undefined;
const isLongLine = (line: string) => (splitNumber(line)?.[0] ?? line).length > LONG_LINE_LENGTH;
/**
 * How a row is laid out, worked out once per departure (see DepartureBoard): in portrait, whether its
 * time goes on a line of its own under its text (see timeFitsBeside), and whether its line label
 * takes two lines (see labelLines).
 */
interface RowLayout {
  timeBelow: boolean;
  twoLineLabel: boolean;
}

/**
 * A row's height. In portrait, the time goes beside the row's last line of text (its notes if it has any,
 * otherwise its destination) where it fits, otherwise on a line of its own under it (`timeBelow`),
 * so the destination and notes keep the row's width (see Row). A two-line label needs the height of
 * a row with notes.
 */
const rowHeight = (d: Departure, { timeBelow, twoLineLabel }: RowLayout) =>
  timeBelow && d.messages.length > 0
    ? THREE_LINE_ROW_HEIGHT
    : timeBelow || d.messages.length > 0 || twoLineLabel
      ? NOTE_ROW_HEIGHT
      : ROW_HEIGHT;

/**
 * How many lines a line label takes in a column `maxWidth` wide (see LineBadge): one, unless it's a
 * long one (set smaller, see isLongLine) that wraps there, word by word as the badge does, a word too
 * wide for a line breaking across lines; at most two, as the badge cuts off the rest with "…".
 */
export function labelLines({ line, kind }: Departure, maxWidth: number) {
  if (!isLongLine(line)) return 1;
  const prefix = PLAIN_PREFIXES[kind];
  // The text's room: beside a written-out "Bus" or "Tram", or inside a badge's padding
  const room = maxWidth - (prefix ? width21(prefix) + 6 : 16);
  const width16 = (text: string) => textWidth(text, "TRMNL16", 16, 700);
  let lines = 1;
  let used = 0;
  for (const word of line.split(/\s+/)) {
    const width = width16(word);
    const after = used === 0 ? width : used + width16(" ") + width;
    if (after <= room) {
      used = after;
      continue;
    }
    if (used > 0) lines++;
    lines += Math.ceil(width / room) - 1;
    used = width - (Math.ceil(width / room) - 1) * room;
  }
  return Math.min(lines, 2);
}

// The widths of a row's parts as drawn (see LineBadge and DepartureTime), to tell in portrait whether its
// time fits beside a line of text: the line's column at its widest for a long label
const width21 = (text: string, weight: 400 | 700 = 400) => textWidth(text, "TRMNL21", 21, weight);
function badgeWidth({ line, kind }: Departure) {
  if (isLongLine(line)) return LINE_MAX_WIDTH_PORTRAIT;
  const prefix = PLAIN_PREFIXES[kind];
  const label = prefix
    ? width21(prefix) + 6 + width21(line, 700)
    : Math.max(72, width21(line, 700) + 16);
  return Math.min(LINE_MAX_WIDTH_PORTRAIT, Math.max(100, label));
}
// A time's digits are tabular (see tabularTime), each as wide as a 0, measured as zeros
const zeros = (time: string) => time.replace(/\d/g, "0");
function timeWidth(d: Departure, timeZone: string) {
  const planned = formatTime(new Date(d.planned), timeZone);
  const expected = formatTime(new Date(d.time), timeZone);
  if (d.cancelled) return width21(zeros(planned));
  return (planned !== expected ? width21(zeros(planned)) + 10 : 0) + width21(zeros(expected), 700);
}
// Kept free beside a line judged to have room for the time, as the measured widths can fall a few
// pixels short of what's drawn
const FIT_MARGIN = 20;
/** In portrait, whether a row's time fits beside its notes, or without notes its destination. */
function timeFitsBeside(d: Departure, timeZone: string, width: number) {
  const room = width - FIT_MARGIN - badgeWidth(d) - 12 - 16 - timeWidth(d, timeZone);
  const notes = d.messages.join(" · ");
  return (notes ? textWidth(notes, "TRMNL16", 16) : width21(d.destination)) <= room;
}

// A departure in the list and a connection from the route search are the same if they share line
// and scheduled departure
const sameDeparture = (a: Departure, b: Departure) => a.line === b.line && a.planned === b.planned;

/**
 * A time ("18:56") with tabular figures, so times line up, but the colon at its own width: the
 * pixel fonts' tabular colon is as wide as a digit, which leaves gaps around it ("18 : 56").
 */
const tabularTime = (time: string) =>
  time
    .split(/(:)/)
    .map((part) => (
      <span style={{ fontVariantNumeric: part === ":" ? "normal" : "tabular-nums" }}>{part}</span>
    ));

/**
 * The departure time: "16:27" on time; the scheduled time struck through, then the expected one,
 * if delayed; just the scheduled time struck through (like the destination), if cancelled.
 */
function DepartureTime({ departure, timeZone }: { departure: Departure; timeZone: string }) {
  const planned = formatTime(new Date(departure.planned), timeZone);
  const expected = formatTime(new Date(departure.time), timeZone);
  const struck = (text: string, marginRight = 10) => (
    <span style={{ fontWeight: 400, textDecoration: "line-through", marginRight }}>
      {tabularTime(text)}
    </span>
  );
  if (departure.cancelled) return struck(planned, 0);
  if (planned !== expected)
    return (
      <>
        {struck(planned)}
        {tabularTime(expected)}
      </>
    );
  // A fragment rather than the array: a component's result must be one element
  return <>{tabularTime(expected)}</>;
}

// Buses and trams are written out ("Bus 54"), other lines get a badge; S-Bahn badges have fully
// rounded ends, as on Munich's signs (see DepartureKind). The column is at least 100 px wide either way, so destinations
// line up; a rare longer line (e.g. "Bus X200") pushes only its own destination along.
const PLAIN_PREFIXES: Partial<Record<DepartureKind, string>> = { bus: "Bus", tram: "Tram" };

function LineBadge({
  line,
  kind,
  maxWidth,
}: {
  line: string;
  kind: DepartureKind;
  /** The most it takes: LINE_MAX_WIDTH, or LINE_MAX_WIDTH_PORTRAIT */
  maxWidth: number;
}) {
  const prefix = PLAIN_PREFIXES[kind];
  const split = splitNumber(line);
  const label = split ? (
    <>
      {split[0]}
      <span style={{ ...textSize(16), marginLeft: "0.25em" }}>{split[1]}</span>
    </>
  ) : (
    line
  );
  const long = isLongLine(line);
  // Long labels wrap (a block of inline text), cut off with "…" after two lines
  const wrapping = long
    ? {
        display: "block",
        maxWidth,
        boxSizing: "border-box",
        ...textSize(16),
        lineHeight: 1.15,
        lineClamp: 2,
        overflow: "hidden",
        // Break inside a word only if it doesn't fit on a line by itself ("LUFTHANSA")
        wordBreak: "break-word",
      }
    : {};
  return (
    <div
      style={{
        display: "flex",
        minWidth: 100,
        maxWidth,
        flexShrink: 0,
        marginRight: 12,
      }}
    >
      {prefix ? (
        // The prefix stays beside the label, which wraps on its own in the remaining width
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            ...(long ? { width: maxWidth } : {}),
          }}
        >
          <span style={{ marginRight: 6, flexShrink: 0 }}>{prefix}</span>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              fontWeight: 700,
              ...wrapping,
              ...(long && { flex: 1, minWidth: 0 }),
            }}
          >
            {label}
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "baseline",
            // At least 72 px, wider for longer labels such as "RB 54"
            minWidth: 72,
            padding: "2px 8px",
            boxSizing: "border-box",
            borderRadius: kind === "s-bahn" ? 999 : 6,
            background: "#000",
            color: "#fff",
            fontWeight: 700,
            ...wrapping,
          }}
        >
          {label}
        </div>
      )}
    </div>
  );
}

// The next two departures' times, small and stacked, in a fixed-width column so they line up
const NEXT_WIDTH = 64;
// How much later than a departure the next ones on its line can be, to be shown beside it
const NEXT_WITHIN_MS = 12 * 60 * 60_000;

/** The next departures' times, small and stacked, in their column (see NEXT_WIDTH). */
function NextTimes({ next, timeZone }: { next: Departure[]; timeZone: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        width: NEXT_WIDTH,
        flexShrink: 0,
        ...textSize(16),
        lineHeight: 1.1,
      }}
    >
      {next.map((n) => (
        <div style={{ display: "flex" }}>{tabularTime(formatTime(new Date(n.time), timeZone))}</div>
      ))}
    </div>
  );
}

/**
 * A departure's row: its line, destination (with its notes under it), time, and in landscape the
 * next two on its line beside it. In portrait, there's no room for those, and the time goes beside the
 * last line of text or, with `timeBelow`, on a line of its own under it (see rowHeight).
 */
function Row({
  d,
  next,
  timeZone,
  portrait,
  layout,
}: {
  d: Departure;
  next: Departure[];
  timeZone: string;
  portrait: boolean;
  layout: RowLayout;
}) {
  const { timeBelow } = layout;
  const time = (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        flexShrink: 0,
        marginLeft: 16,
        fontWeight: 700,
      }}
    >
      <DepartureTime departure={d} timeZone={timeZone} />
    </div>
  );
  const destination = (
    <div
      style={{
        display: "flex",
        ...ellipsis,
        textDecoration: d.cancelled ? "line-through" : "none",
      }}
    >
      {d.destination}
    </div>
  );
  const notes = d.messages.length > 0 && (
    <div style={{ display: "flex", ...textSize(16), ...ellipsis }}>{d.messages.join(" · ")}</div>
  );
  // In portrait, a line of the row's text, the time at its end if `withTime`
  const line = (text: JSXNode, withTime: boolean) => (
    <div style={{ display: "flex", alignItems: "baseline" }}>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>{text}</div>
      {withTime && time}
    </div>
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: rowHeight(d, layout),
        borderBottom: "1px solid #000",
      }}
    >
      <LineBadge
        line={d.line}
        kind={d.kind}
        maxWidth={portrait ? LINE_MAX_WIDTH_PORTRAIT : LINE_MAX_WIDTH}
      />
      {portrait ? (
        // The destination, its notes and the time, each line the row's whole width
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          {line(destination, !notes && !timeBelow)}
          {notes && line(notes, !timeBelow)}
          {timeBelow && <div style={{ display: "flex", justifyContent: "flex-end" }}>{time}</div>}
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            {destination}
            {notes}
          </div>
          {time}
          {/* The next two departures on the same line in the same direction, at their actual times */}
          <NextTimes next={next} timeZone={timeZone} />
        </>
      )}
    </div>
  );
}

/**
 * A departures screen: the station, battery and clock, then as many departures as fit, each with
 * the next two on its line (not in portrait, see Row). `shown` are the departures to list (hidden ones already left out);
 * `pins` are connections that are always shown (one list per pin, earliest first), in the list if
 * they fit, otherwise at the bottom under a thicker line; they're matched against `all` (the
 * unfiltered departures), whose real-time data takes precedence. `fresh` says whether the data is
 * current, so an empty list means "No departures" rather than "Departures unavailable".
 */
export function DepartureBoard(props: {
  title: string;
  shown: Departure[];
  all: Departure[];
  pins: Departure[][];
  fresh: boolean;
  now: Date;
  timeZone: string;
  telemetry: Telemetry | undefined;
  /** The screen's size: in portrait, more rows fit */
  size: ScreenSize;
}) {
  const { title, shown, all, pins, fresh, now, timeZone, telemetry, size } = props;
  const portrait = isPortraitSize(size);
  // Each departure's row layout (see RowLayout), worked out once: it takes measuring
  const layouts = new Map<Departure, RowLayout>();
  const layoutOf = (d: Departure) => {
    let layout = layouts.get(d);
    if (!layout) {
      layout = {
        timeBelow: portrait && !timeFitsBeside(d, timeZone, size.width - 2 * PADDING_X),
        twoLineLabel: labelLines(d, portrait ? LINE_MAX_WIDTH_PORTRAIT : LINE_MAX_WIDTH) > 1,
      };
      layouts.set(d, layout);
    }
    return layout;
  };
  // The list, without hidden departures and those that have left
  const departures = shown.filter((d) => d.time >= now.getTime() - 30_000);

  // The next two departures on the same line and direction (same lineId), among those shown, within
  // NEXT_WITHIN_MS of this one (not tomorrow morning's after tonight's last); `time` is the actual
  // (real-time) departure
  const nextOf = (d: Departure) =>
    d.lineId
      ? departures
          .filter(
            (other) =>
              other.lineId === d.lineId &&
              other.time > d.time &&
              other.time - d.time <= NEXT_WITHIN_MS &&
              !other.cancelled,
          )
          .slice(0, 2)
      : [];

  // The pinned connections: for each target, the first of its direct connections that hasn't left.
  // A connection is replaced by its entry in the (unfiltered) departures list where there is one, as
  // the list's real-time data takes precedence: the route search can still count a train as delayed
  // that according to the list has already left.
  const pinned: Departure[] = [];
  for (const connections of pins) {
    const departure = connections
      .map((c) => all.find((d) => sameDeparture(d, c)) ?? c)
      .find((d) => d.time >= now.getTime() - 30_000 && !d.cancelled);
    if (departure && !pinned.some((p) => sameDeparture(p, departure))) pinned.push(departure);
  }
  pinned.sort((a, b) => a.time - b.time);

  // As many departures as fit (rows with notes are taller), leaving room at the bottom for pinned
  // departures that don't make it into the list. Fewer rows can push out another pinned departure,
  // so repeat until that settles.
  const fit = (height: number) => {
    const fitting: Departure[] = [];
    let used = 0;
    for (const d of departures) {
      used += rowHeight(d, layoutOf(d));
      if (used > height) break;
      fitting.push(d);
    }
    return fitting;
  };
  let rows = fit(rowsHeight(size.height));
  let extra: Departure[] = [];
  for (let i = 0; i < pinned.length; i++) {
    const missing = pinned.filter((p) => !rows.some((d) => sameDeparture(d, p)));
    if (missing.length === extra.length) break;
    extra = missing;
    const extraHeight = PINNED_RULE + extra.reduce((sum, d) => sum + rowHeight(d, layoutOf(d)), 0);
    rows = fit(rowsHeight(size.height) - extraHeight);
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        padding: `${PADDING_Y}px ${PADDING_X}px`,
        background: "#fff",
        color: "#000",
        ...textSize(21),
      }}
    >
      <Header title={title} titleSize={36}>
        <BatteryAndClock telemetry={telemetry} now={now} timeZone={timeZone} />
      </Header>

      {rows.length === 0 && extra.length === 0 ? (
        <div
          style={{
            display: "flex",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            ...textSize(32),
          }}
        >
          {/* "No departures" only on fresh data: older data that has run out says nothing about now */}
          {fresh ? "No departures" : "Departures unavailable"}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {rows.map((d, i) => (
            <Row
              d={d}
              next={nextOf(d)}
              timeZone={timeZone}
              portrait={portrait}
              layout={layoutOf(d)}
            />
          ))}
          {extra.length > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                borderTop: `${PINNED_RULE}px solid #000`,
              }}
            >
              {extra.map((d, i) => (
                <Row
                  d={d}
                  next={nextOf(d)}
                  timeZone={timeZone}
                  portrait={portrait}
                  layout={layoutOf(d)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
