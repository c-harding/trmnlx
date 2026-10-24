// Parts shared by the screens showing journeys (journeys, journey-panels). Not in src/screens/,
// where every file is built as a screen.
import type { JSXNode } from "satori/jsx";
import { allowedOnRoute, type Route, type Rule } from "../journey-routes.ts";
import {
  type Journey,
  type JourneyLeg,
  type JourneysResult,
  kindOfMode,
} from "../sources/transitous.ts";
import { formatTime } from "../time.ts";
import { ellipsis } from "./header.tsx";
import { type PixelSize, textSize } from "./type.ts";

// Digits of equal width (tabular figures), so times line up
const TABULAR = { fontVariantNumeric: "tabular-nums" } as const;

/** Font sizes (see type.ts) and spacing: "large" for a whole screen of journeys, "small" for a panel. */
const SIZES = {
  // `struck`: whether the departure → arrival line shows planned times struck through when they
  // differ (the rides always do); a narrow panel has no room for them
  // `direct`: the one line of a direct connection
  // `compact`: a connection with changes as one line per ride (as direct ones), so they're all short
  // (JourneyList's `compact` can ask for it anyway, e.g. in portrait)
  large: {
    times: 21,
    direct: 21,
    summary: 16,
    rides: 16,
    padding: 10,
    gap: 6,
    empty: 32,
    struck: true,
    compact: false,
  },
  small: {
    times: 21,
    direct: 16,
    summary: 16,
    rides: 16,
    padding: 6,
    gap: 3,
    empty: 21,
    struck: false,
    compact: true,
  },
} as const;
export type JourneySize = keyof typeof SIZES;

/** Whether another journey leaves no earlier, arrives no later and has no more changes (and isn't the same). */
const dominates = (other: Journey, journey: Journey) =>
  other !== journey &&
  other.departure >= journey.departure &&
  other.arrival <= journey.arrival &&
  other.changes <= journey.changes &&
  (other.departure > journey.departure ||
    other.arrival < journey.arrival ||
    other.changes < journey.changes);

/**
 * The journeys worth showing: only those the rules allow on the route (see journey-routes.ts), and
 * of those none that another one beats (leaves later or arrives earlier, with no more changes).
 * The rules come first, so a train that may not be used never hides one that may.
 */
function worthShowing(journeys: Journey[], route: Route, result: JourneysResult, rules: Rule[]) {
  const allowed = journeys.filter((journey) => allowedOnRoute(journey, route, result.stops, rules));
  return allowed.filter((journey) => !allowed.some((other) => dominates(other, journey)));
}

/** e.g. "2 h 05" or "13 mins" */
function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return minutes === 1 ? "1 min" : `${minutes} mins`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** The expected time, after the scheduled one struck through if they differ (as on the departures screen). */
function Time(props: { expected: number; planned: number; timeZone: string; struck?: boolean }) {
  const { expected, planned, timeZone, struck = true } = props;
  const shown = formatTime(new Date(expected), timeZone);
  const scheduled = formatTime(new Date(planned), timeZone);
  return (
    <>
      {struck && scheduled !== shown && (
        <span style={{ fontWeight: 400, textDecoration: "line-through", marginRight: "0.3em" }}>
          {scheduled}
        </span>
      )}
      {shown}
    </>
  );
}

/**
 * A ride's line as a small pill, like the departures screens' badges but with the whole label at one
 * size, as it's small already: black for trains (fully rounded for the S-Bahn), outlined for buses
 * and trams ("Bus 54"), which the departures screens write out rather than badge.
 */
