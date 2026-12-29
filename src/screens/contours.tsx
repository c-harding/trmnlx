// A contour map: the land's shape in contour lines, with its water, without roads or railways, under
// the place's name. Drawn once per place like the street map (see sources/map.ts, style "contours"):
// water from OpenStreetMap data, elevations from Mapterhorn.
import { fittedTitleSize, Header, PADDING_X, PADDING_Y } from "../components/header.tsx";
import { MapImage, mapViewFor, viewCredit } from "../components/map-image.tsx";
import { textSize } from "../components/type.ts";
import { defineScreen } from "../define-screen.ts";
import { loadMap } from "../sources/map.ts";
import { textWidth } from "../render.ts";
import { TERRAIN_ATTRIBUTION_URL } from "../sources/terrain-tiles.ts";

// As on the street map: the header without battery, clock or rule, the map edge to edge below it
// (see mapViewFor). Without a zoom or span
const DEFAULT_ZOOM = 12.5;

// In the header, on the right (see view)
const CREDITS = ["© OpenFreeMap © OpenMapTiles", "© OpenStreetMap", "Elevation: Mapterhorn"];
const CREDITS_WIDTH = Math.max(...CREDITS.map((line) => textWidth(line, "TRMNL12", 12)));

export default defineScreen({
  inputs: {
    // Shown above the map
    title: { type: "string", default: "Chamonix" },
    // The map's centre
    lat: { type: "number", default: 45.9237 },
    lon: { type: "number", default: 6.8694 },
    // As on web maps, and/or how far across and down it shows at least (km), as on the street map:
    // the lowest zoom of those given wins. 0: not given; none of them: zoom 12.5
    zoom: { type: "number", default: 0 },
    widthKm: { type: "number", default: 0 },
    heightKm: { type: "number", default: 0 },
    // Metres between contour lines, e.g. 100 for an island next to steep mountains, which would
    // otherwise decide; 0: by how steep the land is (see slopeInterval in contours.ts). At least 5,
    // so a typo can't ask for thousands of lines
    contours: { type: "number", default: 0 },
    // For checking a span: its lines of latitude and longitude drawn on the map
    guides: { type: "boolean", default: false },
  },

  // In the browser's lists, e.g. "contours: Chamonix"
  label: ({ inputs }) => inputs.title,

  dependencies: {
    map: [
      loadMap,
      ({ inputs, size }) => ({
        ...mapViewFor(inputs, size, DEFAULT_ZOOM),
        style: "contours" as const,
        // Only when given, so maps by the zoom keep their saved files
        ...(inputs.contours > 0 && { contourInterval: Math.max(5, inputs.contours) }),
      }),
    ],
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
          // Mapterhorn's sources, several under CC BY (Bavaria, Austria, Italy, …), listed there
          { text: "Elevation: Mapterhorn", url: TERRAIN_ATTRIBUTION_URL },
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
            // Smaller if long, as on the street map, e.g. "Vârful Moldoveanu" in portrait
            fittedSize={fittedTitleSize(
              inputs.title,
              size.width - 2 * PADDING_X - 16 - CREDITS_WIDTH,
            )}
            rule={false}
          >
            {/* As on the street map, with the elevations' source too: in three lines, as fit */}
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
