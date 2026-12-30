/* kyrolll — the archive home and the artwork collection.
 *
 * The home route is one quiet grid of records. Choosing a cover fades the rest
 * of the archive out and opens a focused view: the record, its preview and the
 * three free packages. The gate itself is never re-implemented here — every
 * package button calls `KYROlll_DOWNLOADS.start`, so the email + license flow,
 * the PDF and the exclusive-claim registry stay exactly where they live.
 *
 * ARTWORK is the second view of the same page: the hand-drawn covers, shown as
 * locked collector pieces. It reuses the focus sheet, the FLIP zoom and the
 * flying-cover close, but swaps the player and packages for the collector record
 * (prints, drops and apparel open in 2028–2029). The collection shows NOTHING
 * but `KYROlll_ARTWORKS` — a beat cover is never borrowed as a stand-in. While
 * that register is empty the whole view stays hidden, the ARTWORK nav link is
 * locked with its 2028 badge, and `?view=artwork` falls back to the archive; the
 * first registered piece brings the gallery and the live nav link back by
 * itself.
 *
 * Both views are home-only. The legacy `?beat=` route is an alias for the
 * current `?focus=` view and is replaced in place with noindex, follow.
 */
(function () {
  "use strict";

  const CATALOG = window.KYROlll_CATALOG || [];
  const PACKAGES = window.KYROlll_PACKAGES || [];
  const ARTWORKS = window.KYROlll_ARTWORKS || [];
  const HELPERS = window.KYROlll_HELPERS || {};
  const SEO = window.KYROlll_SEO || null;
  const PLUGIN_DROP = window.KYROlll_PLUGIN_DROP || null;
  const grid = document.getElementById("yx-grid");
  const home = document.querySelector(".yx-home:not(.yx-art):not(.yx-tools):not(.yx-calendar)");
  const artView = document.getElementById("yx-artwork");
  const toolsView = document.getElementById("yx-tools");
  const calendarView = document.getElementById("yx-calendar");
  const calendarStage = document.querySelector("[data-yx-calendar-stage]");
  const calendarMonthView = document.querySelector("[data-yx-calendar-month-view]");
  const calendarGrid = document.getElementById("yx-calendar-grid");
  const calendarMonthLabel = document.querySelector("[data-yx-calendar-month]");
  const calendarDayPanel = document.getElementById("yx-calendar-day");
  const calendarDayTitle = document.querySelector("[data-yx-calendar-day-title]");
  const calendarList = document.getElementById("yx-calendar-list");
  const calendarFilters = [...document.querySelectorAll("[data-yx-calendar-filter]")];
  const calendarCount = document.querySelector("[data-yx-calendar-count]");
  const artGrid = document.getElementById("yx-art-grid");
  const artCount = document.querySelector("[data-yx-art-count]");
  const focus = document.getElementById("yx-focus");
  const header = document.querySelector(".site-header");
  const countNode = document.querySelector("[data-yx-count]");
  const navLinks = [...document.querySelectorAll("[data-yx-view]")];
  if (!grid || !focus) return;

  const params = new URLSearchParams(location.search);
  const legacyRoute = params.has("beat");
  const legacyBeatId = legacyRoute ? params.get("beat") : null;

  const newest = [...CATALOG].sort((a, b) => CATALOG.indexOf(b) - CATALOG.indexOf(a));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const state = {
    beat: null,
    art: null,
    kind: null,
    view: "beats",
    focusView: null,
    calendarFilter: "all",
    calendarMonth: null,
    calendarDay: null,
    calendarDayTimer: 0,
    zoomTimer: 0,
    zoomSeq: 0,
    releaseTimer: 0,
    releaseTimeout: 0,
    releaseBusy: false,
    legacyRoute,
    audio: focus.querySelector("[data-yx-audio]"),
    player: focus.querySelector("[data-yx-player]"),
    playerLock: focus.querySelector("[data-yx-player-lock]"),
    play: focus.querySelector("[data-yx-play]"),
    seek: focus.querySelector("[data-yx-seek]"),
    time: focus.querySelector("[data-yx-time]"),
    /* Set while a scheduled drop has had its preview withdrawn, so the record
       that lands reloads its audio even when the caller passes `keepAudio`. */
    audioSealed: false,
  };

  const focusArt = focus.querySelector("[data-yx-focus-art]");
  const focusArtFrame = focus.querySelector(".yx-focus__art");
  const focusIndex = focus.querySelector("[data-yx-focus-index]");
  const focusTitle = focus.querySelector("[data-yx-focus-title]");
  const focusType = focus.querySelector("[data-yx-focus-type]");
  const focusSpecs = focus.querySelector("[data-yx-focus-specs]");
  const focusStatus = focus.querySelector("[data-yx-focus-status]");
  const focusPacks = focus.querySelector("[data-yx-focus-packs]");
  const focusBack = focus.querySelector("[data-yx-focus-back]");
  const focusKicker = focus.querySelector("[data-yx-focus-kicker]");
  const collector = focus.querySelector("[data-yx-collector]");
  const collectorMedium = focus.querySelector("[data-yx-collector-medium]");

  const LOCK_SVG = '<svg class="yx-lock" viewBox="0 0 10 12" aria-hidden="true" focusable="false">'
    + '<path d="M2.5 5V3.6a2.5 2.5 0 0 1 5 0V5" fill="none" stroke="currentColor" stroke-width="1"/>'
    + '<rect x="1" y="5" width="8" height="6.2" rx=".6" fill="currentColor"/></svg>';

  /* Every cover answers its own wait with the brand flower: the grid hands each
     fresh render to the indicator, and the focused cover — whose `src` is
     rewritten on every open — is re-tracked so a cold deep link still gets the
     loader instead of a dark plate. */
  const flowerSpinner = window.KYROlll_FLOWER_SPINNER || null;
  const watchCovers = (scope) => { if (flowerSpinner && scope) flowerSpinner.watch(scope); };
  const trackFocusCover = () => { if (flowerSpinner && focusArt) flowerSpinner.refresh(focusArt); };

  const isReleased = (beat) => !HELPERS.isReleased || HELPERS.isReleased(beat);
  const isLocked = (beat) => !!(HELPERS.isExclusiveLocked && HELPERS.isExclusiveLocked(beat.id));
  const isOwned = (beat) => !!(HELPERS.isExclusiveOwned && HELPERS.isExclusiveOwned(beat.id));
  const countdown = (beat) => (HELPERS.msUntilRelease && HELPERS.formatCountdown)
    ? HELPERS.formatCountdown(HELPERS.msUntilRelease(beat))
    : "";

  function splitTitle(beat) {
    const clean = String(beat.title || "").replace(/^\[FREE 100%\]\s*/i, "").trim();
    const parts = clean.split(/\s+-\s+/);
    if (parts.length < 2) return { name: clean, type: "ORIGINAL PRODUCTION" };
    const name = parts[parts.length - 1];
    const type = parts.slice(0, -1).join(" - ");
    /* A numbered "BEAT 13 - NAME" title already prints its number in the card
       index, so the duplicate BEAT 13 / BEAT 14 subtitle is omitted. Legacy
       rapper type-beat subtitles are left untouched. */
    if (/^BEAT\s+\d+$/i.test(type)) return { name, type: "" };
    return { name, type };
  }

  /* The sheet, the tools view and the gallery each have their own head copy.
     A focused record canonicalises to its current `?focus=` URL; a page entered
     through a legacy `?beat=` link stays noindex, follow. */
  function paintSeo() {
    if (!SEO) return;
    const legacy = { legacy: state.legacyRoute };
    if (state.beat) { SEO.beat(state.beat, legacy); return; }
    if (state.art) { SEO.artwork(state.art); return; }
    if (state.view === "tools") { SEO.tools(); return; }
    if (state.view === "calendar" && SEO.calendar) { SEO.calendar(); return; }
    if (state.view === "art") { SEO.artworkView(); return; }
    SEO.home(legacy);
  }

  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
  /* The wordmark stays lowercase inside an otherwise shouted title. */
  const BRAND_LOGO_HTML = '<span class="brand-logo" role="img" aria-label="kyrolll"><img class="brand-logo__flower" src="assets/kyrolll-logo.png?v=2" alt="" width="512" height="512" decoding="async"><img class="brand-logo__wordmark" src="assets/kyrolll-wordmark.png?v=2" alt="" width="429" height="100" decoding="async"></span>';
  const brandHTML = (value) => esc(value).replace(/\bkyrolll\b/gi, BRAND_LOGO_HTML);

  /* The archive counts down: the newest release carries the highest number
     (e.g. 09), so the oldest record stays 01 as the collection grows. */
  const numberFor = (beat) => String(newest.length - newest.indexOf(beat)).padStart(2, "0");
  const specsFor = (beat) => `${beat.bpm} BPM / ${String(beat.key || "").toUpperCase()}`;

  /* The retired record's mark: a hairline plate with corner ticks, the rights
     line above and the ownership line below. It is painted over the cover, never
     instead of it, so a closed beat still shows its full-colour art. */
  const stampHTML = (owned) =>
    '<span class="yx-stamp">' +
      `<span class="yx-stamp__kicker">${owned ? "PRIVATE MASTER" : "EXCLUSIVE RIGHTS"}</span>` +
      `<span class="yx-stamp__line">${owned ? "OWNED // YOURS" : "CLAIMED // SOLD OUT"}</span>` +
    "</span>";
  const gridFor = (kind) => {
    if (kind === "art") return artGrid;
    if (state.focusView === "calendar") return calendarList;
    return grid;
  };
  const viewFor = (kind) => {
    if (kind === "art") return artView;
    if (state.focusView === "calendar") return calendarView;
    return home;
  };

  /* The collection is the artwork register only. A piece points at the record it
     was drawn for; a record with no drawing is simply absent, so no beat
     photograph and no empty stand-in slot can ever appear here. */
  const beatFor = (piece) => newest.find((beat) => beat.id === piece.beatId || beat.slug === piece.beatId) || null;
  const pieces = ARTWORKS.filter((piece) => piece && piece.id && piece.src);
  const pieceFor = (id) => pieces.find((piece) => piece.id === id) || null;
  const artIndex = (piece) => String(pieces.indexOf(piece) + 1).padStart(2, "0");

  /* ------------------------------------------------------------------- grid */

  function cardHTML(beat, index) {
    const { name, type } = splitTitle(beat);
    const locked = isLocked(beat);
    const pending = !locked && !isReleased(beat);
    const flags = locked ? " is-locked" : pending ? " is-pending" : "";
    /* A claimed record is retired, not dimmed: the cover keeps its full colour
       and contrast and wears a locked tech stamp instead. A scheduled drop
       still counts down under the cover. */
    const flag = pending
      ? `<span class="yx-card__flag">DROPPING SOON <b data-countdown="${esc(beat.id)}">${esc(countdown(beat))}</b></span>`
      : "";
    const stamp = locked
      ? `<span class="yx-card__stamp" aria-hidden="true">${stampHTML(isOwned(beat))}</span>`
      : "";
    return `<button class="yx-card${flags}" type="button" data-yx-beat="${esc(beat.id)}" aria-label="Focus ${esc(name)}">
      <span class="yx-card__media">
        <img src="${esc(beat.img)}" alt="${esc(name)} cover art" width="1024" height="1024" ${index < 3 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
        ${stamp}
      </span>
      <span class="yx-card__row">
        <span class="yx-card__index">${String(newest.length - index).padStart(2, "0")}</span>
        <span class="yx-card__name">${brandHTML(name)}</span>
        <span class="yx-card__specs">${esc(specsFor(beat))}</span>
      </span>
      ${type ? `<span class="yx-card__type">${esc(type)}</span>` : ""}
      ${flag}
    </button>`;
  }

  function artCardHTML(piece) {
    const beat = beatFor(piece);
    const beatName = beat ? splitTitle(beat).name : "";
    const type = beatName ? `HAND-DRAWN ORIGINAL — ${esc(beatName)}` : "HAND-DRAWN ORIGINAL";
    return `<button class="yx-card yx-art-card is-locked" type="button" data-yx-art="${esc(piece.id)}" aria-label="Focus ${esc(piece.title)} — original hand-drawn artwork, locked until 2028">
      <span class="yx-card__media">
        <img src="${esc(piece.src)}" alt="${esc(piece.title)} — original hand-drawn cover artwork" width="1400" height="1400" decoding="async">
      </span>
      <span class="yx-art-card__badge">
        ${LOCK_SVG}
        <span>COLLECTOR — LOCKED</span>
      </span>
      <span class="yx-card__row">
        <span class="yx-card__index">${artIndex(piece)}</span>
        <span class="yx-card__name">${esc(piece.title)}</span>
        <span class="yx-card__specs">1 / 1</span>
      </span>
      <span class="yx-card__type">${type}</span>
      <span class="yx-art-card__window">PRINTS · DROPS · APPAREL 2028–2029</span>
    </button>`;
  }

  function renderGrid() {
    if (countNode) countNode.textContent = String(newest.length).padStart(2, "0");
    grid.innerHTML = newest.length
      ? newest.map(cardHTML).join("")
      : '<p class="yx-grid__empty">NO RELEASES IN THE ARCHIVE YET.</p>';
    grid.inert = false;
    grid.hidden = false;
    grid.classList.remove("is-fading");
    watchCovers(grid);
    watchCountdowns();
  }

  function renderArtGrid() {
    if (!artGrid) return;
    if (artCount) artCount.textContent = String(pieces.length).padStart(2, "0");
    artGrid.classList.toggle("is-single", pieces.length === 1);
    artGrid.innerHTML = pieces.map(artCardHTML).join("");
    artGrid.inert = false;
    watchCovers(artGrid);
  }

  /* ------------------------------------------------------------ calendar view */

  const CAL_TIMEZONE = "Asia/Jerusalem";
  const CAL_MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
  const pad2 = (value) => String(value).padStart(2, "0");

  /* The in-site timeline also carries the first drop of each category when the
     shared catalog/feed does not schedule it. Both instants are verified in the
     repo history, never invented:
       - FLESH: commit 0cf0564 "add first beat FLESH" (2026-10-08 16:01:57 +03:00)
       - kyrolll SOUL: commit 3ded995 "Update storefront to kyrolll SOUL v1.4.0
         and MANAGER v1.0.18" (2026-12-12 14:23:02 +02:00)
     The subscription feed in worker/calendar.js stays untouched, so its UIDs,
     SEQUENCE values and VALARMs do not change. */
  const CALENDAR_FIRST_BEAT_DATES = {
    flesh: "2026-10-08T16:01:57+03:00",
  };
  const CALENDAR_EXTRA_PLUGINS = [{
    id: "kyrolll-soul",
    slug: "soul",
    routeId: "soul",
    aliases: ["kyrolll-soul", "kyrolll soul"],
    name: "kyrolll SOUL",
    shortName: "SOUL",
    model: "V1.4.0",
    version: "1.4.0",
    releaseDate: "2026-12-12",
    releaseAt: "2026-12-12T14:23:02+02:00",
    releaseTimezone: CAL_TIMEZONE,
    formats: ["AU", "VST3"],
    platforms: ["APPLE SILICON + INTEL"],
    image: "assets/studio/kyrolll-soul-plugin.webp",
    imageWidth: 946,
    imageHeight: 1136,
    cardSelector: "[data-studio-card=\"soul\"]",
  }];
  let calendarPartsFormat = null;
  try {
    calendarPartsFormat = new Intl.DateTimeFormat("en-US", {
      timeZone: CAL_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch (error) { calendarPartsFormat = null; }

  function calendarStamp(item) {
    const at = HELPERS.releaseAt ? HELPERS.releaseAt(item) : Date.parse(item && item.releaseAt);
    return Number.isFinite(at) ? at : 0;
  }

  function calendarZonedParts(ms) {
    const fallback = new Date(Number.isFinite(ms) ? ms : Date.now());
    const parts = {
      year: String(fallback.getUTCFullYear()), month: pad2(fallback.getUTCMonth() + 1),
      day: pad2(fallback.getUTCDate()), hour: pad2(fallback.getUTCHours()),
      minute: pad2(fallback.getUTCMinutes()),
    };
    if (!calendarPartsFormat) return parts;
    try {
      const values = {};
      calendarPartsFormat.formatToParts(new Date(ms)).forEach((part) => {
        if (part.type !== "literal") values[part.type] = part.value;
      });
      if (!values.year) return parts;
      return {
        year: values.year,
        month: values.month,
        day: values.day,
        hour: values.hour === "24" ? "00" : (values.hour || "00"),
        minute: values.minute || "00",
      };
    } catch (error) { return parts; }
  }

  function calendarKey(ms) {
    const parts = calendarZonedParts(ms);
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function calendarTodayParts() {
    const ms = HELPERS.now ? HELPERS.now() : Date.now();
    const parts = calendarZonedParts(ms);
    return { year: Number(parts.year), month: Number(parts.month) - 1, key: `${parts.year}-${parts.month}-${parts.day}` };
  }

  function calendarDate(item) {
    const at = calendarStamp(item);
    const parts = calendarZonedParts(at);
    const date = new Date(at);
    const month = Number.isFinite(date.getTime())
      ? date.toLocaleString("en-US", { timeZone: CAL_TIMEZONE, month: "short" }).toUpperCase()
      : "";
    return {
      day: parts.day || "--",
      month: month + " " + (parts.year || ""),
      time: (parts.hour || "00") + ":" + (parts.minute || "00"),
      zone: CAL_TIMEZONE.replace(/_/g, " ").toUpperCase(),
    };
  }

  function calendarEntries() {
    const entries = [];
    const scheduledBeats = newest.filter((beat) => beat && beat.releaseAt);
    scheduledBeats.forEach((beat) => entries.push({ kind: "beat", item: beat, at: calendarStamp(beat) }));
    Object.keys(CALENDAR_FIRST_BEAT_DATES).forEach((key) => {
      const beat = newest.find((item) => item && (
        item.slug === key || item.id === key ||
        (Array.isArray(item.aliases) && item.aliases.includes(key))
      ));
      if (!beat || beat.releaseAt) return;
      const datedBeat = Object.assign({}, beat, { releaseAt: CALENDAR_FIRST_BEAT_DATES[key] });
      entries.push({ kind: "beat", item: datedBeat, at: calendarStamp(datedBeat) });
    });
    if (PLUGIN_DROP) entries.push({ kind: "plugin", item: PLUGIN_DROP, at: calendarStamp(PLUGIN_DROP) });
    CALENDAR_EXTRA_PLUGINS.forEach((plugin) => entries.push({ kind: "plugin", item: plugin, at: calendarStamp(plugin) }));
    return entries.sort((a, b) => a.at - b.at);
  }

  function filteredCalendarEntries() {
    return calendarEntries().filter((entry) => {
      if (state.calendarFilter === "beats") return entry.kind === "beat";
      if (state.calendarFilter === "plugins") return entry.kind === "plugin";
      return true;
    });
  }

  function calendarEntryName(entry) {
    const item = entry.item;
    if (entry.kind === "plugin") {
      return String(item.shortName || item.name || "MELTDOWN").replace(/^KYROLLL\s+/i, "").toUpperCase();
    }
    return splitTitle(item).name.toUpperCase();
  }

  function calendarEnsureMonth() {
    if (state.calendarMonth) return;
    const today = calendarTodayParts();
    state.calendarMonth = { year: today.year, month: today.month };
  }

  function calendarDayLabel(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!match) return "";
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (!Number.isFinite(date.getTime())) return "";
    const weekday = date.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" }).toUpperCase();
    return `${weekday} · ${match[3]} ${CAL_MONTHS[Number(match[2]) - 1]} ${match[1]}`;
  }

  function calendarStatusHTML(kind, item) {
    if (kind === "beat" && isLocked(item)) {
      return `<span class="yx-cal-card__status is-locked">${isOwned(item) ? "OWNED / YOURS" : "CLAIMED / SOLD OUT"}</span>`;
    }
    if (!isReleased(item)) {
      return `<span class="yx-cal-card__status is-pending">DROPPING SOON <b data-calendar-countdown="${esc(item.id)}"${kind === "plugin" ? ' data-calendar-plugin="1"' : ""}>${esc(countdown(item))}</b></span>`;
    }
    return '<span class="yx-cal-card__status is-live">OUT NOW</span>';
  }

  function calendarCardHTML(entry, index) {
    const item = entry.item;
    const date = calendarDate(item);
    const dateHTML = `<span class="yx-cal-card__date">` +
        `<b class="yx-cal-card__day">${esc(date.day)}</b>` +
        `<span class="yx-cal-card__month">${esc(date.month)}</span>` +
        `<span class="yx-cal-card__time">${esc(date.time)} · ${esc(date.zone)}</span>` +
      `</span>`;
    if (entry.kind === "plugin") {
      const name = String(item.shortName || item.name || "MELTDOWN").replace(/^KYROLLL\s+/i, "").toUpperCase();
      const formats = Array.isArray(item.formats) ? item.formats.join(" + ") : "";
      const platforms = Array.isArray(item.platforms) ? item.platforms.join(" + ") : "";
      const meta = [item.model || item.id || "", formats, platforms].filter(Boolean).join(" / ");
      const released = isReleased(item);
      const media = released
        ? `<img src="${esc(item.image)}" alt="${esc(name)} plug-in artwork" width="${esc(item.imageWidth || 1020)}" height="${esc(item.imageHeight || 1254)}" ${index < 2 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
        : `<span class="yx-cal-card__sealed" aria-hidden="true">${LOCK_SVG}<b>${esc(item.model || "DROP")}</b></span>`;
      return `<button class="yx-cal-card yx-cal-card--plugin${released ? "" : " is-pending"}" type="button" data-yx-calendar-plugin="${esc(item.slug || item.id)}" data-yx-calendar-kind="plugin" aria-label="Open ${esc(name)} in Studio Tools">
        <span class="yx-cal-card__media yx-card__media">
          ${media}
        </span>
        ${dateHTML}
        <span class="yx-cal-card__body">
          <span class="yx-cal-card__top">
            <span class="yx-cal-card__kind">PLUG-IN DROP</span>
            ${calendarStatusHTML("plugin", item)}
          </span>
          <span class="yx-cal-card__name">${esc(name)}</span>
          <span class="yx-cal-card__meta">${esc(meta)}</span>
          <span class="yx-cal-card__action">OPEN IN STUDIO TOOLS <span aria-hidden="true">→</span></span>
        </span>
      </button>`;
    }
    const { name, type } = splitTitle(item);
    return `<button class="yx-cal-card yx-cal-card--beat${isLocked(item) ? " is-locked" : !isReleased(item) ? " is-pending" : ""}" type="button" data-yx-calendar-beat="${esc(item.id)}" data-yx-calendar-kind="beat" aria-label="Open ${esc(name)} in the player">
      <span class="yx-cal-card__media yx-card__media">
        <img src="${esc(item.img)}" alt="${esc(name)} cover art" width="1024" height="1024" ${index < 2 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
      </span>
      ${dateHTML}
      <span class="yx-cal-card__body">
        <span class="yx-cal-card__top">
          <span class="yx-cal-card__kind">BEAT DROP</span>
          ${calendarStatusHTML("beat", item)}
        </span>
        <span class="yx-cal-card__name">${brandHTML(name)}</span>
        <span class="yx-cal-card__meta">${esc(specsFor(item))}${type ? ` / ${esc(type)}` : ""}</span>
        <span class="yx-cal-card__action">OPEN RECORD <span aria-hidden="true">→</span></span>
      </span>
    </button>`;
  }

  function renderCalendarMonth() {
    if (!calendarGrid) return;
    calendarEnsureMonth();
    const { year, month } = state.calendarMonth;
    const entries = filteredCalendarEntries();
    const byDay = new Map();
    entries.forEach((entry) => {
      const key = calendarKey(entry.at);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(entry);
    });
    const todayKey = calendarTodayParts().key;
    const startDay = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const totalCells = Math.ceil((startDay + daysInMonth) / 7) * 7;
    let html = "";
    for (let index = 0; index < totalCells; index += 1) {
      const date = new Date(Date.UTC(year, month, index - startDay + 1));
      const outside = date.getUTCMonth() !== month;
      const dayKey = `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
      const dayEntries = outside ? [] : (byDay.get(dayKey) || []);
      const classes = ["yx-cal__cell"];
      if (outside) classes.push("is-outside");
      if (dayKey === todayKey) classes.push("is-today");
      if (state.calendarDay === dayKey) classes.push("is-selected");
      if (dayEntries.length) classes.push("has-drops");
      const marks = dayEntries
        .map((entry) => {
          const kind = entry.kind === "plugin" ? "plugin" : "beat";
          const locked = kind === "beat" && isLocked(entry.item);
          const state = locked ? "locked" : !isReleased(entry.item) ? "pending" : "live";
          return `<span class="yx-cal__mark yx-cal__mark--${kind} is-${state}">` +
            `<img class="yx-cal__mark-flower" src="assets/kyrolll-logo.png?v=2" alt="" width="512" height="512" aria-hidden="true" decoding="async">` +
            `<span class="yx-cal__mark-label">${esc(calendarEntryName(entry))}</span></span>`;
        })
        .join("");
      const number = pad2(date.getUTCDate());
      /* Out-of-month cells stay blank: the stylesheet gives them a faint
         dark hatch frame, but never adjacent-month numbers or drop marks. */
      const body = outside
        ? ""
        : `<span class="yx-cal__num">${number}</span>` +
          (marks ? `<span class="yx-cal__marks">${marks}</span>` : "");
      if (!outside && dayEntries.length) {
        const names = dayEntries.map(calendarEntryName).join(", ");
        const countLabel = dayEntries.length === 1 ? "1 DROP" : `${dayEntries.length} DROPS`;
        html += `<button class="${classes.join(" ")}" type="button" data-yx-calendar-day="${dayKey}" ` +
          `aria-label="${esc(calendarDayLabel(dayKey))} — ${esc(countLabel)}: ${esc(names)}"` +
          `${dayKey === todayKey ? ' aria-current="date"' : ""}>${body}</button>`;
      } else {
        html += `<span class="${classes.join(" ")}"${dayKey === todayKey ? ' aria-current="date"' : ""} ` +
          `${outside ? 'aria-hidden="true"' : ""}>${body}</span>`;
      }
    }
    calendarGrid.innerHTML = html;
    if (calendarMonthLabel) calendarMonthLabel.textContent = `${CAL_MONTHS[month]} ${year}`;
  }

  function renderCalendarDay() {
    if (!calendarList || !state.calendarDay) return;
    const entries = filteredCalendarEntries()
      .filter((entry) => calendarKey(entry.at) === state.calendarDay)
      .sort((a, b) => a.at - b.at);
    if (calendarDayTitle) calendarDayTitle.textContent = calendarDayLabel(state.calendarDay);
    calendarList.innerHTML = entries.length
      ? entries.map(calendarCardHTML).join("")
      : '<p class="yx-calendar-list__empty">NO DROPS IN THIS FILTER ON THIS DAY.</p>';
    watchCovers(calendarList);
  }

  function renderCalendar() {
    if (!calendarGrid) return;
    const entries = filteredCalendarEntries();
    calendarFilters.forEach((button) => {
      const active = button.getAttribute("data-yx-calendar-filter") === state.calendarFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (calendarCount) calendarCount.textContent = String(entries.length).padStart(2, "0");
    renderCalendarMonth();
    if (state.calendarDay) renderCalendarDay();
  }

  function openCalendarDay(dayKey) {
    if (!calendarDayPanel || !dayKey) return;
    state.calendarDay = dayKey;
    window.clearTimeout(state.calendarDayTimer);
    renderCalendarMonth();
    renderCalendarDay();
    calendarDayPanel.hidden = false;
    calendarDayPanel.inert = false;
    if (calendarMonthView) {
      calendarMonthView.inert = true;
      calendarMonthView.setAttribute("aria-hidden", "true");
    }
    if (calendarStage) {
      if (reduced.matches) calendarStage.classList.add("is-day");
      else {
        void calendarDayPanel.offsetWidth;
        calendarStage.classList.add("is-day");
      }
    }
    const back = calendarDayPanel.querySelector("[data-yx-calendar-back]");
    if (back) {
      try { back.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
  }

  function closeCalendarDay() {
    if (!state.calendarDay) return;
    const previousKey = state.calendarDay;
    state.calendarDay = null;
    if (calendarStage) calendarStage.classList.remove("is-day");
    if (calendarMonthView) {
      calendarMonthView.inert = false;
      calendarMonthView.removeAttribute("aria-hidden");
    }
    renderCalendarMonth();
    const finish = () => {
      if (state.calendarDay || !calendarDayPanel) return;
      calendarDayPanel.hidden = true;
    };
    const restore = calendarGrid
      ? calendarGrid.querySelector(`[data-yx-calendar-day="${CSS.escape(previousKey)}"]`)
      : null;
    if (reduced.matches) finish();
    else {
      window.clearTimeout(state.calendarDayTimer);
      state.calendarDayTimer = window.setTimeout(finish, 340);
    }
    if (restore) {
      try { restore.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
  }

  function shiftCalendarMonth(delta) {
    calendarEnsureMonth();
    const next = new Date(Date.UTC(state.calendarMonth.year, state.calendarMonth.month + delta, 1));
    state.calendarMonth = { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    renderCalendarMonth();
  }

  function showCalendarToday() {
    const today = calendarTodayParts();
    state.calendarMonth = { year: today.year, month: today.month };
    renderCalendarMonth();
  }

  /* ------------------------------------------------------------ focus view */

  /* A package row is a container, not a bare button: the row's own gate slot
     rides inside it, so choosing the package unfolds the email form and the
     license *in that exact row* instead of in a panel under the list. The slot
     is a sibling of the button (a form can never live inside one) and starts
     hidden at zero height. */
  function packHTML(pack, beatId) {
    const includes = Array.isArray(pack.includes) ? pack.includes.join(" · ") : "";
    const gateId = `yx-gate-${beatId}-${pack.id}`;
    return `<div class="yx-pack" data-yx-pack-row="${esc(pack.id)}">
      <button class="yx-pack__btn" type="button" data-yx-pack="${esc(pack.id)}" aria-expanded="false" aria-controls="${esc(gateId)}">
        <span class="yx-pack__name">${esc(pack.name)}</span>
        <span class="yx-pack__includes">${esc(includes)}</span>
        <span class="yx-pack__tag">ARCHIVE GRANT</span>
        <span class="yx-pack__arrow" aria-hidden="true">↗</span>
      </button>
      <div class="yx-pack__gate" id="${esc(gateId)}" data-gate-host hidden></div>
    </div>`;
  }

  /* Every row's slot is emptied when the sheet changes record, so no stale gate
     and no stale selection can survive into the next beat. */
  function clearPackGates() {
    focusPacks.querySelectorAll("[data-yx-pack-row]").forEach((row) => {
      row.classList.remove("is-selected");
      const button = row.querySelector("[data-yx-pack]");
      if (button) button.setAttribute("aria-expanded", "false");
      const host = row.querySelector("[data-gate-host]");
      if (host) {
        host.innerHTML = "";
        host.hidden = true;
        host.classList.remove("is-open");
        host.style.cssText = "";
      }
    });
  }

  /* Calendar-first reminder for a scheduled record. Built by the shared
     catalog helper, so beats and the MT-201 drop produce the same .ics shape. */
  /* Anonymous interaction analytics (no email collection). Best-effort only. */
  function trackEvent(event, details) {
    const api = window.KYROlll_EVENTS;
    if (api && typeof api.track === "function") api.track(event, details);
  }

  function calendarButtonHTML(beat) {
    const sub = HELPERS.calendarSubscription ? HELPERS.calendarSubscription("all") : null;
    if (!sub || !sub.feed) {
      return `<button class="yx-calendar-btn" type="button" data-yx-calendar="${esc(beat.id)}">ADD TO CALENDAR</button>`;
    }
    const sync = typeof HELPERS.calendarSyncMarkup === "function" ? HELPERS.calendarSyncMarkup(sub.feed) : "";
    return `<button class="yx-calendar-btn" type="button" data-yx-calendar="${esc(beat.id)}" aria-expanded="false" aria-controls="yx-calendar-sub">ADD TO CALENDAR</button>
        <div class="yx-calendar-sub" id="yx-calendar-sub" data-yx-calendar-sub hidden>
          <div class="yx-calendar-sub__panel">
            <a class="yx-calendar-sub__link" href="${esc(sub.webcal)}" data-yx-calendar-apple>APPLE / IOS / MACOS</a>
            <a class="yx-calendar-sub__link" href="${esc(sub.google)}" target="_blank" rel="noopener noreferrer" data-yx-calendar-google>GOOGLE CALENDAR</a>
            <button class="yx-calendar-sub__link yx-calendar-sub__copy" type="button" data-calendar-copy="${esc(sub.feed)}">COPY URL</button>
            ${sync}
            <p class="yx-calendar-sub__note">${esc(sub.note)}</p>
          </div>
        </div>`;
  }

  /* The chooser opens with a measured height transition instead of swapping
     display none/block: the panel grows gradually, its copy follows on opacity
     and a small translate, and closing waits for the height transition before
     `hidden` returns so there is no snap or scroll jump in the focused sheet. */
  const CAL_SUB_FALLBACK_MS = 520;
  /* Bring the chooser's setup guide into view inside the focus sheet's own
     scroll body. The page itself is fixed, so `window.scrollY` never moves. */
  function calendarScroller(panel) {
    let scroller = panel.parentElement;
    while (scroller && scroller !== document.body && scroller !== document.documentElement) {
      const style = window.getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY)) return scroller;
      scroller = scroller.parentElement;
    }
    return null;
  }
  function calendarRevealOffset(panel) {
    const target = panel.querySelector(".yx-calendar-sync") || panel;
    const scroller = calendarScroller(panel);
    if (!scroller) return { target, scroller: null, fullyVisible: false, top: 0 };
    const box = scroller.getBoundingClientRect();
    const targetBox = target.getBoundingClientRect();
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const fullyVisible = targetBox.top >= box.top + 8 && targetBox.bottom <= box.bottom - 8;
    const top = Math.max(0, Math.min(maxTop, scroller.scrollTop + targetBox.top - box.top - 8));
    return { target, scroller, fullyVisible, top };
  }
  function stopCalendarReveal(panel) {
    if (!panel || !panel.__calendarRevealFrame) return;
    window.cancelAnimationFrame(panel.__calendarRevealFrame);
    panel.__calendarRevealFrame = 0;
  }
  function revealCalendarSub(panel) {
    if (!panel) return;
    const { target, scroller, fullyVisible, top } = calendarRevealOffset(panel);
    const behavior = reduced.matches ? "auto" : "smooth";
    if (!scroller) {
      target.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
      return;
    }
    if (fullyVisible || Math.abs(top - scroller.scrollTop) < 2) return;
    scroller.scrollTo({ top, behavior });
  }
  /* The panel grows from height 0, so the focus sheet only gains scroll range
     while the transition runs. A native smooth scroll issued at the click is
     clamped to nothing and only lands after the expansion. Following the
     measured target each frame moves the sheet with the panel itself, so the
     reveal starts immediately and stays smooth; reduced motion skips this. */
  function followCalendarReveal(panel) {
    if (!panel) return;
    stopCalendarReveal(panel);
    if (reduced.matches) return;
    const step = () => {
      panel.__calendarRevealFrame = 0;
      if (panel.hidden || !panel.classList.contains("is-open")) return;
      const { scroller, fullyVisible, top } = calendarRevealOffset(panel);
      if (scroller && !fullyVisible && Math.abs(top - scroller.scrollTop) > 0.5) {
        scroller.scrollTop = top;
      }
      if (panel.style.height !== "auto") {
        panel.__calendarRevealFrame = window.requestAnimationFrame(step);
      }
    };
    panel.__calendarRevealFrame = window.requestAnimationFrame(step);
  }
  function setCalendarSub(panel, open) {
    if (!panel) return;
    stopCalendarReveal(panel);
    window.clearTimeout(panel.__calendarTimer);
    panel.__calendarTimer = 0;
    if (panel.__calendarEnd) {
      panel.removeEventListener("transitionend", panel.__calendarEnd);
      panel.__calendarEnd = null;
    }
    const finish = () => {
      stopCalendarReveal(panel);
      if (open) {
        if (panel.classList.contains("is-open")) {
          panel.style.height = "auto";
          revealCalendarSub(panel);
        }
        return;
      }
      if (!panel.classList.contains("is-open")) {
        panel.hidden = true;
        panel.style.height = "";
      }
    };
    if (open) {
      panel.hidden = false;
      panel.inert = false;
      if (reduced.matches) {
        panel.classList.add("is-open");
        panel.style.height = "auto";
        revealCalendarSub(panel);
        return;
      }
      const current = panel.getBoundingClientRect().height;
      panel.classList.remove("is-open");
      panel.style.height = current + "px";
      void panel.offsetHeight;
      panel.classList.add("is-open");
      panel.style.height = panel.scrollHeight + "px";
      followCalendarReveal(panel);
    } else {
      if (panel.hidden) return;
      panel.inert = true;
      if (reduced.matches) {
        panel.classList.remove("is-open");
        panel.style.height = "";
        panel.hidden = true;
        return;
      }
      const current = panel.getBoundingClientRect().height || panel.scrollHeight;
      panel.classList.remove("is-open");
      panel.style.height = current + "px";
      void panel.offsetHeight;
      panel.style.height = "0px";
    }
    const onEnd = (event) => {
      if (event.target !== panel || event.propertyName !== "height") return;
      cleanup();
      finish();
    };
    const cleanup = () => {
      panel.removeEventListener("transitionend", onEnd);
      if (panel.__calendarEnd === onEnd) panel.__calendarEnd = null;
      window.clearTimeout(panel.__calendarTimer);
      panel.__calendarTimer = 0;
    };
    panel.__calendarEnd = onEnd;
    panel.addEventListener("transitionend", onEnd);
    panel.__calendarTimer = window.setTimeout(() => {
      cleanup();
      finish();
    }, CAL_SUB_FALLBACK_MS);
  }

  function trackCalendarPick(beat, method, sub) {
    trackEvent("ics_download", {
      surface: "beat focus",
      category: "beats",
      itemSlug: String(beat.slug || beat.id || ""),
      itemName: String(beat.title || ""),
      metadata: {
        kind: "beat",
        channel: sub.channel || "all",
        method: method,
        feed: sub.feed || ""
      }
    });
  }

  function renderFocus(beat, keepAudio) {
    /* A rebuild replaces the package rows, so a gate open inside them could only
       be orphaned. Close it first (a no-op when nothing is open): downloads.js
       collapses the real panel, so `gate-open` and the DOM can never disagree. */
    if (window.KYROlll_DOWNLOADS && window.KYROlll_DOWNLOADS.closeGate) {
      window.KYROlll_DOWNLOADS.closeGate();
    }
    const { name, type } = splitTitle(beat);
    const locked = isLocked(beat);
    const owned = locked && isOwned(beat);
    const pending = !locked && !isReleased(beat);

    focusArt.src = beat.img;
    focusArt.alt = `${name} cover art`;
    trackFocusCover();
    focusIndex.textContent = numberFor(beat);
    focusTitle.innerHTML = brandHTML(name);
    focusType.textContent = type;
    focusType.hidden = !type;
    focusSpecs.textContent = specsFor(beat);
    focus.classList.remove("is-art");
    /* A record arriving fresh carries no gate: every row's slot is emptied
       before the new package rows are built. */
    clearPackGates();
    if (focusKicker) focusKicker.textContent = "FOCUSED SELECTION";
    if (focusBack) focusBack.textContent = state.focusView === "calendar" ? "BACK TO CALENDAR" : "ALL BEATS";
    if (collector) collector.hidden = true;

    let status = "";
    if (pending) status = `DROPPING SOON — <b data-focus-countdown>${esc(countdown(beat))}</b>`;
    else if (locked) status = stampHTML(owned);
    focusStatus.innerHTML = status;
    focusStatus.hidden = !status;
    focusStatus.classList.toggle("is-locked", locked);

    if (locked) {
      /* The buyer keeps what they bought: an owned record offers its own files
         row, which reopens the same shelf without a gate. Everyone else sees
         only the closed notice — the record is retired from the market. */
      focusPacks.innerHTML = owned
        ? `<p class="yx-focus__closed">THIS RECORD IS YOURS — THE EXCLUSIVE RIGHTS ARE RECORDED TO THIS BROWSER.</p>
           <div class="yx-pack" data-yx-pack-row="owned">
             <button class="yx-pack__btn" type="button" data-yx-owned-files aria-expanded="false" aria-controls="yx-owned-gate-${esc(beat.id)}">
               <span class="yx-pack__name">YOUR FILES</span>
               <span class="yx-pack__includes">MASTER · TRACKED STEMS · SIGNED LICENSE</span>
               <span class="yx-pack__tag">OWNED / YOURS</span>
               <span class="yx-pack__arrow" aria-hidden="true">↗</span>
             </button>
             <div class="yx-pack__gate" id="yx-owned-gate-${esc(beat.id)}" data-gate-host hidden></div>
           </div>`
        : `<p class="yx-focus__closed">THE EXCLUSIVE RIGHTS TO THIS RECORD HAVE BEEN CLAIMED. NO FURTHER LEASES ARE ISSUED.</p>`;
    } else if (pending) {
      focusPacks.innerHTML = '<p class="yx-focus__closed">THE PACKAGES OPEN THE MOMENT THIS RECORD LANDS.</p>' + calendarButtonHTML(beat);
    } else {
      focusPacks.innerHTML = PACKAGES.map((pack) => packHTML(pack, beat.id)).join("");
    }

    /* A scheduled drop is silent until its clock lands: the player is withdrawn
       and its element unloaded, so no tap, keyboard or script can stream the
       beat before the release instant. `watchCountdowns` rebuilds this sheet
       the second the clock reaches zero, which restores the player in place. */
    if (state.player) state.player.hidden = pending;
    if (state.playerLock) state.playerLock.hidden = !pending;
    if (pending) {
      pauseAudio();
      if (state.play) state.play.disabled = true;
      state.audioSealed = true;
    } else if (!keepAudio || state.audioSealed) {
      state.audioSealed = false;
      loadAudio(beat);
    }
    watchCountdowns();
  }

  /* A focused artwork is the same sheet with the collector record in place of
     the player and the packages. It never touches the beat's audio element, and
     it shows the drawing itself — never the record's photograph. */
  function renderArtFocus(piece) {
    const beat = beatFor(piece);
    const beatName = beat ? splitTitle(beat).name : "";
    focusArt.src = piece.src;
    focusArt.alt = `${piece.title} — original hand-drawn cover artwork`;
    trackFocusCover();
    focusIndex.textContent = artIndex(piece);
    focusTitle.textContent = piece.title;
    focusType.textContent = beatName
      ? `ORIGINAL HAND-DRAWN COVER — ${beatName}`
      : "ORIGINAL HAND-DRAWN COVER";
    focusSpecs.textContent = `ORIGINAL ${piece.edition || "1 / 1"}`;
    focus.classList.add("is-art");
    if (focusKicker) focusKicker.textContent = "COLLECTOR PIECE";
    if (focusBack) focusBack.textContent = "ALL ARTWORK";
    if (collector) collector.hidden = false;
    if (collectorMedium) collectorMedium.textContent = piece.medium || "INK ON PAPER";
    focusStatus.innerHTML = "";
    focusStatus.hidden = true;
    focusStatus.classList.remove("is-locked");
    focusPacks.innerHTML = "";
    if (state.playerLock) state.playerLock.hidden = true;
    state.audioSealed = false;
    pauseAudio();
  }

  /* The focused record is a sheet pinned under the header, and the cover is a
     FLIP layer: it starts on the chosen tile's box and settles into the sheet,
     so the record zooms open in place. Nothing is navigated, nothing fades the
     page away, and the player and package rows are already rendered underneath. */

  function syncFocusTop() {
    if (!header) return;
    const height = Math.round(header.getBoundingClientRect().height);
    document.documentElement.style.setProperty("--yx-header-h", `${height}px`);
  }

  function cardMedia(id, kind) {
    const scope = gridFor(kind);
    if (!scope) return null;
    const selector = kind === "art"
      ? "data-yx-art"
      : state.focusView === "calendar" ? "data-yx-calendar-beat" : "data-yx-beat";
    const card = scope.querySelector(`[${selector}="${CSS.escape(id)}"]`);
    const media = card && card.querySelector(".yx-card__media");
    return media ? { card, media, rect: media.getBoundingClientRect() } : null;
  }

  function zoomIn(from, seq) {
    if (!focusArtFrame || !from.rect.width) return;
    const to = focusArtFrame.getBoundingClientRect();
    if (!to.width || !to.height) return;
    focus.classList.add("is-zooming");
    focusArtFrame.style.transition = "none";
    focusArtFrame.style.transform = `translate(${from.rect.left - to.left}px, ${from.rect.top - to.top}px)`
      + ` scale(${from.rect.width / to.width}, ${from.rect.height / to.height})`;
    // Commit the start pose for one frame, then let the CSS curve carry it in.
    void focusArtFrame.offsetWidth;
    requestAnimationFrame(() => {
      if (seq !== state.zoomSeq || !state.beat || focus.hidden) return;
      focusArtFrame.style.transition = "";
      focusArtFrame.style.transform = "translate(0, 0) scale(1, 1)";
      window.clearTimeout(state.zoomTimer);
      state.zoomTimer = window.setTimeout(() => {
        if (seq === state.zoomSeq) focus.classList.remove("is-zooming");
      }, 520);
    });
  }

  function showFocus(item, kind) {
    state.focusView = kind === "art" ? "art" : (state.view === "calendar" ? "calendar" : "beats");
    const from = cardMedia(item.id, kind);
    const seq = ++state.zoomSeq;
    state.kind = kind;
    if (kind === "art") {
      state.art = item;
      state.beat = null;
      renderArtFocus(item);
    } else {
      state.beat = item;
      state.art = null;
      renderFocus(item, false);
    }
    paintSeo();
    if (from && from.card) from.card.classList.add("is-selected");
    window.clearTimeout(state.zoomTimer);
    syncFocusTop();
    // A close that is still flying home must not tint a freshly opened sheet.
    document.querySelectorAll(".yx-ghost").forEach((node) => node.remove());
    focus.classList.remove("is-leaving");
    // Lay the active view out but take it out of sight: keeping its height means
    // the page never re-scrolls behind the sheet, so the zoom lands back on the tile.
    const view = viewFor(kind);
    if (view) {
      view.classList.add("is-behind");
      view.inert = true;
    }
    focus.hidden = false;
    focus.scrollTop = 0;
    focus.classList.add("is-open");
    focus.focus({ preventScroll: true });
    if (from && !reduced.matches) zoomIn(from, seq);
    trackEvent(kind === "art" ? "beat_action" : "modal_open", {
      surface: kind === "art" ? "artwork view" : "beat focus",
      category: "beats",
      itemSlug: String(item.slug || item.id || ""),
      itemName: String(item.title || ""),
      metadata: { kind: kind, action: "open" }
    });
  }

  /* A plug-in drop routes to the unified STUDIO TOOLS catalog where kyrolll
     SOUL and MELTDOWN live. The shared MANAGER plaque (#studio-builds) stays
     closed on entry — only a product CTA opens it — and the view entry resets
     it. */
  function pluginTargetFor(id) {
    const key = String(id || "").trim().toLowerCase();
    if (!key) return null;
    const targets = [];
    if (PLUGIN_DROP) targets.push({ drop: PLUGIN_DROP, selector: "[data-meltdown-card]" });
    CALENDAR_EXTRA_PLUGINS.forEach((drop) => targets.push({
      drop: drop,
      selector: drop.cardSelector || ".studio-card--plugin:not(.studio-card--meltdown)",
    }));
    for (const target of targets) {
      const drop = target.drop;
      const keys = [drop.slug, drop.id, drop.model, drop.routeId]
        .concat(Array.isArray(drop.aliases) ? drop.aliases : [])
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean);
      if (keys.includes(key)) return target;
    }
    return null;
  }

  function routeToPluginDrop(id, push) {
    const target = pluginTargetFor(id);
    if (!target) return false;
    if (state.view !== "tools") setView("tools", push === true, false);
    if (push === true) {
      /* setView pushed the canonical ?view=tools entry; the focus parameter is
         already gone. */
    } else {
      const url = new URL(location.href);
      url.searchParams.delete("focus");
      url.searchParams.set("view", "tools");
      history.replaceState({ view: "tools" }, "", url.pathname + url.search);
    }
    let dropCard = document.querySelector(target.selector);
    if (!dropCard && target.drop === PLUGIN_DROP) dropCard = document.querySelector("[data-meltdown-card]");
    if (!dropCard) dropCard = document.querySelector(".studio-card--plugin:not(.studio-card--meltdown)");
    if (dropCard && typeof dropCard.scrollIntoView === "function") {
      dropCard.scrollIntoView({ block: "center", behavior: reduced.matches ? "auto" : "smooth" });
    }
    return true;
  }

  function openItem(id, push) {
    /* Resolve through the shared helper so an old handle still lands on the
       record: GREEN FLESH shipped as `?focus=steam`, and that value lives on as
       an alias beside the canonical slug. */
    const routed = HELPERS.beatById ? HELPERS.beatById(id) : null;
    const beat = routed
      ? newest.find((item) => item.id === routed.id)
      : newest.find((item) => item.id === id || item.slug === id);
    if (!beat) {
      /* A plug-in drop's calendar link uses the same ?focus=<slug> shape.
         Route it to the unified TOOLS catalog where kyrolll MELTDOWN lives. */
      routeToPluginDrop(id, push);
      return;
    }
    if (state.beat && state.beat.id === beat.id) return;
    if (state.view !== "beats" && state.view !== "calendar") setView("beats", false, false);
    if (push) {
      const fromCalendar = state.view === "calendar";
      const url = new URL(location.href);
      url.searchParams.delete("artwork");
      if (fromCalendar) {
        url.searchParams.set("view", "calendar");
      } else {
        url.searchParams.delete("view");
      }
      url.searchParams.set("focus", beat.slug || beat.id);
      history.pushState(
        { focus: beat.slug || beat.id, view: fromCalendar ? "calendar" : "beat" },
        "",
        url.pathname + url.search,
      );
      state.legacyRoute = false;
    }
    showFocus(beat, "beat");
  }

  function openArtwork(id, push) {
    const piece = pieceFor(id);
    if (!piece) return;
    if (state.art && state.art.id === piece.id) return;
    if (state.view !== "art") setView("art", false, false);
    if (push) {
      const url = new URL(location.href);
      url.searchParams.set("view", "artwork");
      url.searchParams.set("artwork", piece.id);
      url.searchParams.delete("focus");
      history.pushState({ focus: piece.id, view: "art" }, "", url.pathname + url.search);
      state.legacyRoute = false;
    }
    showFocus(piece, "art");
  }

  function closeFocus(push, instant) {
    if (!state.beat && !state.art) return;
    /* Leaving the record leaves its gate behind: the panel lives in this sheet,
       so it is collapsed here rather than lingering on the next record. */
    if (window.KYROlll_DOWNLOADS && window.KYROlll_DOWNLOADS.closeGate) {
      window.KYROlll_DOWNLOADS.closeGate();
    }
    clearPackGates();
    const kind = state.kind || "beat";
    const last = kind === "art" ? state.art : state.beat;
    const seq = ++state.zoomSeq;
    state.beat = null;
    state.art = null;
    state.kind = null;
    window.clearTimeout(state.zoomTimer);
    pauseAudio();
    if (push) {
      const url = new URL(location.href);
      if (kind === "art") url.searchParams.delete("artwork");
      else url.searchParams.delete("focus");
      history.replaceState({ view: state.view }, "", url.pathname + url.search);
      state.legacyRoute = false;
    }
    paintSeo();

    const target = cardMedia(last.id, kind);
    const artRect = focusArtFrame ? focusArtFrame.getBoundingClientRect() : null;
    const canFly = !instant && Boolean(target && artRect && artRect.width > 1 && artRect.height > 1 && !reduced.matches);

    /* A flight that was still running must not leave its cover behind when a
       second close (or a fresh open) starts. */
    document.querySelectorAll(".yx-ghost").forEach((node) => node.remove());

    // A detached cover carries the eye home: it starts exactly on the sheet's
    // cover, so replacing the sheet with the archive in this one frame is
    // invisible, and the grid is already at its resting layout underneath.
    let ghost = null;
    if (canFly) {
      ghost = document.createElement("div");
      ghost.className = "yx-ghost";
      ghost.setAttribute("aria-hidden", "true");
      const img = document.createElement("img");
      img.src = focusArt.currentSrc || focusArt.src;
      img.alt = "";
      ghost.appendChild(img);
      ghost.style.left = `${artRect.left}px`;
      ghost.style.top = `${artRect.top}px`;
      ghost.style.width = `${artRect.width}px`;
      ghost.style.height = `${artRect.height}px`;
      document.body.appendChild(ghost);
    }

    // Hand the active view back in place: it was only ever visually hidden, so no
    // card is rebuilt, no item reflows and the page keeps its scroll offset.
    const view = viewFor(kind);
    if (view) {
      view.classList.remove("is-behind");
      view.inert = false;
    }
    const scope = gridFor(kind);
    if (scope) {
      scope.hidden = false;
      scope.classList.remove("is-fading");
      scope.inert = false;
      scope.querySelectorAll(".is-selected").forEach((card) => card.classList.remove("is-selected"));
    }
    if (canFly) {
      focus.classList.remove("is-open", "is-zooming");
      focus.classList.add("is-leaving");
    }

    const finish = () => {
      if (ghost) ghost.remove();
      if (seq !== state.zoomSeq) return;
      window.clearTimeout(state.zoomTimer);
      focus.hidden = true;
      focus.classList.remove("is-open", "is-zooming", "is-leaving", "is-art");
      if (focusArtFrame) {
        focusArtFrame.style.transition = "";
        focusArtFrame.style.transform = "";
      }
      if (target && target.card) target.card.focus({ preventScroll: true });
      state.focusView = null;
    };

    if (!canFly) {
      finish();
      return;
    }

    /* Glide onto the tile's *live* box, re-measured every frame. The fixed
       sheet does not lock the archive: a wheel over it still scrolls the page
       behind, so a single reading taken at the start of the flight would aim
       the cover at a stale slot — it drifted off the tile during the return and
       then snapped in. Following the tile each frame means the cover lands
       exactly where the card actually is, at any scroll offset. The timer is a
       fallback for a hidden tab, where frames stop but the sheet must still
       leave. */
    const FLIGHT_MS = 460;
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);
    const flightStart = performance.now();
    const from = { left: artRect.left, top: artRect.top, width: artRect.width, height: artRect.height };
    ghost.style.transition = "none";
    state.zoomTimer = window.setTimeout(finish, FLIGHT_MS + 260);
    const step = (now) => {
      if (!ghost) return;
      if (seq !== state.zoomSeq) { ghost.remove(); return; }
      const to = target.media.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (now - flightStart) / FLIGHT_MS));
      const e = easeOut(p);
      const left = from.left + (to.left - from.left) * e;
      const top = from.top + (to.top - from.top) * e;
      const width = from.width + (to.width - from.width) * e;
      const height = from.height + (to.height - from.height) * e;
      ghost.style.transform = `translate(${left - from.left}px, ${top - from.top}px)`
        + ` scale(${width / from.width}, ${height / from.height})`;
      if (p < 1) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------ views */

  const normalizeView = (kind) => {
    if (kind === "tools") return "tools";
    if (kind === "calendar" || kind === "schedule" || kind === "drops") return "calendar";
    /* The retired PLUGIN DROP route is kept only as an alias to TOOLS: the
       plug-ins live in one unified studio catalog. */
    if (kind === "releases" || kind === "release" || kind === "plugin-drop") return "tools";
    return (kind === "art" || kind === "artwork") ? "art" : "beats";
  };

  function setView(kind, push, scroll) {
    let next = normalizeView(kind);
    if (next === "art" && !pieces.length) next = "beats";
    if (state.kind) closeFocus(false, true);
    state.view = next;
    document.documentElement.classList.toggle("view-artwork", next === "art");
    document.documentElement.classList.toggle("view-tools", next === "tools");
    document.documentElement.classList.toggle("view-calendar", next === "calendar");
    if (home) {
      home.hidden = next !== "beats";
      home.inert = next !== "beats";
    }
    if (artView) {
      artView.hidden = next !== "art";
      artView.inert = next !== "art";
    }
    if (toolsView) {
      toolsView.hidden = next !== "tools";
      toolsView.inert = next !== "tools";
    }
    if (calendarView) {
      calendarView.hidden = next !== "calendar";
      calendarView.inert = next !== "calendar";
    }
    navLinks.forEach((link) => {
      const active = normalizeView(link.getAttribute("data-yx-view")) === next;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (push) {
      const url = new URL(location.href);
      if (next === "art") {
        url.searchParams.set("view", "artwork");
        url.searchParams.delete("focus");
      } else if (next === "tools") {
        url.searchParams.set("view", "tools");
        url.searchParams.delete("artwork");
        url.searchParams.delete("focus");
      } else if (next === "calendar") {
        url.searchParams.set("view", "calendar");
        url.searchParams.delete("artwork");
        url.searchParams.delete("focus");
      } else {
        url.searchParams.delete("view");
        url.searchParams.delete("artwork");
        url.searchParams.delete("focus");
      }
      history.pushState({ view: next }, "", url.pathname + url.search);
      state.legacyRoute = false;
    }
    paintSeo();
    if (scroll !== false) window.scrollTo(0, 0);
  }

  function syncFromUrl() {
    state.legacyRoute = false;
    const query = new URLSearchParams(location.search);
    const artId = query.get("artwork");
    const inArt = Boolean(artId) || query.get("view") === "artwork";
    if (inArt) {
      if (state.beat) closeFocus(false, true);
      if (state.view !== "art") setView("art", false, false);
      if (artId) openArtwork(artId, false);
      else if (state.art) closeFocus(false);
      return;
    }
    if (state.art) closeFocus(false, true);
    const rawView = query.get("view");
    const wantsTools = rawView === "tools" || rawView === "releases" || rawView === "release" || rawView === "plugin-drop";
    if (wantsTools) {
      if (state.beat) closeFocus(false, true);
      if (state.view !== "tools") setView("tools", false, false);
      if (rawView !== "tools") {
        const url = new URL(location.href);
        url.searchParams.set("view", "tools");
        history.replaceState({ view: "tools" }, "", url.pathname + url.search);
      }
      return;
    }
    const wantsCalendar = rawView === "calendar" || rawView === "schedule" || rawView === "drops";
    if (wantsCalendar) {
      if (state.view !== "calendar") setView("calendar", false, false);
      if (rawView !== "calendar") {
        const url = new URL(location.href);
        url.searchParams.set("view", "calendar");
        history.replaceState({ view: "calendar" }, "", url.pathname + url.search);
      }
      const calendarId = query.get("focus");
      if (calendarId) openItem(calendarId, false);
      else if (state.beat) closeFocus(false);
      return;
    }
    if (state.view !== "beats") setView("beats", false, false);
    const id = query.get("focus");
    if (id) openItem(id, false);
    else if (state.beat) closeFocus(false);
  }

  /* ---------------------------------------------------------------- preview */

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function paintAudio() {
    const audio = state.audio;
    if (!audio || !state.beat) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const ratio = duration > 0 ? Math.min(1, current / duration) : 0;
    state.seek.value = String(ratio * 100);
    state.seek.style.setProperty("--p", `${ratio * 100}%`);
    state.seek.disabled = !duration;
    state.time.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    const playing = !audio.paused && !audio.ended;
    state.play.dataset.playing = playing ? "true" : "false";
    state.play.setAttribute("aria-pressed", playing ? "true" : "false");
    state.play.setAttribute("aria-label", playing ? "Pause preview" : "Play preview");
  }

  function pauseAudio() {
    if (!state.audio) return;
    state.audio.pause();
    state.audio.removeAttribute("src");
    state.audio.load();
    if (state.play) {
      state.play.dataset.playing = "false";
      state.play.setAttribute("aria-pressed", "false");
      state.play.setAttribute("aria-label", "Play preview");
    }
    if (state.seek) {
      state.seek.value = "0";
      state.seek.style.setProperty("--p", "0%");
      state.seek.disabled = true;
    }
    if (state.time) state.time.textContent = "0:00 / --:--";
  }

  function loadAudio(beat) {
    if (!state.audio) return;
    pauseAudio();
    /* The release clock is the only key to the audio: a scheduled record never
       hands its preview to the element, even if a caller asks for it directly. */
    if (!isReleased(beat)) {
      if (state.play) state.play.disabled = true;
      if (state.time) state.time.textContent = "PREVIEW LOCKED";
      return;
    }
    if (!beat.preview) {
      state.time.textContent = "PREVIEW UNAVAILABLE";
      state.play.disabled = true;
      return;
    }
    state.play.disabled = false;
    state.audio.preload = "none";
    state.audio.src = HELPERS.previewUrl ? HELPERS.previewUrl(beat) : beat.preview;
    state.audio.load();
  }

  if (state.audio) {
    state.audio.addEventListener("loadedmetadata", paintAudio);
    state.audio.addEventListener("durationchange", paintAudio);
    state.audio.addEventListener("timeupdate", paintAudio);
    state.audio.addEventListener("play", paintAudio);
    state.audio.addEventListener("pause", paintAudio);
    state.audio.addEventListener("ended", () => {
      state.audio.currentTime = 0;
      paintAudio();
    });
    state.audio.addEventListener("error", () => {
      if (state.time) state.time.textContent = "PREVIEW UNAVAILABLE";
      if (state.play) state.play.disabled = true;
    });
  }

  if (state.play) {
    state.play.addEventListener("click", () => {
      if (!state.audio || !state.audio.src) return;
      if (state.beat && !isReleased(state.beat)) return;
      if (state.audio.paused) {
        const attempt = state.audio.play();
        if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
      } else {
        state.audio.pause();
      }
    });
  }

  if (state.seek) {
    state.seek.addEventListener("input", () => {
      if (!state.audio || !Number.isFinite(state.audio.duration)) return;
      state.audio.currentTime = (Number(state.seek.value) / 100) * state.audio.duration;
      paintAudio();
    });
  }

  /* --------------------------------------------------------- release + claims */

  function watchCountdowns() {
    clearInterval(state.releaseTimer);
    clearTimeout(state.releaseTimeout);
    state.releaseTimer = 0;
    state.releaseTimeout = 0;
    if (!HELPERS.isReleased) return;
    const pending = newest.filter((beat) => !isReleased(beat));
    const pendingItems = pending.slice();
    if (PLUGIN_DROP && !isReleased(PLUGIN_DROP)) pendingItems.push(PLUGIN_DROP);
    if (!pendingItems.length) return;
    const pendingIds = new Set(pending.map((beat) => beat.id));
    const tick = () => {
      /* `renderGrid()` re-arms this watch, which calls `tick()` again; while a
         drop is being handed over the old countdown nodes and the focused
         record still read as due, so without this guard two pending releases
         recurse instead of switching the record. */
      if (state.releaseBusy) return;
      let due = false;
      let calendarDue = false;
      grid.querySelectorAll("[data-countdown]").forEach((node) => {
        const beat = HELPERS.beatById && HELPERS.beatById(node.getAttribute("data-countdown"));
        if (!beat) return;
        if (isReleased(beat)) { due = true; return; }
        node.textContent = countdown(beat);
      });
      const focusCount = focus.querySelector("[data-focus-countdown]");
      if (focusCount && state.beat) {
        if (isReleased(state.beat)) due = true;
        else focusCount.textContent = countdown(state.beat);
      }
      if (calendarView) {
        calendarView.querySelectorAll("[data-calendar-countdown]").forEach((node) => {
          const isPlugin = node.hasAttribute("data-calendar-plugin");
          const item = isPlugin
            ? PLUGIN_DROP
            : HELPERS.beatById && HELPERS.beatById(node.getAttribute("data-calendar-countdown"));
          if (!item) return;
          if (isReleased(item)) { calendarDue = true; return; }
          node.textContent = countdown(item);
        });
      }
      if (due || calendarDue) {
        /* A drop landing is not a reason to tear a live gate down: the sheet
           and its signature pad are mid-flow, so the repaint waits for the
           gate to close rather than rebuilding the record underneath it. */
        if (document.documentElement.classList.contains("gate-open")) {
          state.releaseTimeout = window.setTimeout(tick, 800);
          return;
        }
        const newlyReleased = pending.filter((beat) => pendingIds.has(beat.id) && isReleased(beat));
        newlyReleased.forEach((beat) => pendingIds.delete(beat.id));
        const autoBeat = newlyReleased.find((beat) => beat.autoOpenOnRelease);
        state.releaseBusy = true;
        try {
          if (due) {
            renderGrid();
            if (state.beat) renderFocus(state.beat, true);
          }
          renderCalendar();
          if (autoBeat && state.view === "beats" && !state.art
              && !document.documentElement.classList.contains("gate-open")) {
            openItem(autoBeat.id, true);
          }
        } finally {
          state.releaseBusy = false;
        }
      }
    };
    tick();
    /* The interval keeps every visible timer ticking; the one-shot timeout lands
       on the earliest release itself, so the claim control is live on the
       instant the clock reaches zero rather than up to a second later. */
    state.releaseTimer = window.setInterval(tick, 1000);
    const waits = pendingItems.map((item) => (HELPERS.msUntilRelease ? HELPERS.msUntilRelease(item) : 0));
    state.releaseTimeout = window.setTimeout(tick, Math.max(0, Math.min.apply(null, waits)) + 50);
  }

  function repaintClaims() {
    if (document.documentElement.classList.contains("gate-open")) return;
    renderGrid();
    renderCalendar();
    if (state.beat) renderFocus(state.beat, true);
  }

  window.addEventListener("kyrolll:exclusive-locked", repaintClaims);
  window.addEventListener("kyrolll:exclusive-claims", repaintClaims);

  /* ----------------------------------------------------------------- wiring */

  grid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-yx-beat]");
    if (!card) return;
    openItem(card.getAttribute("data-yx-beat"), true);
  });

  if (artGrid) {
    artGrid.addEventListener("click", (event) => {
      const card = event.target.closest("[data-yx-art]");
      if (!card) return;
      openArtwork(card.getAttribute("data-yx-art"), true);
    });
  }

  if (calendarView) {
    calendarView.addEventListener("click", (event) => {
      const pluginCard = event.target.closest("[data-yx-calendar-plugin]");
      if (pluginCard) {
        routeToPluginDrop(pluginCard.getAttribute("data-yx-calendar-plugin"), true);
        return;
      }
      const beatCard = event.target.closest("[data-yx-calendar-beat]");
      if (beatCard) {
        openItem(beatCard.getAttribute("data-yx-calendar-beat"), true);
        return;
      }
      if (event.target.closest("[data-yx-calendar-prev]")) { shiftCalendarMonth(-1); return; }
      if (event.target.closest("[data-yx-calendar-next]")) { shiftCalendarMonth(1); return; }
      if (event.target.closest("[data-yx-calendar-today]")) { showCalendarToday(); return; }
      if (event.target.closest("[data-yx-calendar-back]")) { closeCalendarDay(); return; }
      const dayCell = event.target.closest("[data-yx-calendar-day]");
      if (dayCell) openCalendarDay(dayCell.getAttribute("data-yx-calendar-day"));
    });
  }

  calendarFilters.forEach((button) => {
    button.addEventListener("click", () => {
      const next = String(button.getAttribute("data-yx-calendar-filter") || "all").toLowerCase();
      state.calendarFilter = (next === "beats" || next === "plugins") ? next : "all";
      renderCalendar();
    });
  });

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      if (link.classList.contains("is-disabled")) return;
      setView(link.getAttribute("data-yx-view"), true);
    });
  });

  focusPacks.addEventListener("click", (event) => {
    const pick = event.target.closest("[data-yx-calendar-apple], [data-yx-calendar-google]");
    if (pick) {
      if (!state.beat) return;
      const sub = HELPERS.calendarSubscription ? HELPERS.calendarSubscription("all") : {};
      const method = pick.hasAttribute("data-yx-calendar-apple") ? "apple" : "google";
      trackCalendarPick(state.beat, method, sub);
      return;
    }
    const calendar = event.target.closest("[data-yx-calendar]");
    if (calendar) {
      if (!state.beat) return;
      const panel = focusPacks.querySelector("[data-yx-calendar-sub]");
      if (!panel) return;
      const open = !panel.classList.contains("is-open");
      setCalendarSub(panel, open);
      calendar.setAttribute("aria-expanded", open ? "true" : "false");
      trackEvent("button_click", {
        surface: "beat focus",
        category: "beats",
        itemSlug: String(state.beat.slug || state.beat.id || ""),
        itemName: String(state.beat.title || ""),
        metadata: { control: "calendar-subscribe" }
      });
      return;
    }
    const button = event.target.closest("[data-yx-pack]");
    if (!button || !state.beat) return;
    if (isLocked(state.beat) || !isReleased(state.beat)) return;
    trackEvent("beat_action", {
      surface: "beat focus",
      category: "beats",
      itemSlug: String(state.beat.slug || state.beat.id || ""),
      itemName: String(state.beat.title || ""),
      metadata: { action: "select-package", package: String(button.getAttribute("data-yx-pack") || "") }
    });
    if (!window.KYROlll_DOWNLOADS || !window.KYROlll_DOWNLOADS.start) return;
    const row = button.closest("[data-yx-pack-row]");
    if (!row) return;
    /* The gate expands inside the chosen row itself: the row hands its own slot
       to the flow, so the email form, the license and the signature grow out of
       that exact row. Selecting another package releases the previous row. */
    focusPacks.querySelectorAll("[data-yx-pack-row]").forEach((other) => {
      const selected = other === row;
      other.classList.toggle("is-selected", selected);
      const trigger = other.querySelector("[data-yx-pack]");
      if (trigger) trigger.setAttribute("aria-expanded", selected ? "true" : "false");
    });
    window.KYROlll_DOWNLOADS.start(state.beat.id, button.getAttribute("data-yx-pack"), {
      host: row.querySelector("[data-gate-host]"),
      /* The unlocked files and the license stay in this row too, so the whole
         flow — email, terms, name, signature, files — is the focused record. */
      inline: true
    });
  });

  /* The inline gate closing (CANCEL, the shelf's own CLOSE or its idle window)
     returns the package list to its resting state; the row's slot collapses
     itself. The grid is repainted just after the collapse so a claim issued in
     this flow lands on the tile as a stamp instead of a stale package list.

     A completed exclusive flow also leaves the record. The files shelf is the
     last step of that visit: once it closes there is nothing left to do on the
     retired record, and leaving the focused beat open was the stale state. The
     archive is repainted first (while the sheet still covers it), so the tile
     that the closing cover flies home onto is already wearing its claimed
     stamp, and the buyer re-enters through YOUR FILES if they need the files
     again. Cancelled gates and the owned re-open keep the sheet exactly as the
     visitor left it. */
  document.addEventListener("kyrolll:gate-closed", (event) => {
    const detail = (event && event.detail) || {};
    focusPacks.querySelectorAll("[data-yx-pack-row]").forEach((row) => {
      row.classList.remove("is-selected");
      const button = row.querySelector("[data-yx-pack]");
      if (button) button.setAttribute("aria-expanded", "false");
    });
    window.setTimeout(() => {
      const beat = state.beat;
      const sameRecord = !!beat && (!detail.beatId || beat.id === detail.beatId);
      renderGrid();
      renderCalendar();
      if (!sameRecord) return;
      if (detail.claimCompleted) { closeFocus(true); return; }
      if (isLocked(beat)) renderFocus(beat, true);
    }, 360);
  });

  /* The owned record's files row behaves like a package row: the shelf grows
     inside the row itself, and a second tap closes it again. */
  focusPacks.addEventListener("click", (event) => {
    const button = event.target.closest("[data-yx-owned-files]");
    if (!button || !state.beat) return;
    const row = button.closest("[data-yx-pack-row]");
    if (!row || !window.KYROlll_DOWNLOADS || !window.KYROlll_DOWNLOADS.openOwnedFiles) return;
    const open = row.classList.contains("is-selected");
    if (open) {
      window.KYROlll_DOWNLOADS.closeGate();
      return;
    }
    focusPacks.querySelectorAll("[data-yx-pack-row]").forEach((other) => {
      const selected = other === row;
      other.classList.toggle("is-selected", selected);
      const trigger = other.querySelector("[data-yx-pack], [data-yx-owned-files]");
      if (trigger) trigger.setAttribute("aria-expanded", selected ? "true" : "false");
    });
    window.KYROlll_DOWNLOADS.openOwnedFiles(state.beat.id, "exclusive", {
      host: row.querySelector("[data-gate-host]")
    });
  });

  focus.querySelectorAll("[data-yx-close]").forEach((button) => {
    button.addEventListener("click", () => closeFocus(true));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !state.beat) return;
    if (document.documentElement.classList.contains("gate-open")) return;
    closeFocus(true);
  });

  window.addEventListener("popstate", () => syncFromUrl(false));

  syncFocusTop();
  window.addEventListener("resize", syncFocusTop);

  renderGrid();
  renderArtGrid();
  renderCalendar();

  /* The legacy ?beat= route is folded into the current focus view. The URL is
     replaced in place with the canonical ?focus=<slug>, or / when the value
     does not resolve, while the page stays noindex, follow for this visit. */
  let legacyBeat = null;
  if (state.legacyRoute) {
    const routed = legacyBeatId && HELPERS.beatById ? HELPERS.beatById(legacyBeatId) : null;
    legacyBeat = routed
      ? newest.find((item) => item.id === routed.id)
      : newest.find((item) => item.id === legacyBeatId || item.slug === legacyBeatId);
    const url = new URL(location.href);
    url.pathname = "/";
    url.searchParams.delete("beat");
    url.searchParams.delete("view");
    url.searchParams.delete("artwork");
    if (legacyBeat) {
      url.searchParams.set("focus", legacyBeat.slug || legacyBeat.id);
      history.replaceState({ focus: legacyBeat.slug || legacyBeat.id, view: "beat", legacy: true }, "", url.pathname + url.search);
    } else {
      url.searchParams.delete("focus");
      history.replaceState({ view: "beats", legacy: true }, "", url.pathname + url.search);
    }
  }

  const startInArt = !state.legacyRoute && (params.get("view") === "artwork" || params.has("artwork"));
  const rawStartView = state.legacyRoute ? null : params.get("view");
  const startInTools = !state.legacyRoute && !startInArt && (rawStartView === "tools" || rawStartView === "releases" || rawStartView === "release" || rawStartView === "plugin-drop");
  const startInCalendar = !state.legacyRoute && !startInArt && !startInTools
    && (rawStartView === "calendar" || rawStartView === "schedule" || rawStartView === "drops");
  setView(startInArt ? "art" : startInTools ? "tools" : startInCalendar ? "calendar" : "beats", false, false);
  if (startInTools && rawStartView !== "tools") {
    const url = new URL(location.href);
    url.searchParams.set("view", "tools");
    history.replaceState({ view: "tools" }, "", url.pathname + url.search);
  }
  if (startInCalendar && rawStartView !== "calendar") {
    const url = new URL(location.href);
    url.searchParams.set("view", "calendar");
    history.replaceState({ view: "calendar" }, "", url.pathname + url.search);
  }
  if (state.legacyRoute) {
    if (legacyBeat) openItem(legacyBeat.slug || legacyBeat.id, false);
  } else if (startInArt && params.get("artwork")) openArtwork(params.get("artwork"), false);
  else if (!startInArt && !startInTools && params.get("focus")) openItem(params.get("focus"), false);

  // Exposed for the smoke check and for the room's old callers, without making
  // any of this a public contract.
  window.KYROlll_ARCHIVE = {
    open: (id) => openItem(id, true),
    openArtwork: (id) => openArtwork(id, true),
    view: (name) => setView(name, true),
    close: () => closeFocus(true),
    get focused() { return state.beat ? state.beat.id : null; },
    get currentView() { return state.view; },
  };
})();
