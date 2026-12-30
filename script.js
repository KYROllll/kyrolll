// The catalog is shared by every page (catalog.js) so the store and the
// download layer all read the same beats, packages and file paths.
const CATALOG = window.KYROlll_CATALOG || [];

const $ = (id) => document.getElementById(id);

/* The head belongs to the record the URL actually opened. The legacy beat
   detail renderer is retired, and storefront.js owns every beat, focus, view
   and archive head, so this renderer never fights it for the same tags. */
function paintSeo(beat, detail, params) {
  const seo = window.KYROlll_SEO;
  if (!seo || window.KYROlll_LEGACY_BEAT) return;
  if (detail) {
    if (beat) seo.beat(beat);
    else seo.notFound();
    return;
  }
  if (!params.has("view") && !params.has("focus") && !params.has("artwork") && !params.has("beat")) seo.home();
}

const attr = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const titleHTML = (value) => attr(value).replace(/\bkyrolll\b/gi, '<span class="brand-name">kyrolll</span>');

// A navigation can happen while a gate is still mounted (a deep link, the back
// button), and the scroll lock belongs to `downloads.js`: it is released by
// closing the dialog, which also resets the offset it pinned. Wiping the inline
// styles from here instead left the document unpinned while `gate-open` was
// still set — a frozen page with a dialog on it.
function unlockScroll() {
  const downloads = window.KYROlll_DOWNLOADS;
  if (downloads && downloads.closeGate) downloads.closeGate();
  document.body.style.cssText = '';
  document.documentElement.style.cssText = '';
}

/* ------------------------------------------------------- catalog scroll memory
   The store is a single page: opening a beat rewrites the URL and rebuilds the
   grid, and going back would otherwise dump the visitor at the top of a long
   catalog. The offset is remembered in `sessionStorage` (this tab only, gone
   when the tab closes) the moment a tile is opened, and restored — not smoothed
   — when the catalog comes back. `history.scrollRestoration = "manual"` keeps
   the browser's own idea of the entry's scroll from fighting the restore. This
   is the only thing the storefront writes down; no gate state or address is
   ever stored. */
const CATALOG_SCROLL_KEY = "kyrolll_catalog_scroll";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

