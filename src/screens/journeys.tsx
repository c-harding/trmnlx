// The next connections on one to four routes (see journey-routes.ts for how they're written): one
// route fills the screen; more go in panels, side by side (see columnsFor), or in portrait one under the
// other. A route written with "+ " before it gets more room (see MARK).
import type { JSXNode } from "satori/jsx";
import { BatteryAndClock, ellipsis, Header, PADDING_X, PADDING_Y } from "../components/header.tsx";
import { JourneyList } from "../components/journeys.tsx";
import { textSize } from "../components/type.ts";
import { defineScreen, isPortraitSize } from "../define-screen.ts";
import { parseRoute, parseRules, routeTitle, type Route, type Rule } from "../journey-routes.ts";
import { loadJourneys, TRANSITOUS_CREDITS, type JourneysResult } from "../sources/transitous.ts";
import { untilNextMinute } from "../time.ts";

// Before a route: it gets more room, twice as high as the others in portrait, a column of its own in
// landscape with three routes (see columnsFor). Not "*", which YAML reads as an alias
const MARK = /^\+\s*/;

/**
 * The routes that parse, at most MAX_ROUTES of them (the rest are ignored), and whether each is
 * marked (see MARK): only the first marked one is. What's left out goes in `problems` if given.
 */
function validRoutes(texts: string[], problems: string[] = []) {
  let marked = false;
  const routes = texts
    .map((text) => {
      const large = MARK.test(text);
      const route = parseRoute(text.replace(MARK, ""), problems);
      return route && { route, large };
    })
    .filter((route) => route !== undefined)
    .map(({ route, large }) => {
      if (large && marked)
        problems.push(`only one route can have more room, not ${routeTitle(route.stops)} too`);
      const first = large && !marked;
      marked ||= large;
      return { route, large: first };
    });
  if (routes.length > MAX_ROUTES)
    problems.push(`showing only the first ${MAX_ROUTES} of ${routes.length} routes`);
  return routes.slice(0, MAX_ROUTES);
}

const RULE = "2px solid #000";

const MAX_ROUTES = 4;

/**
 * In landscape, which routes go in which column, top to bottom, the columns always as wide as each
 * other: two side by side; three as two stacked and one alone, the marked one (see MARK; the last
 * if none is): on the left if it's the first route, otherwise on the right, the others stacked in
 * their order; four as two by two.
 */
export function columnsFor(count: number, marked: number): number[][] {
  if (count === 2) return [[0], [1]];
  if (count === 4)
    return [
      [0, 1],
      [2, 3],
    ];
  const alone = marked < 0 ? 2 : marked;
  const others = [0, 1, 2].filter((i) => i !== alone);
  return alone === 0 ? [[alone], others] : [others, [alone]];
}

function Panel(props: {
  title: string;
  route: Route;
  rules: Rule[];
  result: JourneysResult;
  now: Date;
  count: number;
  timeZone: string;
  /** Its share of its column's height, against the others' */
  grow: number;
}) {
  const { title, route, rules, result, now, count, timeZone, grow } = props;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: grow, minHeight: 0 }}>
      <div
        style={{
          display: "flex",
          ...textSize(21),
          fontWeight: 700,
          paddingBottom: 4,
          borderBottom: "1px solid #000",
          ...ellipsis,
        }}
      >
        {title}
      </div>
      <JourneyList
        route={route}
        rules={rules}
        result={result}
        now={now}
        count={count}
        timeZone={timeZone}
        size="small"
      />
    </div>
  );
}

