// What the hardware and its firmware take: the panel's size and the largest image drawn. Screens
// don't need these: they're laid out at the size their props get (see `size` in define-screen.ts),
// which is the panel's turned for a device hung in portrait (see rotation.ts).

/** The panel's own size (px): what every image sent to the device has, whichever way up it hangs. */
export const PANEL = { width: 800, height: 480 } as const;

/**
 * The largest screen PNG the firmware draws: its MAX_IMAGE_SIZE on boards other than the X (which
 * takes 750,000). An 800 × 480 image at 2 bits per pixel can reach about 96,700 bytes (random
 * noise, which doesn't compress); real screens stay below about 70,000 (the densest city maps).
 */
export const MAX_SCREEN_BYTES = 90_000;