function readCatalogScroll() {
  try {
    const raw = sessionStorage.getItem(CATALOG_SCROLL_KEY);
    if (raw === null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch (err) {
    return null;
  }
}

function rememberCatalogScroll() {
  if (new URLSearchParams(location.search).has("beat")) return;
  try {
    sessionStorage.setItem(CATALOG_SCROLL_KEY, String(Math.max(0, Math.round(window.scrollY))));
  } catch (err) {
    /* Private modes can refuse storage; the store still works without memory. */
  }
}

/* Land on the remembered offset immediately (never a smooth scroll — the
   visitor asked to go back, not to watch the page travel), then reapply on the
   next frame in case the freshly rebuilt grid settled after the first write. */
function restoreCatalogScroll() {
  const top = readCatalogScroll();
  if (top === null) return false;
  const apply = () => window.scrollTo({ top, behavior: "instant" });
  apply();
  requestAnimationFrame(apply);
  return true;
}

const grid = $("grid");
const previewPlayer = new BeatPreviewPlayer(grid);
/* The vinyl reveal: the record stays tucked behind the sleeve for this long (the
   beat card's own 0.8 s fade finishes well inside it), then style.css transitions
   it out over 1 s. Under reduced motion the tuck is skipped entirely (see the
   media query), so adding the class is a harmless no-op there. */
const VINYL_REVEAL_DELAY_MS = 1350;
let vinylTimer = 0;
window.addEventListener("pagehide", () => previewPlayer.stop());

function specLine(beat) {
  return `${beat.bpm} BPM // ${String(beat.key).toUpperCase()}`;
}

/* Every record is the same photographed pressing (style.css paints the disc), so
   there is no per-beat palette to derive. The centre label is the original
   kyrolll logo art — the white flower on its own black plate — and the record is
   always a kyrolll record, never a pasted-on cover. The PNG is the label art in
   every browser (no WebGL stage on the record), and it is a static print. */
const VINYL_LABEL_ART = "assets/kyrolll-flower-label.png";
/* The claimed card's archive seal is the same captured resting flower the hero
   hands off from — a transparent render, so it can sit over the cover art as a
   stamp without a plate or a recolour. */
const EXCLUSIVE_STAMP_ART = "assets/kyrolll-flower-rest.png?v=5";

/* The scheduled-release clock lives in catalog.js: a beat with a future
   `releaseAt` is a *scheduled drop*. Until it lands the store paints the tile
   with a live countdown pill where the button sits, and the beat page with no
   player plus an inert LOCKED control; the second the clock reaches zero
   `refreshReleaseWatch` rebuilds the grid in place, so the full player and the
   drawer appear with no reload. */
function releasePending(beat) {
  const h = window.KYROlll_HELPERS;
  return !!(h && h.isReleased && !h.isReleased(beat));
}
function countdownText(beat) {
  const h = window.KYROlll_HELPERS;
  return (h && h.msUntilRelease && h.formatCountdown) ? h.formatCountdown(h.msUntilRelease(beat)) : "00:00:00";
}
function releaseLabel(beat) {
  const h = window.KYROlll_HELPERS;
  return (h && h.releaseLabel && h.releaseLabel(beat)) || "DROPPING SOON";
}
/* Exclusive rights are gone the moment that license is signed for: the beat is
   claimed for good and the storefront retires its public player, its countdown
   and every lease behind one secured status. The claim is global (catalog.js
   reads the shared seed and the live claim bus), so the same status paints on
   every device, every page and after every reload. */
function exclusiveLocked(beat) {
  const h = window.KYROlll_HELPERS;
  return !!(beat && h && h.isExclusiveLocked && h.isExclusiveLocked(beat.id));
}
function exclusiveOwned(beat) {
  const h = window.KYROlll_HELPERS;
  return !!(beat && h && h.isExclusiveOwned && h.isExclusiveOwned(beat.id));
}
function exclusiveStampHTML(className) {
  /* `data-flower-skip` keeps `flower-spinner.js` from treating the badge mark as
     the cover's own load: the cover is what the wait belongs to, and the mark
     must never hide it. */
  return `<span class="${className}" aria-hidden="true"><img src="${EXCLUSIVE_STAMP_ART}" alt="" width="1040" height="1040" loading="lazy" decoding="async" data-flower-skip></span>`;
}
/* The signature badge is the whole download area of a claimed beat: no button,
   no package menu, no drawer. One small flower mark and two quiet lines on a
   hairline plate — the ownership is the object, not a disabled control. */
function exclusiveBadgeHTML(compact, owned) {
  const kicker = owned ? "PRIVATE MASTER // YOURS" : "EXCLUSIVE RIGHTS // ARCHIVED";
  const label = owned ? "OWNED" : "CLAIMED / SOLD OUT";
  return `<span class="exclusive-badge${compact ? " exclusive-badge--compact" : ""}${owned ? " exclusive-badge--owned" : ""}" data-exclusive-lock="${owned ? "owned" : "sold-out"}" role="status" aria-label="${attr(kicker)} - ${attr(label)}">
          ${exclusiveStampHTML("exclusive-badge__seal")}
          <span class="exclusive-badge__body">
            <span class="exclusive-badge__kicker">${kicker}</span>
            <span class="exclusive-badge__text">${attr(label)}</span>
          </span>
        </span>`;
}
/* The countdown pill: one universal label plus a timer that ticks in place.
   The label never carries a clock hour — the live HH:MM:SS beside it is the only
   time shown, so a visitor in any timezone reads the same thing. On the catalog
   tile the pill is the whole action slot; on the beat page it sits above the
   inert LOCKED control (`lockedButtonHTML`). */
function countdownBadgeHTML(beat, large) {
  return `<span class="drop-countdown${large ? " drop-countdown--lg" : ""}" data-release-countdown role="timer" aria-live="off">
          <span class="drop-countdown__dot" aria-hidden="true"></span>
          <span class="drop-countdown__label">${attr(releaseLabel(beat))}</span>
          <span class="drop-countdown__time" data-countdown="${attr(beat.id)}">${countdownText(beat)}</span>
        </span>`;
}
/* The player slot on a scheduled drop's own page: a quiet locked pane. The
   countdown itself lives in the action slot (see `actionsSlotHTML`), so it is
   never repeated up here. */
function dropLockedHTML() {
  return `<div class="drop-locked" data-state="locked">
        <p class="drop-locked__note">THE FULL PLAYER UNLOCKS AUTOMATICALLY THE SECOND THE CLOCK HITS ZERO — NO RELOAD NEEDED.</p>
      </div>`;
}

/* `preload="auto"` on a beat page so the preview is buffered before the first
   tap — a cold range request was the initial play stutter. The home route's
   pre-rendered card stays on `metadata` (see index.html) and is removed before
   it can fetch, so only the beat a visitor is actually looking at warms. A 404
   or an unsupported codec still lands on the player's own retry/error state,
   which is why the path lives in `catalog.js`. */
function previewHTML(beat) {
  if (!beat.preview) return '<p class="beat-preview__unavailable">PREVIEW COMING SOON</p>';
  const title = attr(beat.title);
  const helpers = window.KYROlll_HELPERS || {};
  const previewSrc = helpers.previewUrl ? helpers.previewUrl(beat) : beat.preview;
  return `<div class="beat-preview" data-title="${title}" data-state="idle">
    <audio class="beat-preview__audio" src="${attr(previewSrc)}" preload="none"></audio>
    <span class="beat-preview__tonearm" aria-hidden="true">
      <svg viewBox="0 0 30 30" focusable="false"><circle cx="24" cy="6" r="4.2"/><circle cx="24" cy="6" r="1.4" fill="currentColor" stroke="none"/><path d="M24 6 14 17l-4.5 3.5"/><rect x="6.6" y="18.6" width="5.2" height="3.4" rx="0.8" fill="currentColor" stroke="none" transform="rotate(-38 9.2 20.3)"/></svg>
    </span>
    <button type="button" class="beat-preview__toggle" aria-label="Play preview: ${title}" aria-pressed="false">
      <span class="beat-preview__platter" aria-hidden="true"><span class="beat-preview__platter-disc"></span><span class="beat-preview__platter-label"></span></span>
      <svg class="beat-preview__play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
      <svg class="beat-preview__pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>
    </button>
    <div class="beat-preview__details">
      <span class="beat-preview__track">
        <input class="beat-preview__seek" type="range" min="0" max="100" step="0.1" value="0" disabled aria-label="Seek preview: ${title}">
        <span class="beat-preview__seek-glow" aria-hidden="true"></span>
      </span>
      <span class="beat-preview__time">0:00 / --:--</span>
    </div>
    <span class="beat-preview__status" role="status">AUDIO PREVIEW</span>
  </div>`;
}

// One "DOWNLOAD FREE" trigger per beat; it opens the three-package menu (see
// downloads.js). `compact` is the trimmed catalog-tile variant.
function downloadTriggerHTML(beat, compact) {
  return `<button type="button" class="download-trigger${compact ? " download-trigger--compact" : ""}" data-download-trigger data-beat-id="${attr(beat.id)}" aria-haspopup="menu" aria-expanded="false">
        <span class="download-trigger__label">DOWNLOAD FREE</span><span class="download-trigger__caret" aria-hidden="true">▾</span>
      </button>`;
}

/* The inert "LOCKED" control that stands in for the button on a scheduled drop's
   own page. It carries no `data-download-trigger`, so the delegated drawer
   listener ignores it entirely — the packages are unreachable until the clock
   lands and the card is rebuilt. The catalog tile never renders it: there the
   countdown pill is the action slot on its own (see `actionsSlotHTML`). */
function lockedButtonHTML(beat) {
  return `<button type="button" class="download-trigger download-trigger--locked" data-release-pending="true" data-beat-id="${attr(beat.id)}" aria-disabled="true" disabled>
        <span class="download-trigger__label">LOCKED</span>
      </button>`;
}

/* Anonymous interaction analytics (no email collection). Best-effort only. */
function trackEvent(event, details) {
  const api = window.KYROlll_EVENTS;
  if (api && typeof api.track === "function") api.track(event, details);
}

/* A calendar subscription for a scheduled beat. The relay feed keeps the
   subscription live; no one-off .ics file is downloaded and no download path
   or asset URL is ever included. */
function beatCalendarHTML(beat) {
  const helpers = window.KYROlll_HELPERS || {};
  const sub = helpers.calendarSubscription ? helpers.calendarSubscription("all") : null;
  if (!sub || !sub.feed) {
    return `<button type="button" class="drop-calendar" data-beat-calendar="${attr(beat.id)}">ADD TO CALENDAR</button>`;
  }
  const sync = typeof helpers.calendarSyncMarkup === "function" ? helpers.calendarSyncMarkup(sub.feed) : "";
  return `<button type="button" class="drop-calendar" data-beat-calendar="${attr(beat.id)}" aria-expanded="false" aria-controls="beat-calendar-sub">ADD TO CALENDAR</button>
        <div class="yx-calendar-sub" id="beat-calendar-sub" data-beat-calendar-sub="${attr(beat.id)}" hidden>
          <div class="yx-calendar-sub__panel">
            <a class="yx-calendar-sub__link" href="${attr(sub.webcal)}" data-beat-calendar-apple>APPLE / IOS / MACOS</a>
            <a class="yx-calendar-sub__link" href="${attr(sub.google)}" target="_blank" rel="noopener noreferrer" data-beat-calendar-google>GOOGLE CALENDAR</a>
            <button class="yx-calendar-sub__link yx-calendar-sub__copy" type="button" data-calendar-copy="${attr(sub.feed)}">COPY URL</button>
            ${sync}
            <p class="yx-calendar-sub__note">${attr(sub.note)}</p>
          </div>
        </div>`;
}

/* Measured height/opacity/translate open and close for the legacy beat card
   calendar chooser, matching the archive focus sheet. */
var CAL_SUB_FALLBACK_MS = 520;
function stopBeatCalendarReveal(panel) {
  if (!panel || !panel.__calendarRevealFrame) return;
  window.cancelAnimationFrame(panel.__calendarRevealFrame);
  panel.__calendarRevealFrame = 0;
}
function beatCalendarRevealTop(panel) {
  var target = panel.querySelector(".yx-calendar-sync") || panel;
  var rect = target.getBoundingClientRect();
  var viewport = window.innerHeight || document.documentElement.clientHeight;
  var maxScroll = Math.max(0,
    Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - viewport);
  var fullyVisible = rect.top >= 8 && rect.bottom <= viewport - 8;
  var top = Math.max(0, Math.min(maxScroll, window.scrollY + rect.top - 8));
  return { target: target, rect: rect, fullyVisible: fullyVisible, top: top };
}
function revealBeatCalendarPanel(panel) {
  if (!panel) return;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var spot = beatCalendarRevealTop(panel);
  if (!spot.fullyVisible) {
    window.scrollTo({ top: spot.top, behavior: reduced ? "auto" : "smooth" });
  }
}
/* The beat card also expands from height 0, so follow the growing page with
   the expansion itself instead of waiting for the transition to end. */
function followBeatCalendarReveal(panel) {
  if (!panel) return;
  stopBeatCalendarReveal(panel);
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;
  var step = function () {
    panel.__calendarRevealFrame = 0;
    if (panel.hidden || !panel.classList.contains("is-open")) return;
    var spot = beatCalendarRevealTop(panel);
    if (!spot.fullyVisible && Math.abs(spot.top - window.scrollY) > 0.5) {
      window.scrollTo(0, spot.top);
    }
    if (panel.style.height !== "auto") {
      panel.__calendarRevealFrame = window.requestAnimationFrame(step);
    }
  };
  panel.__calendarRevealFrame = window.requestAnimationFrame(step);
}
function setBeatCalendarPanel(panel, open) {
  if (!panel) return;
  stopBeatCalendarReveal(panel);
  window.clearTimeout(panel.__calendarTimer);
  panel.__calendarTimer = 0;
  if (panel.__calendarEnd) {
    panel.removeEventListener("transitionend", panel.__calendarEnd);
    panel.__calendarEnd = null;
  }
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finish = function () {
    stopBeatCalendarReveal(panel);
    if (open) {
      if (panel.classList.contains("is-open")) {
        panel.style.height = "auto";
        revealBeatCalendarPanel(panel);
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
    if (reduced) {
      panel.classList.add("is-open");
      panel.style.height = "auto";
      revealBeatCalendarPanel(panel);
      return;
    }
    var current = panel.getBoundingClientRect().height;
    panel.classList.remove("is-open");
    panel.style.height = current + "px";
    void panel.offsetHeight;
    panel.classList.add("is-open");
    panel.style.height = panel.scrollHeight + "px";
    followBeatCalendarReveal(panel);
  } else {
    if (panel.hidden) return;
    panel.inert = true;
    if (reduced) {
      panel.classList.remove("is-open");
      panel.style.height = "";
      panel.hidden = true;
      return;
    }
    var from = panel.getBoundingClientRect().height || panel.scrollHeight;
    panel.classList.remove("is-open");
    panel.style.height = from + "px";
    void panel.offsetHeight;
    panel.style.height = "0px";
  }
  var onEnd = function (event) {
    if (event.target !== panel || event.propertyName !== "height") return;
    cleanup();
    finish();
  };
  var cleanup = function () {
    panel.removeEventListener("transitionend", onEnd);
    if (panel.__calendarEnd === onEnd) panel.__calendarEnd = null;
    window.clearTimeout(panel.__calendarTimer);
    panel.__calendarTimer = 0;
  };
  panel.__calendarEnd = onEnd;
  panel.addEventListener("transitionend", onEnd);
  panel.__calendarTimer = window.setTimeout(function () {
    cleanup();
    finish();
  }, CAL_SUB_FALLBACK_MS);
}

function trackBeatCalendarPick(beat, method) {
  const helpers = window.KYROlll_HELPERS || {};
  const sub = helpers.calendarSubscription ? helpers.calendarSubscription("all") : {};
  trackEvent("ics_download", {
    surface: "beat card",
    category: "beats",
    itemSlug: String((beat && (beat.slug || beat.id)) || ""),
    itemName: String((beat && beat.title) || ""),
    metadata: {
      kind: "beat",
      channel: sub.channel || "all",
      method: method,
      feed: sub.feed || ""
    }
  });
}

function downloadActionsHTML(beat, compact) {
  if (compact) return `<div class="catalog-tile__actions">${downloadTriggerHTML(beat, true)}</div>`;
  return `<div class="download-actions">${downloadTriggerHTML(beat, false)}</div>
        <p class="download-hint">EVERY BEAT IS FREE · EMAIL + LICENSE · INSTANT DOWNLOAD</p>`;
}

/* The action slot, where the "DOWNLOAD FREE" button normally sits. While a drop
   counts down a catalog tile shows the countdown pill alone, and the beat page
   shows the pill with the inert LOCKED control beneath it; the moment the clock
   lands the slot becomes the live trigger. */
function actionsSlotHTML(beat, compact) {
  if (exclusiveLocked(beat)) {
    const badge = exclusiveBadgeHTML(!!compact, exclusiveOwned(beat));
    return compact
      ? `<div class="catalog-tile__actions catalog-tile__actions--exclusive-locked">${badge}</div>`
      : `<div class="download-actions download-actions--secured">${badge}</div>`;
  }
  if (releasePending(beat)) {
    const pill = countdownBadgeHTML(beat, !compact);
    return compact
      ? `<div class="catalog-tile__actions">${pill}</div>`
      : `<div class="download-actions">${pill}</div>
        ${lockedButtonHTML(beat)}
        ${beatCalendarHTML(beat)}`;
  }
  return downloadActionsHTML(beat, compact);
}

function beatDetailInner(beat) {
  const locked = exclusiveLocked(beat);
  const owned = locked && exclusiveOwned(beat);
  const pending = !locked && releasePending(beat);
  const deckHint = !pending && beat.preview
    ? '<p class="vinyl-hint" aria-hidden="true">DRAG THE RECORD ONTO THE PLAYER</p>'
    : "";
  const meta = locked
    ? `<div class="card__specs">${specLine(beat)} // ${owned ? "OWNED / YOURS" : "CLAIMED / SOLD OUT"}</div>`
    : pending
      ? `<div class="card__specs">${specLine(beat)} // SCHEDULED DROP</div>`
      : `<div class="card__specs">${specLine(beat)} // UNTAGGED AUDIO</div>`;
  return `
    <section class="beat-detail__content beat-detail__info" aria-label="Beat details and free downloads">
      <div class="card__meta beat-detail__head">
        <div class="card__name">
          <h1 class="card__title-link beat-detail__title">
              <span>${titleHTML(beat.title)}</span>
          </h1>
        </div>
        ${meta}
      </div>
      ${pending ? dropLockedHTML() : previewHTML(beat)}
      <div class="card__actions">
        ${actionsSlotHTML(beat, false)}
      </div>
      <div class="beat-detail__gate" data-gate-host hidden></div>
    </section>
    <div class="beat-detail__artwork-wrap">
      <figure class="beat-detail__artwork">
        <img src="${attr(beat.img)}" alt="${attr(beat.title)} cover art" width="1024" height="1024" decoding="async" fetchpriority="high">
      </figure>
      <div class="vinyl-record" aria-hidden="true">
        <span class="vinyl-record__logo-frame" aria-hidden="true">
          <img class="vinyl-record__logo" src="${attr(VINYL_LABEL_ART)}" alt="" width="1024" height="1024" fetchpriority="high" decoding="sync">
        </span>
      </div>
      ${deckHint}
    </div>`;
}

const byNewest = (a, b) => CATALOG.indexOf(b) - CATALOG.indexOf(a);

/* Land on the beat card with the return rail already pinned in plain sight.
   `scrollIntoView` was the wrong tool here: it defers to the browser's own
   scroll machinery (and to `scroll-behavior`), so on a cold load the card could
   settle first and the rail only arrive a frame or two later, or the rail's own
   height could end up under the browser chrome. The landing is now one explicit
   instant `window.scrollTo` aimed at the card's document offset minus the rail
   so the rail and the first line of the title are both on screen immediately. */
function scrollToBeatDetail() {
  const card = grid.querySelector(".beat-detail");
  if (!card) return;
  const nav = $("beat-navigation");
  const navHeight = nav && !nav.hidden ? nav.getBoundingClientRect().height : 0;
  const top = card.getBoundingClientRect().top + window.scrollY - navHeight;
  const target = Math.max(0, top);
  // A resize that leaves the card where it already is needs no scroll write.
  if (Math.abs(window.scrollY - target) < 1) return;
  window.scrollTo({ top: target, behavior: "instant" });
}

/* Land exactly twice: once in the swap task and once on the following frame.
   The detail artwork is sized by reserved square geometry before image bytes
   arrive, and the record is absolutely positioned, so the old body-size
   observer only added repeated viewport movement after an otherwise stable
   landing. */
function landOnBeatDetail() {
  scrollToBeatDetail();
  requestAnimationFrame(scrollToBeatDetail);
}

/* The catalog, beat card and fallback panel all share one grid element. Preserve
   its outgoing box while the destination fragment is built: this prevents the
   intermediate zero-height state that made the footer and following content
   snap when the old grid was cleared before its replacement was appended. */
let gridDeckTimer = 0;
function lockGridDeck() {
  if (!grid) return;
  const rect = grid.getBoundingClientRect();
  grid.dataset.gridDeckHeight = String(Math.ceil(rect.height));
  grid.dataset.gridDeckWidth = String(Math.ceil(rect.width));
  grid.style.minHeight = `${Math.ceil(rect.height)}px`;
  grid.style.minWidth = `${Math.ceil(rect.width)}px`;
}
function releaseGridDeckSoon() {
  if (!grid) return;
  window.clearTimeout(gridDeckTimer);
  gridDeckTimer = window.setTimeout(() => {
    grid.style.minHeight = "";
    grid.style.minWidth = "";
  }, 180);
}
window.addEventListener("resize", releaseGridDeckSoon);

function buildGrid() {
  previewPlayer.stop();
  clearTimeout(vinylTimer);
  clearReleaseWatch();
  /* The package drawer lives on `<body>` (see downloads.js), so replacing the
     grid would no longer take it with it: close it before the re-render, or a
     back/forward that rebuilds the catalog could leave a stale drawer on screen. */
  if (window.KYROlll_DOWNLOADS) window.KYROlll_DOWNLOADS.closeMenu();
  lockGridDeck();
  const params = new URLSearchParams(location.search);
  /* The legacy ?beat= route is unified into the storefront focus view, so this
     renderer only maintains the hidden legacy home grid. */
  const detail = false;
  const list = [...CATALOG].sort(byNewest);
  const nextCards = document.createDocumentFragment();
  document.documentElement.classList.toggle("beat-page", detail);
  grid.classList.toggle("grid--detail", detail);
  const beatNav = $("beat-navigation");
  if (beatNav) beatNav.hidden = !detail;
  const catalogHeading = $("catalog-heading");
  if (catalogHeading) catalogHeading.hidden = detail;
  grid.setAttribute("aria-label", detail ? "Beat details" : "Available beats");

  paintSeo(detail && list.length ? list[0] : null, detail, params);

  if (!list.length) {
    const panel = document.createElement("article");
    panel.className = "grid-closed";
    panel.innerHTML = detail
      ? '<div class="grid-closed__box"><div class="grid-closed__title">BEAT NOT FOUND</div><p><a href="index.html#catalog">VIEW ALL BEATS →</a></p></div>'
      : '<div class="grid-closed__box"><div class="grid-closed__title">NO BEATS AVAILABLE</div><p>CHECK BACK FOR NEW BEATS.</p></div>';
    nextCards.appendChild(panel);
    grid.replaceChildren(nextCards);
    releaseGridDeckSoon();
    refreshReleaseWatch();
    return;
  }

  list.forEach((beat) => {
    const card = document.createElement("article");
    card.id = "card-" + beat.id;
    if (detail) {
      card.className = "beat-detail";
      card.innerHTML = beatDetailInner(beat);
    } else {
      const locked = exclusiveLocked(beat);
      const owned = locked && exclusiveOwned(beat);
      const pending = !locked && releasePending(beat);
      card.className = "catalog-tile" + (locked
        ? " catalog-tile--exclusive-locked" + (owned ? " catalog-tile--exclusive-owned" : "")
        : pending ? " catalog-tile--pending" : "");
      card.innerHTML = `<a class="catalog-tile__link" href="index.html?focus=${encodeURIComponent(beat.slug || beat.id)}" aria-label="View ${attr(beat.title)}">
        <span class="catalog-tile__art"><img src="${attr(beat.img)}" alt="" width="1024" height="1024" loading="lazy" decoding="async"></span>
        <span class="catalog-tile__title">${beat.title}</span>
      </a>
      ${actionsSlotHTML(beat, true)}`;
    }
    nextCards.appendChild(card);
  });
  grid.replaceChildren(nextCards);
  // A freshly rendered card's artwork starts fetching right now: hand the new
  // images to the flower indicator so the wait is branded instead of blank.
  if (window.KYROlll_FLOWER_SPINNER) window.KYROlll_FLOWER_SPINNER.watch(grid);
  if (detail) {
    // The card fades in first; a beat later the record slides out from behind
    // the sleeve. The class only ever *adds* the exposed state — the tucked
    // state is the element's initial one, so there is no pre-render flash.
    // A claimed beat keeps its record, so the reveal runs there too.
    const detailCard = grid.querySelector('.beat-detail');
    if (detailCard && detailCard.querySelector('.vinyl-record')) {
      /* The reveal is timed from the moment the visitor can actually see the
         card: the loading veil first (it waits on the hero's flower), then the
         card's own fade. Timing it from card build made the slide play behind
         the veil on a cold load, and the ~1.35 s window started while the main
         thread was still compiling the flower. */
      clearTimeout(vinylTimer);
      let armed = false;
      const reveal = () => {
        if (armed) return;
        armed = true;
        vinylTimer = setTimeout(() => detailCard.classList.add("vinyl-open"), VINYL_REVEAL_DELAY_MS);
      };
      if (document.documentElement.classList.contains("preloader-armed")) {
        document.addEventListener("kyrolll:preloader-done", reveal, { once: true });
      } else {
        reveal();
      }
    }
    // Land directly on the beat card instead of the top of the page.
    landOnBeatDetail();
  }
  releaseGridDeckSoon();
  refreshReleaseWatch();
}

/* --------------------------------------------------------------- the drop watch
   A scheduled drop counts down in place. One interval ticks every countdown in
   the grid; a precise timeout aimed at the earliest release rebuilds the catalog
   the moment that instant passes, so the full player and the download drawer
   appear live — no reload, no redeploy. `buildGrid` calls this last, and a
   rebuild with nothing left pending simply leaves the watch off. */
let releaseInterval = 0;
let releaseTimeout = 0;
function clearReleaseWatch() {
  clearInterval(releaseInterval);
  clearTimeout(releaseTimeout);
  releaseInterval = 0;
  releaseTimeout = 0;
}
/* A drop with `autoOpenOnRelease` opens its own action the instant it lands:
   the detailed card is already on screen, so the download menu unfolds under
   its trigger (the storefront home auto-opens the focused record instead). */
function autoOpenReleasedBeat(beat) {
  if (!beat || !beat.autoOpenOnRelease) return;
  if (typeof window.dispatchEvent === "function" && typeof window.CustomEvent === "function") {
    window.dispatchEvent(new window.CustomEvent("kyrolll:release-unlocked", {
      detail: { beatId: beat.id, slug: beat.slug }
    }));
  }
  const api = window.KYROlll_DOWNLOADS;
  if (!api || typeof api.openMenu !== "function") return;
  const card = grid.querySelector('.beat-detail');
  if (!card) return;
  const trigger = card.querySelector('[data-download-trigger][data-beat-id="' + String(beat.id).replace(/"/g, '\\"') + '"]');
  if (trigger && !trigger.disabled) api.openMenu(trigger, beat.id);
}
function refreshReleaseWatch() {
  clearReleaseWatch();
  const h = window.KYROlll_HELPERS;
  if (!h || !h.isReleased) return;
  const pending = CATALOG.filter((beat) => !h.isReleased(beat));
  if (!pending.length) return;
  const pendingIds = new Set(pending.map((beat) => beat.id));
  let settled = false;
  const settleDue = () => {
    if (settled) return;
    settled = true;
    const autoBeats = pending.filter((beat) => h.isReleased(beat) && beat.autoOpenOnRelease);
    rebuildCatalog();
    autoBeats.forEach(autoOpenReleasedBeat);
  };
  const tick = () => {
    let due = false;
    grid.querySelectorAll("[data-countdown]").forEach((el) => {
      const beat = h.beatById(el.getAttribute("data-countdown"));
      if (!beat) return;
      if (h.isReleased(beat)) { due = true; return; }
      el.textContent = h.formatCountdown(h.msUntilRelease(beat));
    });
    if (pending.some((beat) => pendingIds.has(beat.id) && h.isReleased(beat))) due = true;
    if (due) settleDue();
  };
  tick();
  if (settled) return;
  releaseInterval = setInterval(tick, 1000);
  const waits = pending.map((beat) => h.msUntilRelease(beat));
  releaseTimeout = setTimeout(settleDue, Math.max(0, Math.min.apply(null, waits)) + 50);
}

function beatFromAnchor(anchor) {
  const clean = String(anchor || "").replace(/^#/, "");
  const direct = CATALOG.find((beat) => beat.id === clean || beat.slug === clean || `card-${beat.id}` === clean);
  if (direct) return direct.id;
  return null;
}

function handleDeepHash() {
  if (new URLSearchParams(location.search).has("beat")) return;
  const id = beatFromAnchor(location.hash);
  if (id && CATALOG.some((beat) => beat.id === id)) {
    unlockScroll();
    location.replace(`index.html?focus=${encodeURIComponent(id)}`);
  }
}

function rebuildCatalog() {
  const isHome = true;
  if (isHome) {
    unlockScroll();
    /* The 3D room's bundle is only fetched for the home route (see
       `KYROlll_loadRoom` in index.html), including when the SPA comes back
       from a beat detail. On a beat link the 568 KB never leaves the host. */
    if (typeof window.KYROlll_loadRoom === "function") window.KYROlll_loadRoom();
  }
  buildGrid();
}

/* A claim just sealed in the store is painted the moment it is recorded. While
   the success dialog is up (the claim is the last beat of every exclusive gate)
   the store is left alone: the flow is already leaving for the download page,
   and tearing the grid down under the dialog would only disturb that hand-off.
   The next render reads the claimed catalog entry. */
function repaintExclusiveClaims() {
  if (document.documentElement.classList.contains("gate-open")) return;
  /* A live claim must not yank a visitor away from where they already are:
     repaint in place and hand the scroll back exactly as it was. */
  const top = window.scrollY;
  rebuildCatalog();
  if (document.documentElement.classList.contains("beat-page")) {
    const restore = () => window.scrollTo({ top, behavior: "instant" });
    restore();
    requestAnimationFrame(restore);
  }
}
window.addEventListener("kyrolll:exclusive-locked", repaintExclusiveClaims);
/* Another tab, the shared seed or the live claim bus changed a claim:
   catalog.js re-projects the live entries and this page repaints them in
   place, so a claim made on any device retires the beat here without a reload. */
window.addEventListener("kyrolll:exclusive-claims", repaintExclusiveClaims);

window.addEventListener("DOMContentLoaded", () => {
  try {
    rebuildCatalog();
  } catch (err) {
    console.error("Catalog init error:", err);
    buildGrid();
  }
});
window.addEventListener("hashchange", handleDeepHash);
window.addEventListener("popstate", () => {
  /* Capture the route before rebuilding: a back/forward from a beat detail to
     the catalog is exactly the trip that should land on the remembered offset. */
  const wasDetail = document.documentElement.classList.contains("beat-page");
  unlockScroll();
  rebuildCatalog();
  if (wasDetail && !document.documentElement.classList.contains("beat-page")) {
    restoreCatalogScroll();
  }
});
handleDeepHash();

document.addEventListener("click", (e) => {
  const pick = e.target.closest("[data-beat-calendar-apple], [data-beat-calendar-google]");
  if (pick) {
    const host = pick.closest("[data-beat-calendar-sub]");
    const id = host ? host.getAttribute("data-beat-calendar-sub") : "";
    const beat = id && window.KYROlll_HELPERS && window.KYROlll_HELPERS.beatById
      ? window.KYROlll_HELPERS.beatById(id)
      : null;
    if (beat) trackBeatCalendarPick(beat, pick.hasAttribute("data-beat-calendar-apple") ? "apple" : "google");
    return;
  }
  const calendar = e.target.closest("[data-beat-calendar]");
  if (!calendar) return;
  e.preventDefault();
  const beat = (window.KYROlll_HELPERS && window.KYROlll_HELPERS.beatById)
    ? window.KYROlll_HELPERS.beatById(calendar.getAttribute("data-beat-calendar"))
    : null;
  if (!beat) return;
  const panel = document.getElementById("beat-calendar-sub");
  if (!panel) return;
  const open = !panel.classList.contains("is-open");
  setBeatCalendarPanel(panel, open);
  calendar.setAttribute("aria-expanded", open ? "true" : "false");
  trackEvent("button_click", {
    surface: "beat card",
    category: "beats",
    itemSlug: String(beat.slug || beat.id || ""),
    itemName: String(beat.title || ""),
    metadata: { control: "calendar-subscribe" }
  });
});

grid.addEventListener("click", (e) => {
  // The download trigger is delegated globally in downloads.js (the menu is
  // rendered on <body>), so only the tile link is handled here.
  const link = e.target.closest(".catalog-tile__link");
  if (link) {
    e.preventDefault();
    rememberCatalogScroll();
    unlockScroll();
    history.pushState(null, "", link.href);
    rebuildCatalog();
    return;
  }
});

const allBeatsLink = $("all-beats-link");
if (allBeatsLink) {
  /* The return control (`#all-beats-link`, the sticky ALL BEATS rail above the
     beat card) is the second way out of a beat page, and it is the one a visitor
     can reach at any scroll depth. It restores the saved catalog offset instead
     of dropping them at the top of the grid; a deep link with no saved offset
     falls back to the top of the catalog. */
  allBeatsLink.setAttribute("data-beat-back", "");
  allBeatsLink.addEventListener("click", (e) => {
    e.preventDefault();
    unlockScroll();
    history.pushState(null, "", e.currentTarget.href);
    rebuildCatalog();
    if (!restoreCatalogScroll()) $("grid").scrollIntoView({ block: "start", behavior: "auto" });
  });
}