export default defineScreen({
  inputs: {
    // One route per line (see journey-routes.ts), up to four, placed column by column (see
    // columnsFor), or in portrait one under the other; "+ " before one gives it more room (see MARK)
    routes: {
      type: "list",
      default: ["München Hbf -> Berlin Ost"],
    },
    // Which transport counts on every route, before each stretch's own rules (see journey-routes.ts):
    // no long-distance trains or coaches, as with a Deutschlandticket
    rules: { type: "string", default: "deny:longdistance" },
    // At most this many per route, as many as fit
    count: { type: "int", default: 8 },
  },

  // Only black and white, as on the other screens that change every minute
  colors: 2,

  credits: TRANSITOUS_CREDITS,

  // In the browser's lists: the first route, and how many more, e.g. "Marienplatz → München Ost (+2)"
  label: ({ inputs }) => {
    const [first, ...more] = validRoutes(inputs.routes);
    return first && routeTitle(first.route.stops) + (more.length ? ` (+${more.length})` : "");
  },

  // Given when devices.yaml is read: the routes and rules that are left out, and why
  problems: ({ inputs }) => {
    const problems: string[] = [];
    validRoutes(inputs.routes, problems);
    parseRules(inputs.rules, "the screen's rules", problems);
    return problems;
  },

  dependencies: {
    // One journey search per route
    journeys: [
      loadJourneys,
      ({ inputs }) =>
        validRoutes(inputs.routes).map(({ route: { stops } }) => ({
          from: stops[0].name,
          to: stops.at(-1)!.name,
          via: stops.slice(1, -1).map((stop) => stop.name),
        })),
    ],
  },

  prepare: ({ inputs, dependencies: { journeys } }) => ({
    // Each route with its journeys, in the order of the input
    routes: validRoutes(inputs.routes).map(({ route, large }, i) => ({
      route,
      large,
      result: journeys[i],
    })),
    rules: parseRules(inputs.rules, "the screen's rules"),
  }),

  /** Valid until the clock changes. */
  ttl: ({ now }) => untilNextMinute(now),

  view({ device, size, inputs, now, telemetry, data }) {
    const { timeZone } = device;
    const routes = data.routes;
    // In portrait: compact connections (one line per ride), and the panels one under the other
    const portrait = isPortraitSize(size);

    const page = (header: string, body: JSXNode) => (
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
        <Header title={header}>
          <BatteryAndClock telemetry={telemetry} now={now} timeZone={timeZone} />
        </Header>
        {body}
      </div>
    );

    // One route: the route in the header, and full-size connections
    if (routes.length <= 1) {
      const only = routes[0];
      return page(
        only ? routeTitle(only.route.stops) : "Connections",
        only ? (
          <JourneyList
            route={only.route}
            rules={data.rules}
            result={only.result}
            now={now}
            count={inputs.count}
            timeZone={timeZone}
            size="large"
            compact={portrait}
          />
        ) : (
          <div
            style={{
              display: "flex",
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              ...textSize(32),
            }}
          >
            No routes
          </div>
        ),
      );
    }

    // When all routes start at the same stop, it goes in the header and the panels name the rest
    const start = routes[0].route.stops[0].name;
    const sameStart = routes.every(({ route }) => route.stops[0].name === start);
    const panel = (i: number) => {
      const { route, result, large } = routes[i];
      const title = sameStart ? `→ ${routeTitle(route.stops.slice(1))}` : routeTitle(route.stops);
      return (
        <Panel
          title={title}
          route={route}
          rules={data.rules}
          result={result}
          now={now}
          count={inputs.count}
          timeZone={timeZone}
          // In portrait, the marked route twice as high as the others (see MARK)
          grow={portrait && large ? 2 : 1}
        />
      );
    };
    // A column of panels, a rule between them: on the left (a rule on its right), on the right, or
    // in portrait the only one
    const column = (indexes: number[], side: "left" | "right" | "only") => (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minWidth: 0,
          ...(side === "left"
            ? { paddingRight: 14, borderRight: RULE }
            : side === "right"
              ? { paddingLeft: 14 }
              : {}),
        }}
      >
        {indexes.flatMap((index, i) => [
          ...(i > 0
            ? [<div style={{ display: "flex", borderTop: RULE, marginTop: 6, paddingTop: 6 }} />]
            : []),
          panel(index),
        ])}
      </div>
    );

    return page(
      sameStart ? start : "Connections",
      <div style={{ display: "flex", flex: 1, minHeight: 0, marginTop: 4 }}>
        {portrait
          ? column(
              routes.map((_route, i) => i),
              "only",
            )
          : columnsFor(
              routes.length,
              routes.findIndex(({ large }) => large),
            ).map((indexes, i) => column(indexes, i === 0 ? "left" : "right"))}
      </div>,
    );
  },
});
