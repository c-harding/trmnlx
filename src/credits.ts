// A screen's credits (see Credit in define-screen.ts) as links (plain text without a url) under its
// preview in the browser: on the screen page and in the dev server. Both put `<p id="credits">`
// under the preview and call showCredits (from CREDITS_SCRIPT) with the credits of each image they
// show. The links open in a new tab, leaving the page as it is (browsers give such links no access
// to the page that opened them).
import type { Credit } from "./define-screen.ts";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The credits line for a page's first load: the links, separated by " · ". Always a line high, also
 * without any, so the page doesn't move when the screen shown changes.
 */
export const creditsHtml = (credits: Credit[]) =>
  `<p id="credits" style="min-height: 1lh">${credits
    .map(({ text, url }) =>
      url
        ? `<a href="${escapeHtml(url)}" target="_blank">${escapeHtml(text)}</a>`
        : escapeHtml(text),
    )
    .join(" · ")}</p>`;

/**
 * For a page's script: showCredits(credits) replaces the line's links, built with DOM methods
 * (textContent, href) rather than HTML, so no text in them can become markup.
 */
export const CREDITS_SCRIPT = `
function showCredits(credits) {
  const line = document.getElementById("credits");
  line.replaceChildren(
    ...credits.flatMap(({ text, url }, i) => {
      let credit = text;
      if (url) {
        credit = document.createElement("a");
        credit.href = url;
        credit.target = "_blank";
        credit.textContent = text;
      }
      return i ? [" · ", credit] : [credit];
    }),
  );
}`;
