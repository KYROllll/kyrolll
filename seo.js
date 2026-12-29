/* kyrolll — one source of truth for the page head.

 * The static tags in index.html describe the archive before a script runs; a
 * deep link then rewrites the title, description, canonical and Open Graph
 * tags to the record (or the tool view) actually on screen, so a search engine
 * that renders the page sees a specific, accurate result instead of the home
 * page's copy. Nothing here touches the catalog, the gate or the download
 * flow: this file only reads what the storefront already knows and writes the
 * document head. */

(function () {
  "use strict";

  const ORIGIN = "https://www.kyrolll.store";
  const SITE = "kyrolll";
  const INDEXABLE = "index, follow, max-image-preview:large";
  const LEGACY_NOINDEX = "noindex, follow";

  function ensure(selector, create) {
    let node = document.head.querySelector(selector);
    if (!node) {
      node = create();
      document.head.appendChild(node);
    }
    return node;
  }

  function namedMeta(name) {
    return ensure(`meta[name="${name}"]`, () => {
      const node = document.createElement("meta");
      node.setAttribute("name", name);
      return node;
    });
  }

  function propertyMeta(property) {
    return ensure(`meta[property="${property}"]`, () => {
      const node = document.createElement("meta");
      node.setAttribute("property", property);
      return node;
    });
  }

  function setContent(node, content) {
    if (typeof content === "string" && content) node.setAttribute("content", content);
  }

  function absolute(path) {
    if (!path) return ORIGIN + "/";
    return /^https?:\/\//i.test(path) ? path : ORIGIN + path;
  }

  function set(page) {
    if (!page) return;
    if (page.title) document.title = page.title;
    if (page.description) {
      setContent(namedMeta("description"), page.description);
      setContent(propertyMeta("og:description"), page.description);
      setContent(namedMeta("twitter:description"), page.description);
    }
    if (page.title) {
      setContent(propertyMeta("og:title"), page.title);
      setContent(namedMeta("twitter:title"), page.title);
    }
    if (page.canonical) {
      const url = absolute(page.canonical);
      const link = ensure('link[rel="canonical"]', () => {
        const node = document.createElement("link");
        node.setAttribute("rel", "canonical");
        return node;
      });
      link.setAttribute("href", url);
      setContent(propertyMeta("og:url"), url);
    }
    setContent(namedMeta("robots"), page.robots || INDEXABLE);
  }

  function splitBeat(beat) {
    const clean = String((beat && beat.title) || "").replace(/^\[FREE 100%\]\s*/i, "").trim();
    const parts = clean.split(/\s+-\s+/);
    if (parts.length < 2) return { name: clean, type: "ORIGINAL PRODUCTION" };
    const name = parts[parts.length - 1];
    const type = parts.slice(0, -1).join(" - ");
    if (/^BEAT\s+\d+$/i.test(type)) return { name, type: "BEAT" };
    return { name, type };
  }

  function beatPage(beat, options) {
    if (!beat) return;
    const { name, type } = splitBeat(beat);
    const specs = [beat.bpm ? `${beat.bpm} BPM` : "", beat.key ? String(beat.key).toUpperCase() : ""]
      .filter(Boolean).join(" / ");
    const description = `${beat.title} — A FREE ${type} BY ${SITE}${specs ? ` AT ${specs}` : ""}. `
      + `STREAM THE PREVIEW AND CLAIM THE 100% EXCLUSIVE LICENSE: UNTAGGED MP3, HIGH-QUALITY WAV, TRACKED STEMS AND A SIGNED PDF.`;
    set({
      title: `${name} — FREE ${type} | ${SITE}`,
      description,
      canonical: `/?focus=${encodeURIComponent(beat.slug || beat.id)}`,
      robots: options && options.legacy ? LEGACY_NOINDEX : undefined,
    });
  }

  function home(options) {
    set({
      title: `${SITE} — FREE BEATS, UNTAGGED MP3, WAV & STEMS`,
      description: `${SITE} IS A FREE BEAT ARCHIVE — STREAM ORIGINAL BEATS AND CLAIM THE 100% EXCLUSIVE LICENSE WITH UNTAGGED MP3, HIGH-QUALITY WAV, TRACKED STEMS AND A SIGNED PDF. NO CART, NO PAYWALL.`,
      canonical: "/",
      robots: options && options.legacy ? LEGACY_NOINDEX : undefined,
    });
  }

  function tools() {
    set({
      title: `STUDIO TOOLS — ${SITE} SOUL PLUG-IN & MANAGER APP`,
      description: `${SITE} STUDIO TOOLS — THE ${SITE} SOUL AU/VST3 CHARACTER PLUG-IN AND THE ${SITE} MANAGER DESKTOP APP FOR macOS AND WINDOWS. INSTALL, UPDATE AND UNINSTALL EVERY ${SITE} PLUG-IN FROM ONE PLACE.`,
      canonical: "/?view=tools",
    });
  }

  /* The retired PLUGIN DROP route is an alias to TOOLS now. */
  function releases() {
    tools();
  }

  function calendar() {
    set({
      title: `CALENDAR — BEAT & PLUG-IN DROP SCHEDULE | ${SITE}`,
      description: `THE ${SITE} DROP CALENDAR — SCHEDULED BEAT RELEASES AND PLUG-IN DROPS ON ONE TIMELINE, WITH SUBSCRIPTION TO APPLE, GOOGLE OR ANY ICS CALENDAR.`,
      canonical: "/?view=calendar",
    });
  }

  function artworkView() {
    set({
      title: `ARTWORK — ORIGINAL HAND-DRAWN COVERS | ${SITE}`,
      description: `ORIGINAL HAND-DRAWN ${SITE} COVER ART — ONE OF ONE COLLECTOR STUDIES FOR THE BEAT ARCHIVE. PRINTS, LIMITED DROPS AND APPAREL OPEN 2028–2029.`,
      canonical: "/?view=artwork",
    });
  }

  function artwork(piece) {
    if (!piece) return artworkView();
    set({
      title: `${piece.title || "ORIGINAL ARTWORK"} — HAND-DRAWN COVER | ${SITE}`,
      description: `${piece.title || "ORIGINAL ARTWORK"} — AN ORIGINAL HAND-DRAWN ${SITE} COVER STUDY, ONE OF ONE. PRINTS, LIMITED DROPS AND APPAREL OPEN 2028–2029.`,
      canonical: `/?view=artwork&artwork=${encodeURIComponent(piece.id)}`,
    });
  }

  function notFound() {
    set({
      title: `BEAT NOT FOUND | ${SITE}`,
      description: `THAT BEAT IS NOT IN THE ${SITE} ARCHIVE. RETURN TO THE FREE BEAT CATALOG TO STREAM AND DOWNLOAD EVERY RECORD.`,
      canonical: "/",
      robots: "noindex, follow",
    });
  }

  window.KYROlll_SEO = {
    origin: ORIGIN,
    set,
    home,
    beat: beatPage,
    tools,
    releases,
    calendar,
    artwork,
    artworkView,
    notFound,
  };
})();
