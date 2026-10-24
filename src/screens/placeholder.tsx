// The default screen, for a device with nothing else to show: its name and battery in the header,
// and the time and date in its time zone. Either way up: the date wraps where it doesn't fit.
import { defineScreen } from "../define-screen.ts";
import { Battery, Header, PADDING_X, PADDING_Y } from "../components/header.tsx";
import { untilNextMinute } from "../time.ts";

export default defineScreen({
  /** Valid until the displayed time changes. */
  ttl: ({ now }) => untilNextMinute(now),

  view({ device, now, telemetry }) {
    const { timeZone } = device;
    const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone }).format(now);
    const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone }).format(now);

    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          boxSizing: "border-box",
          padding: `${PADDING_Y}px ${PADDING_X}px`,
          background: "#fff",
          color: "#000",
          fontFamily: "Noto Sans",
        }}
      >
        {/* The time is the screen's own: not in the header as well */}
        <Header title={device.username}>
          <Battery telemetry={telemetry} />
        </Header>
        <div style={{ display: "flex", flexDirection: "column", paddingBottom: 14 }}>
          <div style={{ display: "flex", fontSize: 120, fontWeight: 700 }}>{time}</div>
          <div style={{ display: "flex", fontSize: 36 }}>{date}</div>
        </div>
      </div>
    );
  },
});
