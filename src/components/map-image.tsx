// What the street map and the contour map share: their view from the inputs, and the drawn map
// edge to edge under the header. Not in src/screens/, where every file is built as a screen.
import type { Credit, ScreenSize } from "../define-screen.ts";
import { projection, spanPoints, zoomShowing, type MapView } from "../map-drawing.ts";
import { HEADER_HEIGHT_WITHOUT_RULE, PADDING_Y } from "./header.tsx";
import { textSize } from "./type.ts";

/** A map screen's inputs for where it shows. */
export interface MapFrame {
  lat: number;
  lon: number;
  /** As on web maps; 0: not given */
  zoom: number;
  /** At least this far across and down (km), centred on the place; 0: not given */
  widthKm: number;
  heightKm: number;
}

/**
 * A map screen's view at a screen size: the map edge to edge under the header (without its rule),
 * at the lowest of the zooms its inputs ask for: `zoom`, and the highest that still shows the
 * points `widthKm` / 2 west and east of the place and `heightKm` / 2 north and south of it (see
 * spanPoints), so the same entry shows at least that much either way up. With none of them,
 * `defaultZoom`. A span's zoom is rounded down to a hundredth, so the same inputs always give the
 * same view (and its saved map) and its points stay in frame; a given zoom is kept as it is (e.g.
 * 5.001, for zoom 6's more detailed tiles: see tileZoom).
 */
export function mapViewFor(frame: MapFrame, size: ScreenSize, defaultZoom: number): MapView {
  const lat = Math.min(85, Math.max(-85, frame.lat));
  const width = size.width;
  const height = size.height - PADDING_Y - HEADER_HEIGHT_WITHOUT_RULE;
  const spanZoom =
    Math.floor(
      zoomShowing(
        lat,
        frame.lon,
        width,
        height,
        spanPoints(lat, frame.lon, frame.widthKm, frame.heightKm),
      ) * 100,
    ) / 100;
  const asked = Math.min(frame.zoom > 0 ? frame.zoom : Infinity, spanZoom);
  const zoom = Math.min(20, Math.max(1, asked === Infinity ? defaultZoom : asked));
  return { lat, lon: frame.lon, zoom, width, height };
}

/**
 * The lines of longitude through the points `widthKm` / 2 west and east of the place and of
 * latitude through those `heightKm` / 2 north and south (see spanPoints), solid black across the
 * map: for checking, in the dev server, that a span is in frame.
 */
function SpanGuides({ view, frame }: { view: MapView; frame: MapFrame }) {
  const { toPixel, toLatLon } = projection(view);
  // What the map reaches, from its corners and edges' middles, and a little more
  const reached = [0, view.width / 2, view.width].flatMap((x) =>
    [0, view.height / 2, view.height].map((y) => toLatLon(x, y)),
  );
  const lats = reached.map((p) => p.lat);
  const lons = reached.map((p) => p.lon);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const [west, east] = [Math.min(...lons), Math.max(...lons)];
  const along = (from: number, to: number) =>
    Array.from({ length: 65 }, (_, i) => from - (to - from) * 0.1 + ((to - from) * 1.2 * i) / 64);
  const points = spanPoints(view.lat, view.lon, frame.widthKm, frame.heightKm);
  const lines = points.map((point) =>
    point.lat === view.lat
      ? along(south, north).map((lat) => toPixel(lat, point.lon))
      : along(west, east).map((lon) => toPixel(point.lat, lon)),
  );
  return (
    <svg
      width={view.width}
      height={view.height}
      viewBox={`0 0 ${view.width} ${view.height}`}
      style={{ position: "absolute", left: 0, top: 0 }}
    >
      {lines.map((line) => (
        <polyline
          points={line
            .map((p) => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`)
            .join(" ")}
          fill="none"
          stroke="#000"
          strokeWidth={2}
        />
      ))}
    </svg>
  );
}

/**
 * The widest span (km) a view shows, as `widthKm` (`across`) or `heightKm` asks for it (see
 * spanPoints): the largest whose zoom (see zoomShowing) is still at least the view's, found by
 * halving. So it can be written back as the input, unlike the distance between the map's edges,
 * which is shorter across a continent (the line of latitude bends away from the shortest way).
 */
function shownSpanKm(view: MapView, across: boolean) {
  const zoomFor = (km: number) =>
    zoomShowing(
      view.lat,
      view.lon,
      view.width,
      view.height,
      spanPoints(view.lat, view.lon, across ? km : 0, across ? 0 : km),
    );
  let [low, high] = [0, 40_000];
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (zoomFor(middle) >= view.zoom) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * For checking a span with the guides on: the view's zoom, and the `widthKm` and `heightKm` it
 * shows (see shownSpanKm), after which way up it is, e.g. "Portrait: 10.0 × 15.5 km at zoom 12.34"
 * (in the dev server's playlist page, both can be listed).
 */
export function viewCredit(view: MapView): Credit {
  const across = shownSpanKm(view, true);
  const down = shownSpanKm(view, false);
  return {
    text: `${view.height > view.width ? "Portrait" : "Landscape"}: ${across.toFixed(1)} × ${down.toFixed(1)} km at zoom ${view.zoom.toFixed(2)}`,
  };
}

/** The drawn map, or why there's none; with `guides`, its span's lines on top (see SpanGuides). */
export function MapImage(props: {
  map: { png?: Buffer; error?: string };
  view: MapView;
  frame: MapFrame;
  guides: boolean;
}) {
  const { map, view, frame, guides } = props;
  if (!map.png)
    return (
      <div
        style={{
          display: "flex",
          flexGrow: 1,
          alignItems: "center",
          justifyContent: "center",
          ...textSize(21),
          padding: 40,
          textAlign: "center",
        }}
      >
        {`Map unavailable: ${map.error}`}
      </div>
    );
  return (
    <div style={{ display: "flex", position: "relative", width: view.width, height: view.height }}>
      <img
        src={`data:image/png;base64,${map.png.toString("base64")}`}
        width={view.width}
        height={view.height}
        style={{ position: "absolute", left: 0, top: 0 }}
      />
      {guides && <SpanGuides view={view} frame={frame} />}
    </div>
  );
}