function LineLabel({ leg, size }: { leg: JourneyLeg; size: PixelSize }) {
  const kind = kindOfMode(leg.mode);
  const outlined = kind === "bus" || kind === "tram";
  return (
    <span
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "center",
        ...textSize(size),
        fontWeight: 700,
        // A line high, less a pixel above and below, so pills on consecutive lines don't touch (an
        // outlined one has its border there instead); at least as wide as a short label's pill is
        // high, so "S5" is a pill rather than a circle
        lineHeight: 1,
        padding: outlined ? "0 4px" : "1px 5px",
        minWidth: 32,
        marginRight: 6,
        flexShrink: 0,
        borderRadius: kind === "s-bahn" ? 999 : 3,
        ...(outlined ? { border: "1px solid #000" } : { background: "#000", color: "#fff" }),
        textDecoration: leg.cancelled ? "line-through" : "none",
      }}
    >
      {leg.line}
    </span>
  );
}

/**
 * One ride: its line, departure → arrival, then where it goes (unless it's the last: the
 * destination is in the title), in the same order as RideRow.
 */
function Leg({
  leg,
  last,
  timeZone,
  size,
}: {
  leg: JourneyLeg;
  last: boolean;
  timeZone: string;
  size: PixelSize;
}) {
  const parts: JSXNode[] = [
    <LineLabel leg={leg} size={size} />,
    <Time expected={leg.departure} planned={leg.plannedDeparture} timeZone={timeZone} />,
  ];
  parts.push(<span style={{ margin: "0 0.3em" }}>→</span>);
  parts.push(<Time expected={leg.arrival} planned={leg.plannedArrival} timeZone={timeZone} />);
  if (!last) parts.push(<span style={{ marginLeft: "0.3em" }}>{leg.to}</span>);
  return (
    <span
      style={{
        display: "flex",
        alignItems: "baseline",
        marginRight: "0.8em",
        textDecoration: leg.cancelled ? "line-through" : "none",
      }}
    >
      {parts}
    </span>
  );
}

/**
 * One ride on one line: the line (see LineLabel), departure → arrival (planned times struck through if
 * they differ), then where to change (if given, cut off with "…" if long), and a duration on the
 * right (if given). A direct connection is one such line; a compact one is one per ride.
 */
function RideRow(props: {
  leg: JourneyLeg;
  timeZone: string;
  size: JourneySize;
  changeAt?: string;
  duration?: number;
}) {
  const { leg, timeZone, size, changeAt, duration } = props;
  const sizes = SIZES[size];
  // A row with a duration wraps when the ride's times leave no room for it: the duration moves to
  // the next line, still on the right (marginLeft: auto). A row with a station to change at has no
  // duration, and cuts the station off instead.
  const wraps = duration !== undefined;
  return (
    <div
      style={{
        display: "flex",
        flexWrap: wraps ? "wrap" : "nowrap",
        alignItems: "baseline",
        justifyContent: "space-between",
        ...textSize(sizes.direct),
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          ...(wraps ? { flexShrink: 0 } : { minWidth: 0 }),
          ...TABULAR,
        }}
      >
        {/* The line as small as the rides of a connection with changes, so the times stand out */}
        <LineLabel leg={leg} size={sizes.rides} />
        {/* Bold on a whole screen of journeys, like the times of one with changes */}
        <span
          style={{
            display: "flex",
            alignItems: "baseline",
            flexShrink: 0,
            fontWeight: sizes.compact ? 400 : 700,
          }}
        >
          <Time expected={leg.departure} planned={leg.plannedDeparture} timeZone={timeZone} />
          <span style={{ margin: "0 0.3em", fontWeight: 400 }}>→</span>
          <Time expected={leg.arrival} planned={leg.plannedArrival} timeZone={timeZone} />
        </span>
        {changeAt && (
          <div style={{ display: "flex", minWidth: 0, marginLeft: "0.4em", ...ellipsis }}>
            {changeAt}
          </div>
        )}
      </div>
      {duration !== undefined && (
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            marginLeft: "auto",
            paddingLeft: 8,
            whiteSpace: "nowrap",
            ...textSize(sizes.summary),
          }}
        >
          {formatDuration(duration)}
        </div>
      )}
    </div>
  );
}

