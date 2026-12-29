// A street map, like a printed one: roads in black, railways in dark gray, water in light gray,
// under the place's name. Drawn once per place from OpenStreetMap data and kept (see
// sources/map.ts), so showing it costs no more than any other screen, and it never changes by itself.
import { fittedTitleSize, Header, PADDING_X, PADDING_Y } from "../components/header.tsx";
import { MapImage, mapViewFor, viewCredit } from "../components/map-image.tsx";
import { defineScreen } from "../define-screen.ts";
import { loadMap } from "../sources/map.ts";
import { textSize } from "../components/type.ts";
import { textWidth } from "../render.ts";

// The header as on the other screens (without battery, clock or rule), with the same padding; the map
// goes edge to edge below it, from where the rule would be (see mapViewFor). Without a zoom or span
const DEFAULT_ZOOM = 12.1;

// In the header, on the right: asked for wherever the map is shown (see view)
const CREDITS = ["© OpenFreeMap", "© OpenMapTiles", "© OpenStreetMap"];
const CREDITS_WIDTH = Math.max(...CREDITS.map((line) => textWidth(line, "TRMNL12", 12)));

export default defineScreen({
  inputs: {
    // Shown above the map
    title: { type: "string", default: "München" },
    // The map's centre
    lat: { type: "number", default: 48.1374 },
    lon: { type: "number", default: 11.5755 },
    // As on web maps, fractions allowed: 14 shows about 5 km across in Munich, each step in halves
    // that. And/or how far across and down it shows at least (km), either way up: the lowest zoom of
    // those given wins (see mapViewFor). 0: not given; none of them: zoom 12.1
    zoom: { type: "number", default: 0 },
    widthKm: { type: "number", default: 0 },
    heightKm: { type: "number", default: 0 },
    // For checking a span: its lines of latitude and longitude drawn on the map
    guides: { type: "boolean", default: false },
  },

  // In the browser's lists, e.g. "map: Graz"
  label: ({ inputs }) => inputs.title,

  dependencies: {
    map: [loadMap, ({ inputs, size }) => mapViewFor(inputs, size, DEFAULT_ZOOM)],
  },

  prepare: ({ dependencies: { map } }) => map,

  /** A map doesn't change (one that couldn't be drawn is tried again when its source says). */
  ttl: () => Infinity,

  // Linked in the browser, while a map is shown; on the screen, the header says the same (see below)
  // With the guides on, also the view's zoom and size (see viewCredit)
  credits: ({ inputs, size, data }) =>
    data.png
      ? [
          { text: "© OpenFreeMap", url: "https://openfreemap.org/" },
          { text: "© OpenMapTiles", url: "https://openmaptiles.org/" },
          { text: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
          ...(inputs.guides ? [viewCredit(mapViewFor(inputs, size, DEFAULT_ZOOM))] : []),
        ]
      : [],

  view({ inputs, size, data }) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: size.width,
          height: size.height,
          background: "#fff",
          fontFamily: "Noto Sans",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            padding: `${PADDING_Y}px ${PADDING_X}px 0`,
          }}
        >
          <Header
            title={inputs.title}
            // Smaller if long, e.g. "Vârful Moldoveanu" in portrait: beside the credits, past the
            // padding and the title's margin
            fittedSize={fittedTitleSize(
              inputs.title,
              size.width - 2 * PADDING_X - 16 - CREDITS_WIDTH,
            )}
            rule={false}
          >
            {/* Asked for wherever the map is shown: by OpenStreetMap's data licence (ODbL), by
                OpenMapTiles' design licence (CC-BY 4.0), whose tile schema the data comes in, and
                by OpenFreeMap, which serves the tiles (its TileJSON's attribution) */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                alignSelf: "center",
                flexShrink: 0,
                ...textSize(12),
                lineHeight: 1.25,
              }}
            >
              {CREDITS.map((line) => (
                <span>{line}</span>
              ))}
            </div>
          </Header>
        </div>
        <MapImage
          map={data}
          view={mapViewFor(inputs, size, DEFAULT_ZOOM)}
          frame={inputs}
          guides={inputs.guides}
        />
      </div>
    );
  },
});
