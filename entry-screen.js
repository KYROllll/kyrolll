/* kyrolll — entry screen ("BUILT FOR YOUR WORLD").
 *
 * The archive's cold-load veil is markup + CSS: the flower emblem, the official
 * wordmark graphic and the club line sit on a pitch-black field for the first
 * paint. This script is the only behaviour it has — it lifts the veil once the
 * page is genuinely ready:
 *
 *   - `window.load` (every same-origin stylesheet, script and non-lazy image the
 *     first paint needs has arrived), or the hard cap below, whichever comes
 *     first, so a single slow secondary asset can never strand the veil;
 *   - a short minimum display so the arrival reads as deliberate instead of a
 *     flicker on a fast connection;
 *   - then `.is-done` (the CSS fade) and, after the fade, the node is removed
 *     outright. The veil is `pointer-events: none` and never locks the page's
 *     scroll, so it cannot block a click, a wheel, a beat sheet or a claim flow
 *     even in the frames before it leaves.
 *
 * A script-less visitor never sees it (`html:not(.js) .entry-screen`), and a
 * visitor whose copy of this script fails to run still gets the CSS failsafe
 * fade (see style.css), so no load path can leave the store covered.
 */
(function () {
  "use strict";

  const screen = document.getElementById("entry-screen");
  if (!screen) return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MIN_MS = reduceMotion ? 260 : 900; // deliberate arrival, never a flicker
  const HARD_CAP_MS = 3000; // never wait past this for a "ready" signal
  const FADE_MS = reduceMotion ? 60 : 1500; // keep in step with style.css

  const started = performance.now();
  let dismissed = false;

  const timers = [];
  const later = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  };

  function remove() {
    if (!screen.isConnected) return;
    screen.remove();
    document.dispatchEvent(new CustomEvent("kyrolll:entry-done"));
  }

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    timers.forEach(clearTimeout);

    screen.classList.add("is-done"); // fades out via CSS
    // The cover is gone from the reader's point of view from this frame on.
    screen.setAttribute("aria-hidden", "true");

    // transitionend is the happy path; the timeout guarantees the node leaves
    // even if the event is missed (veil already hidden, transition disabled, a
    // throttled tab, ...).
    screen.addEventListener("transitionend", (event) => {
      if (event.target === screen && event.propertyName === "opacity") remove();
    });
    later(remove, FADE_MS + 220);
  }

  /* The veil waits for the page's own `load`, which is exactly the moment the
   * first paint's assets are in hand. If that already fired, treat it as ready
   * at once; the minimum display still gives the screen its beat. */
  function pageLoaded() {
    if (document.readyState === "complete") {
      later(dismiss, Math.max(0, MIN_MS - (performance.now() - started)));
      return;
    }
    window.addEventListener("load", () => {
      later(dismiss, Math.max(0, MIN_MS - (performance.now() - started)));
    }, { once: true });
  }

  pageLoaded();

  // Belt and braces: a load event that never lands (a hanging request) or a
  // starved timer still cannot keep the store covered.
  later(dismiss, HARD_CAP_MS);
})();