/**
 * One connection: departure → arrival, duration and changes, then its rides; a direct one on one
 * line, and when `compact` one line per ride.
 */
function JourneyBlock({
  journey,
  timeZone,
  size,
  compact,
}: {
  journey: Journey;
  timeZone: string;
  size: JourneySize;
  compact: boolean;
}) {
  const sizes = SIZES[size];
  const first = journey.legs[0];
  const last = journey.legs.at(-1)!;
  const changes = journey.changes === 1 ? "1 change" : `${journey.changes} changes`;
  const block = {
    display: "flex",
    flexDirection: "column",
    // Full width and never shrunk, so one that doesn't fit wraps out of sight (see JourneyList)
    width: "100%",
    flexShrink: 0,
    boxSizing: "border-box",
    padding: `${sizes.padding}px 0`,
    borderBottom: "1px solid #000",
  } as const;
  // Direct, or compact: one line per ride, the duration on the last
  if (journey.legs.length === 1 || compact) {
    return (
      <div style={block}>
        {journey.legs.map((leg, i) => {
          const lastRide = i === journey.legs.length - 1;
          return (
            <RideRow
              leg={leg}
              timeZone={timeZone}
              size={size}
              changeAt={lastRide ? undefined : leg.to}
              duration={lastRide ? journey.arrival - journey.departure : undefined}
            />
          );
        })}
      </div>
    );
  }
  return (
    <div style={block}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            ...textSize(sizes.times),
            fontWeight: 700,
            ...TABULAR,
          }}
        >
          <Time
            expected={first.departure}
            planned={first.plannedDeparture}
            timeZone={timeZone}
            struck={sizes.struck}
          />
          <span style={{ margin: "0 0.3em", fontWeight: 400 }}>→</span>
          <Time
            expected={last.arrival}
            planned={last.plannedArrival}
            timeZone={timeZone}
            struck={sizes.struck}
          />
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            marginLeft: 8,
            whiteSpace: "nowrap",
            ...textSize(sizes.summary),
          }}
        >
          {`${formatDuration(journey.arrival - journey.departure)} · ${changes}`}
        </div>
      </div>
      {/* The rides, wrapping onto further lines if needed */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          ...textSize(sizes.rides),
          marginTop: sizes.gap,
          ...TABULAR,
        }}
      >
        {journey.legs.map((leg, i) => (
          <Leg
            leg={leg}
            last={i === journey.legs.length - 1}
            timeZone={timeZone}
            size={sizes.rides}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * As many of the next `count` connections as fit, in the space it's given (flex: 1). Connections
 * differ in height, so this is a column that wraps: one that doesn't fit below the others moves to
 * a second column, which is hidden off the right edge, so only whole connections are shown.
 */
export function JourneyList(props: {
  route: Route;
  /** The screen's rules, applied on every stretch before the route's own */
  rules: Rule[];
  result: JourneysResult;
  now: Date;
  count: number;
  timeZone: string;
  size: JourneySize;
  /** A connection with changes as one line per ride (default: as the size has it, see SIZES) */
  compact?: boolean;
}) {
  const { route, rules, result, now, count, timeZone, size } = props;
  const compact = props.compact ?? SIZES[size].compact;
  // The search is cached for a few minutes, so leave out journeys that have left since
  const upcoming = (result.journeys ?? []).filter((j) => j.departure >= now.getTime() - 30_000);
  const journeys = worthShowing(upcoming, route, result, rules).slice(0, count);
  if (journeys.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          ...textSize(SIZES[size].empty),
        }}
      >
        {/* "No connections" only on fresh data: older data that has run out says nothing about now */}
        {result.journeys && !result.error ? "No connections" : "Connections unavailable"}
      </div>
    );
  }
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexWrap: "wrap",
        alignContent: "flex-start",
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {journeys.map((journey, i) => (
        <JourneyBlock journey={journey} timeZone={timeZone} size={size} compact={compact} />
      ))}
    </div>
  );
}
