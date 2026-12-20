/* kyrolll — the free-download layer.
 *
 * Unifies the "DOWNLOAD FREE" package menu, the two-step gate (email + license
 * agreement) and the actual browser downloads. No cart, no checkout, no backend.
 *
 * SESSION RECORD — nothing is ever written down:
 * - no `localStorage`, no `sessionStorage`, no cookie and no unlock set;
 * - a package passed in this view is recorded in one plain in-page Map
 *   (`grants`), purely so callers can ask `isUnlocked`; the record is NEVER
 *   consulted to skip a step, and it evaporates with the page.
 * Every selection — including one this view already passed — re-opens the full
 * gate and re-requires REVIEW & SIGN; a reload, a new tab, a bookmark or a shared
 * link asks from scratch, and the address is never prefilled.
 *
 * THE DIALOG HAS ONE EXIT — its CANCEL button. The backdrop is inert and Escape
 * does nothing, so a stray tap or key can never close a gate mid-step or wipe a
 * signature in progress.
 *
 * STRICT GATING — the single exclusive package uses the same friction-free
 * two-step gate, and it asks for no social like, follow or subscribe:
 *   step 1  EMAIL + MANDATORY OPT-IN → submit
 *   step 2  REVIEW & SIGN: read the license terms, type a full name and sign
 *           → SIGN & UNLOCK → FILES + PDF.
 *
 * The REVIEW & SIGN stage only unlocks once the terms have actually been read to
 * the end AND the visitor has both typed a FULL NAME (first and last) and drawn
 * a genuine signature on the pad directly below it. There is one readiness state
 * — the full name is never a substitute for the drawing and the drawing is never
 * a substitute for the name — so no toggle can skip either half. A single word,
 * a blank line and a token dot are all refused
 * (`isFullName` / `drawingValid`), so there is no bypass to the files. The typed
 * full name always travels with the flow alongside the drawn strokes, and both
 * are what the PDF license stamps in its LICENSEE block (see `license-pdf.js`);
 * the customer signs on a clean field, never over the brand's flower.
 *
 * Files are handed over under their professional studio names —
 * `kyrolll - <BEAT> (<BPM> BPM - <KEY>).<ext>` — built from the beat's own
 * metadata, so an engineer can read the tempo and key off the filename.
 *
 * The only outbound request is the single analytics POST at SIGN & UNLOCK: a
 * real `fetch` POST to the configured provider (Formspree) with
 * `Accept: application/json` and a JSON body, so every complete download record
 * lands in the provider's dashboard. A failed post never blocks the files — they
 * are free — it is logged and the unlock continues.
 *
 * The address the visitor just typed, the signature and the exact license serial
 * minted at SIGN & UNLOCK are carried forward to `download.html` in that one
 * flow's query string (see `downloadUrl`), never stored.
 */
(function () {
  "use strict";

  try {
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  // The authoritative free-download form. `catalog.js` exposes the same URL as
  // `KYROlll_SITE.formspreeEndpoint`; this hardcoded fallback keeps every free
  // download on the `kyrolll — FREE DOWNLOADS` form even if a page ships without
  // that config, and a future paid form can live beside it without ever catching
  // a free beat by accident.
  const FREE_FORMSPREE_ENDPOINT = "https://formspree.io/f/mvkkkoew";
  function helpers() { return window.KYROlll_HELPERS || null; }
  function newsletterEndpoint() {
    const h = helpers();
    const configured = h && h.newsletterEndpoint ? h.newsletterEndpoint() : "";
    const site = window.KYROlll_SITE || {};
    return String(configured || site.formspreeEndpoint || FREE_FORMSPREE_ENDPOINT);
  }

  /* The one human-readable record of what the gate asked for. Every package
     uses the same two steps, so every free-download record says the same thing. */
  const GATE_STEP_SUMMARY = "EMAIL + LICENSE AGREEMENT";

  /* ------------------------------------------------------ low-level download */
  /* The GitHub Release hand-overs (every WAV and every stems archive) live on
     another origin, where a browser ignores the `download` attribute and saves
     whatever name GitHub stored for the asset. The media relay (`worker/`) hands
     the same bytes over with the exact studio filename the page shows, and
     `server.mjs` offers the same route locally at `/download-remote`. A HEAD at
     load decides whether the relay is live; when it is not, the direct GitHub
     link remains the fallback. */
  const REMOTE_ASSET_RE = /^https:\/\/github\.com\/KYROllll\/KYROlll\/releases\/download\//i;
  const REMOTE_ROUTE = "/download-remote";
  /* The relay is what makes a cross-origin WAV/stem save under the exact studio
     name. It is either the deployed Worker named by `window.KYROlll_MEDIA_RELAY`
     or, on a host that runs `server.mjs`, the same-origin `/download-remote`
     route. `?relay=<url>` overrides it for a one-off test. */
  function relayBase() {
    let configured = "";
    try {
      configured = String(window.KYROlll_MEDIA_RELAY || "");
      if (!configured && typeof location !== "undefined" && location.search) {
        configured = String(new URLSearchParams(location.search).get("relay") || "");
      }
    } catch (err) { configured = ""; }
    return String(configured || REMOTE_ROUTE).replace(/\/+$/, "");
  }
  const RELAY_BASE = relayBase();
  /* A same-origin host answers the probe itself; a deployed Worker answers 204
     too. A relay the store was explicitly configured with is used optimistically
     (a click can beat the probe), while the relative `/download-remote` route is
     only trusted once it answers. A failed probe turns the relay off and leaves
     the direct link as the fallback. */
  let remoteProxyReady = /^https?:\/\//i.test(RELAY_BASE);
  try {
    fetch(RELAY_BASE + "?probe=1", { method: "HEAD", cache: "no-store" })
      .then((res) => { remoteProxyReady = res.status === 204; })
      .catch(() => { /* the direct link stays the fallback */ });
  } catch (err) { /* the direct link stays the fallback */ }

  /* A same-origin file gets `dl`/`name` appended so the server can answer with
     `Content-Disposition: attachment` — the only reliable way to make a phone
     save an audio file instead of playing it inline. */
  function downloadHref(file, name) {
    if (REMOTE_ASSET_RE.test(file)) {
      if (remoteProxyReady) {
        return RELAY_BASE + "?url=" + encodeURIComponent(file) +
          (name ? "&name=" + encodeURIComponent(name) : "");
      }
      return file;
    }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(file)) return file;
    const query = "dl=1" + (name ? "&name=" + encodeURIComponent(name) : "");
    return file + (file.indexOf("?") === -1 ? "?" : "&") + query;
  }
  /* The cross-origin hand-overs cannot be read back by `fetch` — GitHub sends no
     CORS headers, so an opaque response has a zero-length body and saving it
     produced an empty file. They are never fetched here; the browser follows
     either GitHub's own direct link or the server's same-origin relay above. */
  function triggerDownload(href, name) {
    const resolved = downloadHref(href, name);
    /* With the relay live the response carries the exact studio filename in its
       `Content-Disposition`, so Safari saves it under the right name. Without
       the relay the browser follows GitHub's own link and uses the asset name,
       which is why the relay is the supported path on a static host. */
    fallbackDownload(resolved, name);
    showToast("DOWNLOAD STARTED — CHECK YOUR DOWNLOADS");
  }
  function fallbackDownload(href, name) {
    const link = document.createElement("a");
    link.href = href;
    if (name) link.download = name;
    link.rel = "noopener noreferrer";
    link.target = "_self";
    link.style.display = "none";
    document.body.appendChild(link);
    try { link.click(); } catch (err) { /* ignore */ }
    link.remove();
  }
  function downloadItem(item) {
    if (!item || !item.file) { showToast("DOWNLOAD UNAVAILABLE"); return; }
    triggerDownload(item.file, item.name || "");
  }

  /* ------------------------------------------------- professional file names
     A studio engineer should be able to read the tempo and the key straight
     off the filename, so every hand-over is renamed on the way out:
     `kyrolll - FLESH (130 BPM - AM).mp3`. Audio files take that convention
     exactly; a non-audio hand-over (the tracked-stems archive) uses the
     explicit studio name authored in `catalog.js`, so a zip is never mistaken
     for a take. Only the extension stays lowercase — everything else is in the
     store's ALL-CAPS voice. */
  const AUDIO_EXT = /^\.(mp3|wav|m4a|aac|aiff|aif|flac|ogg)$/i;
  function callName(beat) {
    const short = String((beat && beat.shortTitle) || "").trim();
    if (short) return short.toUpperCase();
    const title = String((beat && beat.title) || "").trim();
    const tail = title.split(/\s+-\s+/).pop() || "";
    return String(tail || (beat && beat.slug) || (beat && beat.id) || "BEAT").toUpperCase();
  }
  function proFileName(beat, item) {
    if (!beat || !item || !item.file) return (item && item.name) || "";
    const ext = (String(item.file).match(/\.[A-Za-z0-9]+$/) || [""])[0].toLowerCase();
    const stem = "kyrolll - " + callName(beat) + " (" + beat.bpm + " BPM - " +
      String(beat.key || "").toUpperCase() + ")";
    if (AUDIO_EXT.test(ext)) return stem + ext;
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(ext)) {
      const explicit = String(item.name || "").trim();
      if (explicit) return explicit;
      const parts = String(item.file).split(/[\\/]/);
      return parts[parts.length - 1] || ("COVER ART" + ext);
    }
    /* Stems and any other non-image hand-over always take the studio stem plus
       its label, so the save name can never drift away from the beat's own
       tempo/key metadata the way an authored alias (`steam-stems.zip`) did. */
    const label = String(item.label || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
    return (label ? stem + " - " + label : stem) + ext;
  }
  /* The files a package hands over, named for the studio. */
  function deliverablesFor(beatId, packageId) {
    const h = helpers();
    if (!h || !h.deliverablesFor) return [];
    const beat = h.beatById ? h.beatById(beatId) : null;
    return h.deliverablesFor(beatId, packageId).map((item) => {
      const name = proFileName(beat, item);
      return name ? Object.assign({}, item, { name: name }) : item;
    });
  }

  /* A compact, human-readable summary of the files unlocked by a package — the
     same shape the license promises: "MP3 + WAV + TRACKED STEMS + PDF LICENSE". */
  function packageFileSummary(beat, pack) {
    const files = deliverablesFor(beat.id, pack.id);
    const labels = files.map((item) => {
      const file = String((item && item.file) || "");
      if (/\.mp3$/i.test(file)) return "MP3";
      if (/\.wav$/i.test(file)) return "WAV";
      if (/\.zip$/i.test(file)) return "TRACKED STEMS";
      if (/\.(png|jpe?g|webp|gif|svg)$/i.test(file)) return "COVER ART";
      return String((item && item.label) || "FILE").toUpperCase();
    });
    labels.push("PDF LICENSE");
    return labels.filter((label, index) => labels.indexOf(label) === index).join(" + ");
  }

  /* Analytics helpers deliberately read only what is on the page at the moment
     SIGN & UNLOCK is clicked. Nothing is stored, and the same payload shape is
     produced whether the sign stage runs on the store or over a cold download
     page. */
  function analyticsDeviceType() {
    const touch = ((navigator && navigator.maxTouchPoints) || 0) > 0 ||
      !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    const width = Math.min(
      Number(window.innerWidth) || 0,
      Number(window.screen && window.screen.width) || Number(window.innerWidth) || 0
    );
    return (touch || (width > 0 && width <= 768)) ? "MOBILE" : "DESKTOP";
  }
  function analyticsSourcePage() {
    const path = String(window.location && window.location.pathname || "");
    const file = path.split("/").filter(Boolean).pop() || "";
    return file === "download.html" ? "download.html" : "index.html";
  }
  function localTimestamp(date) {
    const d = date || new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const offset = -d.getTimezoneOffset();
    const sign = offset >= 0 ? "+" : "-";
    const absolute = Math.abs(offset);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
      "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) +
      sign + pad(Math.floor(absolute / 60)) + ":" + pad(absolute % 60);
  }
  /* Mint the serial at SIGN & UNLOCK, before the download page exists. It travels
     in the flow URL and the page adopts it, so the Formspree record, the serial
     on screen and the serial printed in the PDF are the same string. On the
     store `license-pdf.js` is not loaded yet, so the fallback reproduces its
     exact `kyrolll-<year>-<SLUG>-<6 digits>` contract locally. */
  function makeLicenseSerial(beat) {
    const pdf = window.KYROlll_LICENSE_PDF;
    if (pdf && pdf.makeLicenseId) return pdf.makeLicenseId(beat);
    const year = String(new Date().getFullYear());
    const raw = String((beat && (beat.slug || beat.id)) || "BEAT").toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const slug = ((raw || "BEAT").slice(0, 12).replace(/-+$/g, "") || "BEAT");
    const values = new Uint32Array(6);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(values);
    else for (let i = 0; i < values.length; i += 1) values[i] = Math.floor(Math.random() * 4294967296);
    return "kyrolll-" + year + "-" + slug + "-" + Array.prototype.map.call(values, (value) => String(value % 10)).join("");
  }

  /* The complete record Formspree receives. This is the one and only POST in the
     whole flow: it carries the address from the email step, the verified full
     name and stroke count from the signature step, the exact serial the PDF will
     print, and the package/beat context the dashboard needs to read the row. */
  function analyticsPayload(beat, pack, email, fullName, serial, optin, strokeCount) {
    const shortTitle = callName(beat);
    const name = String(fullName == null ? "" : fullName).trim() || String(email || "").trim();
    return {
      _subject: "kyrolll STORE — [" + pack.name + "] " + shortTitle + " (" + name + ")",
      email: String(email == null ? "" : email).trim(),
      fullName: String(fullName == null ? "" : fullName).trim(),
      beatTitle: String(beat.title || ""),
      beatShortTitle: shortTitle,
      beatId: String(beat.slug || beat.id || ""),
      beatBpmAndKey: beat.bpm + " BPM // " + String(beat.key || "").toUpperCase(),
      packageTier: String(pack.id || ""),
      packageName: String(pack.name || ""),
      includedFiles: packageFileSummary(beat, pack),
      licenseSerial: String(serial || ""),
      gateStepsCompleted: GATE_STEP_SUMMARY,
      newsletterOptIn: optin ? "YES" : "NO",
      signatureMethod: "TYPED NAME + DRAWN SIGNATURE",
      signatureStrokes: String(Math.max(0, Number(strokeCount) || 0)),
      deviceType: analyticsDeviceType(),
      sourcePage: analyticsSourcePage(),
      timestampLocal: localTimestamp()
    };
  }

  /* -------------------------------------------------------------- the flow */
  /* A one-shot token handed from a passed gate to `download.html`. It is not
     stored anywhere: it only says "this browser passed the gate in this flow a
     moment ago", so the download page does not ask a second time. Loading the
     same URL cold (no token) re-opens the gate, which is the whole point. */
  function grantToken() {
    const bytes = new Uint8Array(8);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, (b) => ("0" + b.toString(16)).slice(-2)).join("");
  }
  function downloadUrl(beatId, packageId, email, serial) {
    let url = "download.html?beat=" + encodeURIComponent(beatId) +
      "&package=" + encodeURIComponent(packageId) + "&t=" + grantToken();
    const address = String(email == null ? "" : email).trim();
    if (address) url += "&email=" + encodeURIComponent(address);
    /* The signature captured in the REVIEW & SIGN stage rides along too: the
       typed name as `?sign=`, a drawing packed as `?sig=`. Like the address it
       is never stored — losing the URL loses the signature. The serial minted at
       SIGN & UNLOCK rides along as `?serial=`, so the download page and its PDF
       use exactly the serial already recorded in the Formspree payload. */
    const payload = signaturePayload();
    if (payload.name) url += "&sign=" + encodeURIComponent(payload.name);
    const packed = encodeStrokes(payload.strokes);
    if (packed) url += "&sig=" + encodeURIComponent(packed);
    const licenseSerial = String(serial == null ? "" : serial).trim();
    if (licenseSerial) url += "&serial=" + encodeURIComponent(licenseSerial);
    return url;
  }
  function goToDownload(beat, pack, email, serial) {
    window.location.assign(downloadUrl(beat.id, pack.id, email, serial));
  }
  /* ------------------------------------------------------ session memory
     One unlocked package per beat, remembered only for the life of this page.
     It is a plain Map — no `localStorage`, no `sessionStorage`, no cookie and
     no server — so the store keeps asking on the next visit and the browser
     keeps nothing. */
  const grants = new Map();
  function grantKey(beatId, packageId) { return String(beatId) + "::" + String(packageId); }
  function rememberGrant(beatId, packageId, email) {
    grants.set(grantKey(beatId, packageId), String(email == null ? "" : email).trim());
  }
  /* True only while this page view holds a grant for that package. */
  function isUnlocked(beatId, packageId) {
    return !!beatId && !!packageId && grants.has(grantKey(beatId, packageId));
  }

  /* --------------------------------------------------- the licensee identity
     The LICENSEE block of the license carries the signature captured in the
     gate's REVIEW & SIGN stage: a typed name, or a drawing made on the pad.
     When neither is given it falls back to the address this flow submitted at
     the gate (carried in `?email=…`), so a license can never go out blank.
     Everything about "who this flow is" lives here and none of it is stored:
     the signature is handed forward in the flow's URL exactly like the
     address is (`downloadUrl`), and `license-pdf.js` only reads the result. */
  const SIGN_PAD = { w: 600, h: 150 };   // a razor-thin pad; strokes stay normalised 0..1
  const SIGN_POINTS = 320;               // per stroke and in total — a URL, not a canvas dump
  const SIGN_INK_MIN = 8;                // points a real drawing needs before it counts
  const SIGN_SPAN_MIN = 0.3;             // of the pad's width + height, so a dot cannot sign

  /* A name that signs a license is a FULL name: two to four name parts, each of
     them a word (letters, with an optional hyphen/apostrophe inside) at least
     two letters long, and nothing else in the string. A single word (`MADONNA`),
     a lone initial (`J V`), a line of spaces and a row of digits are all refused
     — so the unlock button cannot be reached without a genuine first AND last
     name. */
  function isFullName(value) {
    const parts = String(value == null ? "" : value).trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) return false;
    return parts.every((part) =>
      /^[A-Za-z][A-Za-z'\u2019.\-]*$/.test(part) && part.replace(/[^A-Za-z]/g, "").length >= 2);
  }

  let signature = "";
  let drawnStrokes = null;
  function setSignature(value) {
    signature = String(value == null ? "" : value).trim().slice(0, 64);
    if (signature) drawnStrokes = null;  // a typed name replaces a drawing
    return signature;
  }
  /* Keep a drawn signature. An empty array clears it. A drawing does NOT clear
     the typed name: the sign stage requires a full name AND a drawing, so both
     have to travel to the PDF. A typed name still replaces a drawing (see
     `setSignature`), so re-signing on the download page behaves as before. */
  function setDrawnSignature(strokes) {
    drawnStrokes = Array.isArray(strokes) && strokes.length
      ? strokes
        .map((stroke) => (Array.isArray(stroke) ? stroke : [])
          .map((point) => [Number(point && point[0]) || 0, Number(point && point[1]) || 0])
          .slice(0, SIGN_POINTS))
        .filter((stroke) => stroke.length > 1)
        .slice(0, 12)
      : null;
    return drawnStrokes;
  }
  /* The typed name, or the address this flow submitted at the gate. */
  function licenseeName(fallback) {
    const typed = signature || String(fallback == null ? "" : fallback).trim();
    return String(typed || "").trim();
  }
  /* What `license-pdf.js` stamps into the LICENSEE block. */
  function signaturePayload() {
    return { name: signature, strokes: drawnStrokes, pad: drawnStrokes ? SIGN_PAD : null };
  }
  /* The drawing, packed small enough to ride in the flow's URL: each point is
     hundredths of the pad box, strokes separated by `~`. */
  function encodeStrokes(strokes) {
    if (!strokes || !strokes.length) return "";
    const hundred = (value) => String(Math.round(Math.min(Math.max(Number(value) || 0, 0), 1) * 100));
    return strokes.map((stroke) => stroke.slice(0, SIGN_POINTS)
      .map((point) => hundred(point[0]) + ":" + hundred(point[1])).join(","))
      .filter(Boolean).join("~");
  }
  function decodeStrokes(value) {
    const text = String(value == null ? "" : value).trim();
    if (!text) return null;
    const strokes = text.split("~").map((stroke) => stroke.split(",").map((point) => {
      const pair = String(point).split(":");
      const x = Number(pair[0]), y = Number(pair[1]);
      return Number.isFinite(x) && Number.isFinite(y) ? [x / 100, y / 100] : null;
    }).filter(Boolean)).filter((stroke) => stroke.length > 1);
    return strokes.length ? strokes : null;
  }
  /* Take the signature the sign stage handed forward. The name is adopted
     first — `setSignature` clears any drawing — and the strokes are laid over
     it last, so a hand-signed license keeps BOTH its mark and the full name that
     signed it. */
  function adoptSignature(name, packedStrokes) {
    if (name) setSignature(name);
    if (packedStrokes) setDrawnSignature(decodeStrokes(packedStrokes));
    return signaturePayload();
  }

  /* A scheduled drop no longer renders a "DOWNLOAD FREE" trigger at all — its
     countdown pill stands in the same slot (see script.js) — so a tap can never
     reach the packages early. `openMenu`/`start` are still callable straight
     from the console or a stale link, so both refuse a beat that is not live yet
     and say why. */
  function beatIsLive(beat) {
    const h = helpers();
    return !(h && h.isReleased) || h.isReleased(beat);
  }
  function holdScheduledDrop(beat) {
    if (beatIsLive(beat)) return false;
    const h = helpers();
    const label = (h && h.releaseLabel && h.releaseLabel(beat)) || "DROPPING SOON";
    showToast(label + " — UNLOCKS AT DROP TIME");
    return true;
  }
  /* There is exactly one exclusive license per beat. Once it is signed for, the
     beat is claimed for good: every lease, the package drawer and a cold
     download link are closed, even if a caller invokes the API directly. The
     claim is persisted by catalog.js, so this refusal survives a reload. */
  function holdExclusiveClaim(beat) {
    const h = helpers();
    if (!(beat && h && h.isExclusiveLocked && h.isExclusiveLocked(beat.id))) return false;
    const owned = !!(h.isExclusiveOwned && h.isExclusiveOwned(beat.id));
    showToast(owned ? "OWNED / YOURS — EXCLUSIVE RIGHTS CLAIMED" : "CLAIMED / SOLD OUT — THIS BEAT IS SECURED");
    return true;
  }

  /* `start` opens the gate on every selection — there is no grant shortcut, so
     the mandatory REVIEW & SIGNATURE stage can never be skipped. */
  function start(beatId, packageId, opts) {
    const catalog = helpers();
    const beat = catalog && catalog.beatById(beatId);
    const pack = catalog && catalog.packageById(packageId);
    if (!beat || !pack) { showToast("BEAT OR PACKAGE NOT FOUND"); return; }
    if (holdExclusiveClaim(beat)) return;
    if (holdScheduledDrop(beat)) return;
    if (pack.gate === "instant") { goToDownload(beat, pack, "", ""); return; }
    /* `opts.inline` keeps the whole flow — gate, license, files — in the panel
       it expanded into (the focus sheet's package row). Without it the panel
       hands off to `download.html` as before. */
    openGate(beat, pack, (b, p, email, serial) => {
      if (opts && opts.inline) return;
      goToDownload(b, p, email, serial);
    }, opts);
  }

  /* ------------------------------------------------------ menu */
  let activeMenu = null;
  /* The breathing room the drawer keeps from the visible edge of the viewport.
     Both the positioner and the scroll that makes room for the drawer measure
     with it, so the two can never disagree. */
  const MENU_EDGE = 12;
  /* The drawer's own safe margin above the footer's separator line. The footer
     border is a hard boundary — the package sheet must never spill over the
     social marks or the copyright band, however little room is left. */
  const MENU_FOOTER_GAP = 18;
  function footerTop() {
    const footer = document.querySelector(".footer, .site-footer");
    if (!footer) return Infinity;
    const box = footer.getBoundingClientRect();
    return box.height > 0 ? box.top : Infinity;
  }
  /* A drawer opened on a card in the last row has almost no document room
     between its button and the footer. The `.drawer-stage` band before the
     footer provides it: it rests at zero height and grows by exactly the missing
     room, eased by CSS, so the footer glides down as one block instead of a
     temporary band being inserted (and removed) in a single frame. The final
     footer position is computed before the growth starts, so the fixed drawer
     freezes its geometry against where the footer will settle. */
  function drawerStage() {
    return document.querySelector(".drawer-stage");
  }
  function reserveDrawerRoom(trigger, natural) {
    const stage = drawerStage();
    if (!stage) return null;
    const rect = trigger.getBoundingClientRect();
    const footer = document.querySelector(".footer, .site-footer");
    const stageNow = stage.getBoundingClientRect().height;
    const footerDocTop = footer
      ? window.scrollY + footer.getBoundingClientRect().top
      : (document.documentElement.scrollHeight || 0);
    const triggerDocBottom = window.scrollY + rect.bottom;
    const room = Math.max(0, footerDocTop - MENU_FOOTER_GAP - triggerDocBottom);
    const viewport = viewportBox();
    const cap = Math.max(0, viewport.height - 2 * MENU_EDGE);
    /* `room` already contains whatever the stage is currently contributing. A
       resize re-measures while the old band is still applied, so its height is
       added back before solving for the new one — otherwise the band would
       count itself as free room and collapse to zero. */
    const height = Math.min(Math.max(0, natural + 1 - room + stageNow), cap);
    stage.style.height = height + "px";
    return {
      height: height,
      /* Where the footer will sit once the stage has finished easing; the
         drawer's hard floor in document space. */
      footerDocTop: footerDocTop + height - stageNow,
      /* The document height the page is heading to, so a sheet clamped to the
         page can never read the mid-transition (shorter) scroll range. */
      scrollHeight: (document.documentElement.scrollHeight || 0) + height - stageNow,
    };
  }
  function clearDrawerRoom() {
    const stage = drawerStage();
    if (stage) stage.style.height = "0px";
  }
  /* The viewport the drawer must fit inside. On a phone the visual viewport is
     the honest measurement — it shrinks with the keyboard and moves with the
     pinch — so the drawer is only ever clamped to what the visitor can see. The
     horizontal edges are needed too, because the drawer is placed in viewport
     coordinates (see `positionMenu`). */
  function viewportBox() {
    const vv = window.visualViewport;
    const left = vv ? vv.offsetLeft : 0;
    const top = vv ? vv.offsetTop : 0;
    const width = (vv && vv.width) || window.innerWidth;
    const height = (vv && vv.height) || window.innerHeight;
    return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height };
  }
  /* The drawer's home is the page root (`<body>`), never the button's card. A
     `position: fixed` element is only viewport-anchored while no ancestor is a
     containing block for it — and the glass detail card carries a
     `backdrop-filter` while a catalog tile carries a `transform`, either of which
     would make a fixed child position against the card instead of the viewport.
     Mounting on `<body>` is what puts the drawer in the root stacking context, at
     a `z-index` above every card, section and footer, and beyond the reach of any
     ancestor's `overflow` — so it can never be clipped, cut off or painted under
     anything. The `host` (the button's own container) is still tracked, but only
     to light the ambient bloom and the tile lift while the drawer is open. */
  function menuHost(trigger) {
    return (trigger && trigger.parentElement) || document.body;
  }
  function openMenu(trigger, beatId) {
    closeMenu();
    const catalog = helpers();
    const beat = catalog && catalog.beatById(beatId);
    if (!beat) { showToast("BEAT NOT FOUND"); return; }
    if (holdExclusiveClaim(beat)) return;
    if (holdScheduledDrop(beat)) return;
    const host = menuHost(trigger);
    const tile = trigger.closest ? trigger.closest(".catalog-tile") : null;
    /* The detail card's sleeve is a positioned sibling painted after the copy
       column, so the column that owns the trigger is lifted while its drawer is
       open — otherwise the cover art sits on top of the open drawer and swallows
       its taps (seen in the phone run: the tier was covered by `flesh.png`). */
    const stage = trigger.closest ? trigger.closest(".beat-detail") : null;
    const menu = document.createElement("div");
    menu.className = "download-menu";
    menu.setAttribute("role", "menu");
    const packs = (window.KYROlll_PACKAGES || []).map((pack, i) => {
      return '<button type="button" class="download-tier" role="menuitem" data-package="' + escapeHTML(pack.id) + '" style="--tier-i:' + i + '">' +
        '<span class="download-tier__top"><span class="download-tier__name">' + escapeHTML(pack.name) + '</span>' +
        '<span class="download-tier__tag">' + escapeHTML(pack.tag || "") + '</span></span>' +
        '<span class="download-tier__blurb">' + escapeHTML(pack.blurb || "") + '</span>' +
      '</button>';
    }).join("");
    menu.innerHTML = '<div class="download-menu__head">' +
        '<span class="download-menu__kicker">DOWNLOAD FREE</span>' +
        '<span class="download-menu__beat">' + escapeHTML(beat.title) + '</span>' +
      '</div>' +
      '<div class="download-menu__list">' + packs + '</div>';
    /* The drawer lives on `<body>` (see `menuHost`), not inside this card: that is
       what makes its `position: fixed` viewport-anchored and unclippable. The
       `host` class still lights the ambient bloom around the button. */
    document.body.appendChild(menu);
    host.classList.add("is-menu-open");
    if (tile) tile.classList.add("is-menu-open");
    if (stage) stage.classList.add("is-menu-open");
    activeMenu = { el: menu, anchor: trigger, host: host, tile: tile, stage: stage, autoScrolled: false, autoScrolling: false };
    menu.querySelectorAll(".download-tier").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeMenu();
        start(beat.id, btn.getAttribute("data-package"));
      });
    });
    trigger.setAttribute("aria-expanded", "true");
    positionMenu();
    /* The drawer is viewport-anchored, so a scroll must move it with its button.
       Only a transform is written here (see `trackMenuScroll`): the geometry was
       frozen when the drawer opened, so a fast scroll can never re-measure,
       re-size or flip it — it just glides with the trigger on the compositor. */
    window.addEventListener("scroll", trackMenuScroll, { passive: true });
    window.addEventListener("resize", scheduleMenuRefresh, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", scheduleMenuRefresh);
      window.visualViewport.addEventListener("scroll", scheduleMenuRefresh);
    }
    document.addEventListener("keydown", handleMenuKey);
    document.addEventListener("click", handleMenuOutside, true);
    /* The panel is appended closed and opened on the next frame, so its reveal
       actually animates instead of landing already-expanded. */
    requestAnimationFrame(() => {
      if (activeMenu && activeMenu.el === menu) {
        menu.classList.add("is-open");
        positionMenu();
      }
    });
  }
  let menuFrame = 0;
  /* A scroll never touches the drawer's layout. Its width, height, unfold
     direction and base `top`/`left` are frozen when it opens (see
     `positionMenu`), so all the scroll does is write a compositor transform that
     cancels the button's viewport travel. That is what keeps the sheet dead-
     stable through a fast flick: no re-measuring, no forced reflow and no flip
     from above the button to below it halfway down the page. */
  function trackMenuScroll() {
    if (!activeMenu || !activeMenu.base) return;
    const { el, base } = activeMenu;
    const dx = base.x - window.scrollX;
    const dy = base.y - window.scrollY;
    el.style.transform = "translate3d(" + dx + "px, " + dy + "px, 0)";
  }
  /* A real resize (rotation, desktop resize, visual-viewport change) invalidates
     the frozen geometry, so it recomputes the box and re-anchors it. */
  function scheduleMenuRefresh() {
    if (menuFrame) return;
    menuFrame = requestAnimationFrame(() => {
      menuFrame = 0;
      /* A real resize invalidates the reserved band too: the viewport and the
         footer distance have both moved, so the room is measured again. */
      if (activeMenu) activeMenu.reserved = null;
      positionMenu();
    });
  }
  function handleMenuOutside(e) {
    if (activeMenu && !activeMenu.el.contains(e.target) && !activeMenu.anchor.contains(e.target)) closeMenu();
  }
  function handleMenuKey(e) { if (e.key === "Escape") closeMenu(); }
  function closeMenu() {
    clearDrawerRoom();
    if (!activeMenu) return;
    const { el, anchor, host, tile, stage } = activeMenu;
    if (anchor) anchor.setAttribute("aria-expanded", "false");
    if (el) { el.classList.remove("is-open"); el.remove(); }
    if (host) host.classList.remove("is-menu-open");
    if (tile) tile.classList.remove("is-menu-open");
    if (stage) stage.classList.remove("is-menu-open");
    activeMenu = null;
    if (menuFrame) { cancelAnimationFrame(menuFrame); menuFrame = 0; }
    window.removeEventListener("resize", scheduleMenuRefresh, true);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener("resize", scheduleMenuRefresh);
      window.visualViewport.removeEventListener("scroll", scheduleMenuRefresh);
    }
    window.removeEventListener("scroll", trackMenuScroll);
    document.removeEventListener("keydown", handleMenuKey);
    document.removeEventListener("click", handleMenuOutside, true);
  }
  /* Every drawer opens downwards, so when the button sits low the page itself
     gives it room: a short, eased scroll moves the trigger up just enough for
     the whole panel to sit below it. That is the same motion on a beat page and
     on a catalog tile — a card near the foot of the grid slides its own room in
     rather than flipping the panel over its artwork. The scroll is driven frame
     by frame (not native smooth) so it stays gentle, can be cancelled by
     closing the drawer, and is instant under reduced motion. `positionMenu` is
     re-run once on arrival — the single intentional re-measure on this path. */
  function autoScrollForMenu(delta) {
    if (!activeMenu) return;
    const menu = activeMenu.el;
    const startY = window.scrollY;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduce ? 0 : Math.min(480, 240 + Math.abs(delta) * .7);
    const started = performance.now();
    activeMenu.autoScrolling = true;
    const step = (now) => {
      if (!activeMenu || activeMenu.el !== menu) return;
      const t = duration ? Math.min(1, (now - started) / duration) : 1;
      const eased = 1 - Math.pow(1 - t, 3);
      window.scrollTo(0, Math.round(startY + delta * eased));
      if (t < 1) { requestAnimationFrame(step); return; }
      activeMenu.autoScrolling = false;
      activeMenu.autoScrolled = true;
      positionMenu();
    };
    requestAnimationFrame(step);
  }
  /* Place the drawer against the button's own box in *viewport* coordinates.
     Because the drawer is `position: fixed` and its containing block is the
     viewport, no ancestor can clip it: an `overflow` guard on a card, the grid or
     the page does not apply to a fixed box. It spans exactly the button's width
     (nudged back inside the viewport if the button hugs an edge) and unfolds
     downwards off the button's bottom edge — on every surface, a beat page and a
     catalog tile alike. It never turns over: when the room below is short it
     scrolls the page just enough instead (see `autoScrollForMenu`), so the
     control can never flip up over the artwork, the header or the player. Its
     height is capped to the space actually available and the panel scrolls
     internally, so it can never be taller than the screen and never cut off. */
  function positionMenu() {
    if (!activeMenu) return;
    const { el, anchor } = activeMenu;
    const box = viewportBox();
    const rect = anchor.getBoundingClientRect();
    const edge = MENU_EDGE;
    /* Width and horizontal placement: the button's own width, pulled back inside
       the visible viewport when the button itself sits near an edge. */
    const width = Math.min(rect.width, Math.max(0, box.width - 2 * edge));
    const left = Math.max(box.left + edge, Math.min(rect.left, box.right - edge - width));
    el.style.width = width + "px";
    el.style.left = left + "px";
    /* Measure the panel's own height before capping it. */
    el.style.maxHeight = "none";
    const natural = el.getBoundingClientRect().height;
    /* Grow the reserved stage once per open, never on the later passes: the
       measured target is what the footer is heading to, and re-measuring it on
       every scroll/resize pass would chase the easing band instead of holding
       the drawer still. */
    if (!activeMenu.reserved) activeMenu.reserved = reserveDrawerRoom(anchor, natural);
    const reserved = activeMenu.reserved;
    /* The drawer may never cross the footer's separator line. When the footer
       is already inside the visible viewport its settled top edge is the real
       floor; the gap keeps a clean band of black between the sheet and the social
       / copyright boundary. When the footer is still below the fold the viewport
       edge is the floor. The reserved stage is what guarantees the room. */
    const footerEdge = reserved
      ? reserved.footerDocTop - window.scrollY
      : footerTop();
    const visibleFloor = box.bottom - edge;
    const floor = Number.isFinite(footerEdge) && footerEdge > rect.bottom
      ? Math.min(visibleFloor, footerEdge - MENU_FOOTER_GAP)
      : visibleFloor;
    const below = Math.max(0, floor - rect.bottom);
    /* How far the page itself can still scroll, which is exactly the extra room
       a beat-page drawer may claim below the button. */
    const pageRoom = Math.max(0, (reserved ? reserved.scrollHeight : (document.documentElement.scrollHeight || 0)) - (window.scrollY + box.height));
    /* The footer is a hard ceiling in document space too: even when it is still
       below the fold, the drawer must stop short of it, so the auto-scroll can
       never pull the sheet over the separator line. */
    const footerRoom = Number.isFinite(footerEdge) && footerEdge > rect.bottom
      ? Math.max(0, footerEdge - MENU_FOOTER_GAP - rect.bottom)
      : Infinity;
    /* Downwards, always — the drawer hangs off the button's bottom edge on a
       catalog tile exactly as it does on a beat page. The panel is never turned
       over, because an upward drawer is what covered the artwork and the header
       on a card near the foot of the grid. */
    const maxHeight = Math.min(natural, below + pageRoom, footerRoom);
    el.style.maxHeight = maxHeight + "px";
    el.style.top = rect.bottom + "px";
    el.classList.remove("download-menu--up");
    /* Freeze the anchor right here. `trackMenuScroll` always measures from this
       base, and nothing on the scroll path recomputes the geometry above — so a
       flick can move the drawer but can never re-size it or flip it over. */
    el.style.transform = "";
    activeMenu.base = { x: window.scrollX, y: window.scrollY };
    /* The drawer takes its room by moving the page, once, before the visitor
       has to scroll at all — on a beat page and on a catalog tile alike. The
       travel is measured against the capped height, so a footer-clamped sheet
       never scrolls past its own floor. */
    const need = maxHeight - below;
    if (!activeMenu.autoScrolled && !activeMenu.autoScrolling && need > .5 && pageRoom > .5) {
      autoScrollForMenu(Math.min(need, pageRoom));
    }
  }

  /* escapeHTML for gate body rendering */
  function escapeHTML(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ 
      "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" 
    }[c]));
  }

  /* ------------------------------------------------------------------ gates
     A gate is NOT a dialog any more. Selecting a package expands a panel
     inside the surface that was clicked — the beat's focus sheet, the beat
     card, the download page — and the email form and the whole REVIEW & SIGN
     stage render in that panel, in the page's own flow. There is no overlay,
     no backdrop, no page lock and no focus trap; the page keeps scrolling
     around the form, which is what makes the flow feel like part of the record
     instead of a window over it.

     `gate` is the open panel: { el, host }. The host is the `[data-gate-host]`
     slot that owns the expansion (the focus sheet's, the beat card's, the
     download page's). */
  let gate = null;

  /* Pick the slot the panel expands into. Callers may name it explicitly; the
     rest of the time the first *visible* host wins, so a beat card's slot is
     never chosen while the focus sheet is the surface on screen. */
  function gateHosts() {
    return Array.prototype.slice.call(document.querySelectorAll("[data-gate-host]"));
  }
  function hostIsVisible(el) {
    if (!el || el.hidden) return false;
    const box = el.getBoundingClientRect();
    return box.width > 0 || box.height > 0 || el.getClientRects().length > 0;
  }
  function resolveGateHost(explicit) {
    if (explicit) return explicit;
    const hosts = gateHosts();
    const visible = hosts.filter(hostIsVisible)[0];
    if (visible) return visible;
    /* Nothing is laid out yet (a slot still hidden with its container): pick by
       the surface the visitor is actually on — the open focus sheet first, then
       the beat card, then whatever slot the page declares. */
    const sheet = document.getElementById("yx-focus");
    const sheetHost = sheet && sheet.querySelector("[data-gate-host]");
    if (sheetHost && !sheet.hidden) return sheetHost;
    const beatHost = document.querySelector(".beat-detail [data-gate-host]");
    if (beatHost) return beatHost;
    return hosts[0] || null;
  }

  /* The expansion itself: the panel is measured, the slot is collapsed to zero
     and eased open to that height on the sheet's own curve, then the inline
     height is released so the slot simply follows its content (a stage switch,
     a refusal line or a rotated keyboard can never leave it clipped). */
  const ease = "cubic-bezier(.16, 1, .3, 1)";
  function expandHost(host, panel) {
    if (!host) return;
    host.hidden = false;
    host.classList.add("is-open");
    host.innerHTML = "";
    host.appendChild(panel);
    const target = Math.ceil(panel.getBoundingClientRect().height);
    host.style.transition = "none";
    host.style.height = "0px";
    host.style.overflow = "hidden";
    void host.offsetHeight;
    host.style.transition = "height .52s " + ease;
    host.style.height = target + "px";
    window.clearTimeout(host._gateSettle);
    host._gateSettle = window.setTimeout(() => {
      if (gate && gate.host === host) releaseHost(host);
    }, 560);
  }
  function releaseHost(host) {
    if (!host) return;
    window.clearTimeout(host._gateSettle);
    host.style.height = "";
    host.style.overflow = "";
    host.style.transition = "";
  }
  /* A new stage makes the card taller or shorter; the slot follows it at once
     once the opening expansion has settled. */
  function resizeHost() {
    if (gate && gate.host) releaseHost(gate.host);
  }

  /* The gate has exactly one exit: CANCEL. There is no outside field to tap and
     no Escape handler, so a stray tap or key cannot wipe a step in progress.
     Closing collapses the slot back to zero and leaves the surface it grew out
     of exactly as it was. */
  function closeGate() {
    cancelFilesAutoClose();
    if (!gate) return;
    const { el, host, beatId, packageId, claimCompleted } = gate;
    gate = null;
    document.documentElement.classList.remove("gate-open");
    /* The event names the flow that closed and whether it was a completed
       exclusive acquisition, so the surface that owns the record can tell a
       cancelled gate from a finished claim without guessing from the catalog. */
    document.dispatchEvent(new CustomEvent("kyrolll:gate-closed", {
      detail: {
        beatId: beatId || "",
        packageId: packageId || "",
        claimCompleted: !!claimCompleted
      }
    }));
    if (host) {
      const height = el.getBoundingClientRect().height;
      host.style.transition = "none";
      host.style.overflow = "hidden";
      host.style.height = height + "px";
      void host.offsetHeight;
      host.style.transition = "height .3s cubic-bezier(.4, 0, .2, 1)";
      host.style.height = "0px";
      window.clearTimeout(host._gateSettle);
      host._gateSettle = window.setTimeout(() => {
        el.remove();
        host.classList.remove("is-open");
        host.style.height = "";
        host.style.overflow = "";
        host.style.transition = "";
        host.hidden = true;
      }, 320);
      return;
    }
    el.remove();
  }

  /* Every stage of a gate is rendered into the same card, so the CANCEL control
     is (re)bound after each render. Only the explicit button closes a gate. */
  function wireGateDismiss(panel, handler) {
    const close = typeof handler === "function" ? handler : closeGate;
    panel.querySelectorAll("[data-gate-cancel]").forEach((el) => {
      el.removeEventListener("click", close);
      el.addEventListener("click", close);
    });
  }

  function gateCard(pack, beat, stageTitle, body, cardClass, hideTitle) {
    const titleText = stageTitle ? (escapeHTML(stageTitle) + ' — ' + escapeHTML(beat.title)) : escapeHTML(beat.title);
    const titleHTML = hideTitle ? '' :
      '<h2 class="gate-panel__title" id="gate-title">' + titleText + '</h2>';
    const aria = hideTitle ? '' : ' aria-labelledby="gate-title"';
    const kickerHTML = hideTitle ? '' : '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + '</span>';
    return '<div class="gate-panel__card' + (cardClass ? ' ' + cardClass : '') + '" role="region"' + aria + '>' +
        kickerHTML +
        titleHTML + body + '</div>';
  }

  /* The animated tick used by every completed step (and by the email field once
     the address is valid). The path draws itself on `.is-done` / `.is-valid`. */
  function tickSVG() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.6 12.7 9.7 17.6 19.4 6.9"/></svg>';
  }

  /* The owner's own shelf. A claimed beat is retired from the market, but the
     buyer still owns what they purchased — the master, the stems and the signed
     license — so an owned record reopens this same files shelf without a gate.
     There is nothing left to sign: the claim itself already recorded the grant.
     It is keyed on the register's anonymous buyer id, so only the browser that
     holds the claim sees the shelf; everyone else still gets the archive badge. */
  function openOwnedFiles(beatId, packageId, opts) {
    const catalog = helpers();
    const beat = catalog && catalog.beatById(beatId);
    const pack = catalog && catalog.packageById(packageId);
    if (!beat || !pack) return null;
    if (!(catalog.isExclusiveOwned && catalog.isExclusiveOwned(beat.id))) {
      showToast("OWNED RECORD NOT FOUND IN THIS BROWSER");
      return null;
    }
    closeGate();
    const host = resolveGateHost(opts && opts.host);
    const panel = document.createElement("div");
    panel.className = "gate-panel";
    panel.setAttribute("data-gate-panel", "");
    panel.innerHTML = '<div class="gate-panel__card"></div>';
    gate = { el: panel, host: host, inline: true, beatId: beat.id, packageId: pack.id };
    document.documentElement.classList.add("gate-open");
    document.dispatchEvent(new CustomEvent("kyrolll:gate-open", {
      detail: { beatId: beat.id, packageId: pack.id, owned: true }
    }));
    if (host) expandHost(host, panel);
    else (document.querySelector("main") || document.body).appendChild(panel);
    const serial = makeLicenseSerial(beat);
    const card = showFilesStage(beat, pack, "", serial, { claimed: false });
    return serial;
  }

  /* The inline files shelf is a confirmation, not a destination, on every beat
     flow — a retired record and a released one alike: it closes itself after a
     short idle window. Any interaction with the shelf (a file, the license, a
     scroll, a key) re-arms the window, so it never closes while the buyer is
     actually using it. The rule lives here, in the shared shelf, so every
     current and future beat behaves the same.

     Closing always goes through `closeFilesFlow`, which is also what the
     shelf's own CLOSE control is wired to, so the idle window and a deliberate
     CLOSE land in exactly the same state. `filesFlow` remembers which flow the
     shelf belonged to and whether it was a completed exclusive acquisition;
     `closeGate` announces that on `kyrolll:gate-closed`, which is how the
     storefront knows a finished claim should also leave the record. */
  const FILES_AUTOCLOSE_MS = 9000;
  let filesFlow = null;
  let filesCloseTimer = 0;
  function cancelFilesAutoClose() {
    if (filesCloseTimer) {
      window.clearTimeout(filesCloseTimer);
      filesCloseTimer = 0;
    }
    filesFlow = null;
  }
  /* One exit for the files stage, armed or not: `closeGate` reads the flow from
     the gate it is collapsing, so a caller that closes the panel directly still
     announces the same facts. */
  function closeFilesFlow() {
    closeGate();
  }
  function armFilesFlow(card, beat, pack, claimed) {
    if (!card || !gate) return;
    cancelFilesAutoClose();
    filesFlow = { beatId: beat.id, packageId: pack.id, claimCompleted: !!claimed };
    /* The record the shelf belongs to learns the same facts, so whichever path
       collapses the panel announces them (idle timer, CLOSE, or a caller that
       closes the gate directly). */
    gate.beatId = beat.id;
    gate.packageId = pack.id;
    gate.claimCompleted = !!claimed;
    const fire = () => {
      if (!filesFlow) return;
      filesCloseTimer = 0;
      closeFilesFlow();
    };
    filesCloseTimer = window.setTimeout(fire, FILES_AUTOCLOSE_MS);
    const rearm = () => {
      if (!filesFlow) return;
      window.clearTimeout(filesCloseTimer);
      filesCloseTimer = window.setTimeout(fire, FILES_AUTOCLOSE_MS);
    };
    ["pointerdown", "keydown", "wheel", "touchstart", "focusin"].forEach((type) => {
      card.addEventListener(type, rearm, { passive: true });
    });
  }

  /* One single-line breadcrumb for the inline micro-flow: the whole path is
     always visible, the current step is white and the ones behind it are silver.
     It replaces the old stack of per-step paragraphs, so a stage gains one thin
     line instead of one block. */
  const FLOW_STEPS = [
    ["email", "EMAIL"],
    ["terms", "TERMS"],
    ["name", "NAME"],
    ["sign", "SIGN"],
    ["files", "FILES"]
  ];
  function stepRail(active) {
    if (!active) return "";
    const at = FLOW_STEPS.findIndex((step) => step[0] === active);
    return '<div class="sign-steps" aria-hidden="true">' +
      FLOW_STEPS.map((step, i) => {
        const cls = i === at ? " is-active" : (i < at ? " is-done" : "");
        return (i ? '<span class="sign-steps__sep">/</span>' : "") +
          '<span class="sign-steps__item' + cls + '">' + step[1] + '</span>';
      }).join("") +
    '</div>';
  }

  /* The email form used by every gate: one address field, the mandatory opt-in
     checkbox (required and pre-ticked, so it must be deliberately kept) and a
     real POST action so the form also works with scripting out of the way. */
  function emailFormHTML(optin) {
    const endpoint = newsletterEndpoint();
    return '<form class="gate-form" data-gate-form novalidate' +
        (endpoint ? ' action="' + escapeHTML(endpoint) + '" method="post"' : '') + '>' +
        '<label class="gate-field" data-gate-field><span class="gate-field__label">EMAIL' +
          '<span class="gate-field__tick" aria-hidden="true">' + tickSVG() + '</span></span>' +
          '<input class="gate-input" id="gate-email" name="email" type="email" inputmode="email" autocomplete="off" spellcheck="false" placeholder="you@email.com" required>' +
        '</label>' +
        '<label class="gate-optin"><input type="checkbox" id="gate-optin" name="opt_in" checked required><span>' + (optin || "EMAIL ME FUTURE BEAT DROPS &amp; UPDATES") + '</span></label>' +
        '<input type="hidden" name="embed" value="1">' +
        '<input type="hidden" name="tag" value="beat-download">' +
        '<input type="hidden" name="_subject" value="kyrolll BEAT DOWNLOAD">' +
      '</form>';
  }

  /* The address field turns into a satisfied tick the moment it is well formed. */
  function setFieldValid(modal, ok) {
    const field = modal.querySelector("[data-gate-field]");
    if (field) field.classList.toggle("is-valid", !!ok);
  }

  /* Email gate body — the first and only step of every package's gate. The
     address plus the mandatory opt-in are all it asks for; submitting hands
     the same card to the REVIEW & SIGN stage. */
  function emailGateBody(pack, opts) {
    const label = (opts && opts.submit) || "UNLOCK DOWNLOAD";
    const inline = !!(opts && opts.inline);
    const endpoint = newsletterEndpoint();
    if (inline) {
      /* Bare-minimum inline email step: a single input line, a compact opt-in,
         and tight action buttons — nothing else. */
      return stepRail("email") +
          '<form class="gate-form" data-gate-form novalidate' +
          (endpoint ? ' action="' + escapeHTML(endpoint) + '" method="post"' : '') + '>' +
          '<input class="gate-input" id="gate-email" name="email" type="email" inputmode="email" ' +
            'autocomplete="off" spellcheck="false" placeholder="EMAIL" required>' +
          '<label class="gate-optin gate-optin--mini"><input type="checkbox" id="gate-optin" ' +
            'name="opt_in" checked required><span>UPDATES</span></label>' +
          '<input type="hidden" name="embed" value="1">' +
          '<input type="hidden" name="tag" value="beat-download">' +
          '<input type="hidden" name="_subject" value="kyrolll BEAT DOWNLOAD">' +
        '</form>' +
        '<p class="gate-error" id="gate-error" role="alert" hidden></p>' +
        '<div class="gate-panel__actions gate-panel__actions--mini">' +
          '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CANCEL</button>' +
          '<button type="button" class="kyrolll-btn" data-gate-submit disabled>' + escapeHTML(label) + '</button>' +
        '</div>';
    }
    const step = '';
    const copy = (opts && opts.copy === false) ? "" :
      '<p class="gate-panel__copy">ENTER YOUR EMAIL TO UNLOCK THE ' + escapeHTML(pack.name) + '.</p>';
    return copy +
      emailFormHTML(opts && opts.optin) +
      '<p class="gate-error" id="gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CANCEL</button>' +
        '<button type="button" class="kyrolll-btn" data-gate-submit disabled>' + escapeHTML(label) + '</button>' +
      '</div>' +
      ((opts && opts.hint === false) ? '' : '<p class="gate-panel__hint" id="gate-hint">ENTER EMAIL, TICK THE BOX AND SUBMIT</p>');
  }

  /* The completed gate is the same panel, wearing its ALL SET face: the form
     collapses into the confirmation in place, inside the surface that owns the
     slot, and the slot follows the (shorter) card. */
  function showSuccessPanel() {
    if (!gate) return null;
    const card = gate.el.querySelector(".gate-panel__card");
    if (!card) return null;
    card.className = "gate-panel__card gate-panel__card--success";
    card.setAttribute("aria-live", "polite");
    card.innerHTML =
      '<div class="checkmark" aria-hidden="true">' +
        '<svg class="checkmark__svg" viewBox="0 0 52 52"><circle class="checkmark__circle" cx="26" cy="26" r="25" fill="none"/><path class="checkmark__path" fill="none" d="M14 27 21 34 38 17"/></svg>' +
      '</div>' +
      '<h3 class="gate-panel__title">ALL SET</h3>' +
      '<p class="gate-panel__copy">GATE PASSED. UNLOCKING YOUR DOWNLOAD PAGE…</p>';
    resizeHost();
    return gate.el;
  }

  /* The inline flow's final screen: the files themselves, inside the same
     panel, so a visitor on the store never leaves the record for a separate
     download page. The files, their studio names, the serial and the license
     are exactly what `download.html` would show; only the shelf differs. */
  function primeInlineLicense(beat, pack, serial) {
    const pdf = window.KYROlll_LICENSE_PDF;
    if (!pdf || !pdf.primeLicensePDF) return;
    /* Built ahead of the click so the button saves a ready blob synchronously —
       what Safari / iOS require to save a generated file rather than open it. */
    Promise.resolve(pdf.primeLicensePDF(beat, pack, serial, signaturePayload()))
      .catch(() => { /* non-fatal: the click falls back to building on demand */ });
  }

  function showFilesStage(beat, pack, email, serial, opts) {
    if (!gate) return null;
    const card = gate.el.querySelector(".gate-panel__card");
    if (!card) return null;
    const items = deliverablesFor(beat.id, pack.id);
    const rows = items.map((item, index) =>
      '<button type="button" class="gate-file" data-gate-file="' + index + '">' +
        '<span class="gate-file__index">' + String(index + 1).padStart(2, "0") + '</span>' +
        '<span class="gate-file__body">' +
          '<span class="gate-file__label">' + escapeHTML(item.label || "FILE") + '</span>' +
          '<span class="gate-file__name">' + escapeHTML(item.name || item.file) + '</span>' +
        '</span>' +
        '<span class="gate-file__go">DOWNLOAD</span>' +
      '</button>').join("");
    card.className = "gate-panel__card gate-panel__card--files";
    card.setAttribute("aria-live", "polite");
    const inlineFiles = !!(gate && gate.inline);
    card.innerHTML =
      (inlineFiles
        ? stepRail("files") +
          '<div class="gate-panel__head">' +
            '<h2 class="gate-panel__title" id="gate-title">FILES UNLOCKED</h2>' +
            '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + '</span>' +
          '</div>'
        : '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + ' — FILES UNLOCKED</span>' +
          '<h2 class="gate-panel__title" id="gate-title">YOUR FILES</h2>' +
          '<p class="gate-panel__copy">' + escapeHTML(beat.title) + '</p>') +
      '<div class="gate-serial">' +
        '<span class="gate-serial__kicker">LICENSE ID</span>' +
        '<span class="gate-serial__id">' + escapeHTML(serial) + '</span>' +
      '</div>' +
      '<div class="gate-files">' + rows + '</div>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CLOSE</button>' +
        '<button type="button" class="kyrolll-btn" data-gate-license>LICENSE (.PDF)</button>' +
      '</div>' +
      '<p class="gate-panel__hint">100% EXCLUSIVE OWNERSHIP — MANDATORY CREDIT: ' +
        escapeHTML((window.KYROlll_HELPERS && window.KYROlll_HELPERS.creditFor &&
          window.KYROlll_HELPERS.creditFor(beat)) || "PROD. kyrolll") +
        (window.KYROlll_HELPERS && window.KYROlll_HELPERS.hasCoverArt &&
          window.KYROlll_HELPERS.hasCoverArt(beat) ? ' — ORIGINAL COVER ART INCLUDED' : '') + '</p>';
    resizeHost();
    card.querySelectorAll("[data-gate-file]").forEach((button) => {
      button.addEventListener("click", () => {
        downloadItem(items[Number(button.getAttribute("data-gate-file"))]);
      });
    });
    const pdf = card.querySelector("[data-gate-license]");
    const api = window.KYROlll_LICENSE_PDF;
    if (pdf && api && api.generateLicensePDF) {
      pdf.addEventListener("click", () => {
        api.generateLicensePDF(beat, pack, window.KYROlll_DOWNLOADS, serial, signaturePayload());
      });
    } else if (pdf) {
      pdf.remove();
    }
    /* The shelf owns its own exit: CLOSE and the idle window both go through
       `closeFilesFlow`, so the flow cannot close one way and settle the record
       another. */
    armFilesFlow(card, beat, pack, !!(opts && opts.claimed));
    wireGateDismiss(card, closeFilesFlow);
    primeInlineLicense(beat, pack, serial);
    /* Land the visitor on the unlocked files. A stage switch keeps the sheet's
       scroll where the sign stage left it, so on a phone the shelf could open
       below the fold and read as "nothing happened". This is the same gentle
       arrive as the sign stage: `nearest` never moves a shelf already in view. */
    window.setTimeout(() => {
      const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      try { card.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" }); }
      catch (err) { /* ignore */ }
    }, 80);
    return card;
  }

  /* ------------------------------------------------ email verification (Supabase OTP)
     When Supabase Auth is configured, every gate asks for a 6-digit code sent
     to the address before REVIEW & SIGN. When it is not configured (no URL /
     placeholder), the gate keeps its original behaviour so downloads never
     break. A verified session on this device skips the code for the same
     address; a different address always re-verifies. */
  /* Six crisp OTP boxes — one digit per box. A hidden `#gate-code` keeps the
     aggregate value so the existing verify path and any caller that reads it
     still work. */
  function otpBoxesHTML(autocomplete) {
    let boxes = "";
    for (let i = 0; i < 6; i += 1) {
      boxes += '<input class="otp-box" data-otp-index="' + i + '" type="text" inputmode="numeric" ' +
        'pattern="[0-9]" maxlength="1" autocomplete="' + (i === 0 ? (autocomplete || "one-time-code") : "off") + '" ' +
        'aria-label="Digit ' + (i + 1) + ' of 6" required>';
    }
    return '<div class="otp-row">' +
      '<div class="otp-boxes" role="group" aria-label="6-digit verification code">' + boxes + '</div>' +
      '<button type="button" class="kyrolll-btn kyrolll-btn--ghost otp-paste" data-gate-paste>PASTE</button>' +
      '</div>' +
      '<input type="hidden" id="gate-code" name="code" value="">';
  }
  function codeStageBody(email, opts) {
    const inline = !!(opts && opts.inline);
    if (inline) {
      return otpBoxesHTML("one-time-code") +
        '<p class="gate-error" id="gate-error" role="alert" hidden></p>' +
        '<div class="gate-panel__actions gate-panel__actions--mini">' +
          '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CANCEL</button>' +
          '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-resend>RESEND</button>' +
          '<button type="button" class="kyrolll-btn" data-gate-verify disabled>VERIFY</button>' +
        '</div>';
    }
    return '<p class="gate-panel__copy">WE SENT A 6-DIGIT CODE TO ' + escapeHTML(email) + '. ENTER IT TO VERIFY YOUR EMAIL.</p>' +
      '<div class="gate-field" data-gate-field>' +
        '<span class="gate-field__label">VERIFICATION CODE' +
          '<span class="gate-field__tick" aria-hidden="true">' + tickSVG() + '</span></span>' +
        otpBoxesHTML("one-time-code") +
      '</div>' +
      '<p class="gate-error" id="gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CANCEL</button>' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-resend>RESEND</button>' +
        '<button type="button" class="kyrolll-btn" data-gate-verify disabled>VERIFY</button>' +
      '</div>' +
      '<p class="gate-panel__hint" id="gate-hint">ENTER THE 6-DIGIT CODE TO CONTINUE</p>';
  }

  function showCodeStage(beat, pack, email, onUnlocked, optin) {
    const modal = gate && gate.el;
    const card = modal && modal.querySelector(".gate-panel__card");
    if (!modal || !card) return;
    const inline = !!(gate && gate.inline);
    card.className = "gate-panel__card gate-panel__card--code";
    card.innerHTML = (inline ? '' :
        '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + '</span>' +
        '<h2 class="gate-panel__title" id="gate-title">VERIFY YOUR EMAIL</h2>') +
      codeStageBody(email, { inline: inline });
    resizeHost();
    wireGateDismiss(card);

    const boxes = Array.prototype.slice.call(modal.querySelectorAll(".otp-box"));
    const codeInput = modal.querySelector("#gate-code");
    const verifyBtn = modal.querySelector("[data-gate-verify]");
    const resendBtn = modal.querySelector("[data-gate-resend]");
    const errEl = modal.querySelector("#gate-error");

    function readCode() {
      return boxes.map((b) => String(b.value || "").replace(/\D/g, "").slice(0, 1)).join("");
    }
    function writeCode(value) {
      const digits = String(value || "").replace(/\D/g, "").slice(0, 6);
      boxes.forEach((b, i) => { b.value = digits.charAt(i) || ""; b.classList.toggle("filled", !!digits.charAt(i)); });
      if (codeInput) codeInput.value = digits;
      if (verifyBtn) verifyBtn.disabled = (digits.length !== 6);
      hideGateError(errEl);
    }
    function focusBox(index) {
      const target = boxes[Math.max(0, Math.min(boxes.length - 1, index))];
      if (target) { try { target.focus({ preventScroll: true }); target.select(); } catch (err) { /* ignore */ } }
    }
    boxes.forEach((box, index) => {
      box.addEventListener("input", (ev) => {
        const digit = String(box.value || "").replace(/\D/g, "").slice(-1);
        box.value = digit;
        box.classList.toggle("filled", !!digit);
        const code = readCode();
        if (codeInput) codeInput.value = code;
        if (verifyBtn) verifyBtn.disabled = (code.length !== 6);
        hideGateError(errEl);
        if (digit && index < boxes.length - 1) focusBox(index + 1);
        if (code.length === 6) {
          window.setTimeout(() => {
            if (verifyBtn && !verifyBtn.disabled) verifyCode();
          }, 60);
        }
      });
      box.addEventListener("keydown", (ev) => {
        if (ev.key === "Backspace") {
          if (!box.value && index > 0) {
            ev.preventDefault();
            focusBox(index - 1);
            boxes[index - 1].value = "";
            writeCode(readCode());
          }
          return;
        }
        if (ev.key === "ArrowLeft" && index > 0) { ev.preventDefault(); focusBox(index - 1); return; }
        if (ev.key === "ArrowRight" && index < boxes.length - 1) { ev.preventDefault(); focusBox(index + 1); return; }
        if (ev.key === "Enter") {
          ev.preventDefault();
          if (verifyBtn && !verifyBtn.disabled) verifyCode();
          return;
        }
        if (!/^[0-9]$/.test(ev.key) && ev.key.length === 1) ev.preventDefault();
      });
      box.addEventListener("paste", (ev) => {
        const text = (ev.clipboardData && ev.clipboardData.getData) ? ev.clipboardData.getData("text") : "";
        const digits = String(text || "").replace(/\D/g, "").slice(0, 6);
        if (!digits) return;
        ev.preventDefault();
        writeCode(digits);
        focusBox(Math.min(digits.length, boxes.length - 1));
        if (digits.length === 6) {
          window.setTimeout(() => { if (verifyBtn && !verifyBtn.disabled) verifyCode(); }, 60);
        }
      });
    });

    async function verifyCode() {
      const code = readCode();
      if (codeInput) codeInput.value = code;
      if (!/^\d{6}$/.test(code)) return;
      hideGateError(errEl);
      if (verifyBtn) verifyBtn.disabled = true;
      const AUTH = window.KYROlll_AUTH;
      let res;
      try { res = await AUTH.verifyOtp(email, code); }
      catch (e) { res = { ok: false, error: (e && e.message) || "network error" }; }
      if (!res || !res.ok) {
        showGateError(errEl, (res && res.error) ? String(res.error).toUpperCase() : "INVALID OR EXPIRED CODE");
        if (verifyBtn) verifyBtn.disabled = false;
        try { focusBox(0); } catch (err) { /* ignore */ }
        return;
      }
      const hint = modal.querySelector("#gate-hint");
      if (hint) hint.textContent = "EMAIL VERIFIED — REVIEW & SIGN TO UNLOCK";
      showSignStage(beat, pack, email, onUnlocked, optin);
    }
    const pasteBtn = modal.querySelector("[data-gate-paste]");
    if (pasteBtn) {
      pasteBtn.addEventListener("click", async () => {
        let text = "";
        try {
          if (navigator && navigator.clipboard && navigator.clipboard.readText) {
            text = await navigator.clipboard.readText();
          }
        } catch (err) { text = ""; }
        const digits = String(text || "").replace(/\D/g, "").slice(0, 6);
        if (!digits) {
          showGateError(errEl, "CLIPBOARD EMPTY — PASTE THE CODE MANUALLY");
          return;
        }
        writeCode(digits);
        focusBox(Math.min(digits.length, boxes.length - 1));
        hideGateError(errEl);
        if (digits.length === 6) {
          window.setTimeout(() => { if (verifyBtn && !verifyBtn.disabled) verifyCode(); }, 60);
        }
      });
    }

    if (verifyBtn) verifyBtn.addEventListener("click", verifyCode);

    if (resendBtn) {
      resendBtn.addEventListener("click", async () => {
        hideGateError(errEl);
        resendBtn.disabled = true;
        const AUTH = window.KYROlll_AUTH;
        let res;
        try { res = await AUTH.requestOtp(email); }
        catch (e) { res = { ok: false, error: (e && e.message) || "network error" }; }
        if (!res || !res.ok) {
          showGateError(errEl, (res && res.error) ? String(res.error).toUpperCase() : "COULD NOT RESEND CODE");
        } else {
          showGateError(errEl, "NEW CODE SENT");
        }
        window.setTimeout(() => { resendBtn.disabled = false; }, 20000);
      });
    }

    try { focusBox(0); } catch (err) { /* ignore */ }
  }

  /* ---------------------------------------------- REVIEW & SIGN (the last step)
     Every gate now ends here instead of jumping straight to the download page:
     the modal turns into the license itself — the terms to read, then a full
     name typed AND a genuine signature drawn on the pad directly below it.
     Both halves share one readiness state, so neither can skip the other.
     Only when the terms have been read to the end AND both halves exist
     does SIGN & UNLOCK come alive; that name and that drawing are stamped into
     the LICENSEE block of the PDF. Nothing is stored — they are handed forward
     in the download URL, exactly like the address. */
  function termsHTML(beat, pack) {
    const includes = (pack.includes || []).map((line) =>
      '<li>' + escapeHTML(line) + '</li>').join("");
    const helpers = window.KYROlll_HELPERS || {};
    const hasArt = !!(helpers.hasCoverArt && helpers.hasCoverArt(beat));
    const credit = (helpers.creditFor && helpers.creditFor(beat)) || "PROD. kyrolll";
    const sample = (helpers.sampleCreditFor && helpers.sampleCreditFor(beat)) || "";
    const hasLoop = !!(beat && (Array.isArray(beat.loopCredit)
      ? beat.loopCredit.some((name) => String(name || "").trim())
      : String(beat.loopCredit || "").trim()));
    /* A drop that ships an original hand-drawn cover adds two clauses: the
       exclusive cover-art usage license and the artist's retained IP. The audio
       grant, its mandatory producer credit and its zero-royalty rule stay the
       same, so the terms follow one numbering whether or not a drawing ships. */
    const artClause = hasArt
      ? '<p class="sign-terms__item"><span class="sign-terms__no">4.0</span>ORIGINAL COVER ART LICENSE — ' +
        'THIS DROP INCLUDES AN ORIGINAL HAND-DRAWN COVER. YOU RECEIVE THE ARTWORK FILE AND AN EXCLUSIVE ' +
        'LICENSE TO USE IT AS THE OFFICIAL RELEASE COVER FOR THIS BEAT ON DIGITAL STREAMING PLATFORMS ' +
        '(SPOTIFY, APPLE MUSIC, YOUTUBE, AND THE LIKE) AND IN THE PROMOTION OF THAT RELEASE. THE COVER ' +
        'LICENSE IS EXCLUSIVE TO THIS RELEASE AND NO ONE ELSE IS GRANTED IT.</p>' +
        '<p class="sign-terms__item"><span class="sign-terms__no">5.0</span>ARTIST IP RETAINED — THE ' +
        'COVER-ART USAGE LICENSE DOES NOT TRANSFER THE DRAWING ITSELF. THE LICENSOR RETAINS 100% OWNERSHIP, ' +
        'COPYRIGHT AND ALL INTELLECTUAL PROPERTY RIGHTS IN THE ORIGINAL ARTWORK, FOR FUTURE USE, ' +
        'EXHIBITIONS, PRINTS, ART BOOKS AND MERCHANDISE. YOU MAY NOT RESELL, RE-LICENSE OR OTHERWISE ' +
        'REDISTRIBUTE THE ARTWORK AS A STANDALONE WORK.</p>'
      : "";
    return '<p class="sign-terms__lead">A 100% EXCLUSIVE, FIRST-COME, FIRST-SERVED GRANT OF FULL ' +
        'OWNERSHIP TO ' + escapeHTML(beat.title) + ' — THE ' + escapeHTML(pack.name) + '.</p>' +
      '<p class="sign-terms__item"><span class="sign-terms__no">0.0</span>READ THE FULL TERMS BELOW BEFORE SIGNING. SCROLL TO THE END — SIGNING AND SUBMITTING ' +
        'INDICATES YOUR AGREEMENT TO ALL OF THESE TERMS.</p>' +
      '<p class="sign-terms__item"><span class="sign-terms__no">1.0</span>WHOEVER CLAIMS AND DOWNLOADS ' +
        'THIS BEAT RECEIVES 100% EXCLUSIVE RIGHTS AND FULL OWNERSHIP OF IT. ONCE TAKEN, NO ONE ELSE MAY ' +
        'USE, LICENSE OR CLAIM THIS BEAT — IT IS RETIRED FROM THE STORE AND NEVER ISSUED AGAIN.</p>' +
      '<p class="sign-terms__item"><span class="sign-terms__no">2.0</span>MANDATORY PRODUCER CREDIT. EVERY ' +
        'RELEASE, UPLOAD AND DISTRIBUTION OF THIS BEAT MUST CARRY THE CREDIT ' + escapeHTML(credit) +
        ' IN THE TRACK AND RELEASE CREDITS ON EVERY PLATFORM, INCLUDING SPOTIFY AND APPLE MUSIC. ' +
        'A SPECIFIC TITLE FORMAT IS NOT REQUIRED. THE CREDIT IS A CONDITION OF THIS GRANT AND MAY NOT BE ' +
        'ABBREVIATED OR OMITTED.' +
        (hasLoop ? ' THE LOOP CONTRIBUTOR(S) MUST ALSO BE CREDITED ALONGSIDE THE PRODUCER.' : '') +
        (sample ? ' THE SOURCE RECORD ' + escapeHTML(sample) + ' MUST ALSO BE CREDITED IN THE RELEASE METADATA.' : '') +
        (!hasLoop && !sample ? ' THE BEAT AND ITS SAMPLES ARE ORIGINAL TO THE PRODUCER.' : '') + '</p>' +
      '<p class="sign-terms__item"><span class="sign-terms__no">3.0</span>UNLIMITED COMMERCIAL AND ' +
        'NON-COMMERCIAL USE — STREAMING, DISTRIBUTION, SYNC, LIVE PERFORMANCES AND MONETIZATION — WITH ' +
        'ZERO ROYALTIES OWED TO THE LICENSOR. YOU KEEP 100% OF WHAT YOU EARN.</p>' +
      artClause +
      '<p class="sign-terms__item"><span class="sign-terms__no">' + (hasArt ? "6.0" : "4.0") +
        '</span>WHAT THIS PACKAGE INCLUDES:</p>' +
      '<ul class="sign-terms__list">' + includes +
        (hasArt ? '<li>ORIGINAL HAND-DRAWN COVER ART FILE + COVER ART LICENSE</li>' : "") +
        '</ul>' +
      '<p class="sign-terms__item"><span class="sign-terms__no">' + (hasArt ? "7.0" : "5.0") +
        '</span>YOUR SIGNATURE IS STAMPED INTO ' +
        'THE LICENSEE BLOCK OF THE PDF CERTIFICATE, WHICH CARRIES ITS OWN UNIQUE SERIAL AND THIS BEAT\'S ' +
        'TEMPO AND KEY. NOTHING IS SAVED TO YOUR DEVICE.</p>' +
      '<p class="sign-terms__end">END OF TERMS</p>';
  }

  function showSignStage(beat, pack, email, onUnlocked, optin) {
    const modal = gate && gate.el;
    const card = modal && modal.querySelector(".gate-panel__card");
    if (!modal || !card) return;
    resizeHost();
    const inlineSign = !!(gate && gate.inline);
    const head = inlineSign
      ? stepRail("terms") +
        '<div class="gate-panel__head">' +
          '<h2 class="gate-panel__title" id="gate-title">REVIEW &amp; SIGN</h2>' +
          '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + '</span>' +
        '</div>'
      : stepRail("terms") +
        '<span class="gate-panel__kicker">' + escapeHTML(pack.name) + '</span>' +
        '<h2 class="gate-panel__title" id="gate-title">LICENSE REVIEW &amp; SIGNATURE</h2>' +
        '<p class="gate-panel__copy">READ THE TERMS, TYPE YOUR FULL NAME, DRAW YOUR SIGNATURE, AND YOUR FILES UNLOCK.</p>';
    /* The compact flow asks for the name on a single terminal line, exactly like
       the email step: no label block, no box, just the hairline. The non-inline
       surfaces keep the labelled field. */
    const nameField = inlineSign
      ? '<label class="gate-field gate-field--line" data-sign-field for="sign-name">' +
          '<input class="gate-input" id="sign-name" name="signature" type="text" autocomplete="off" ' +
            'autocapitalize="characters" enterkeyhint="done" spellcheck="false" maxlength="48" ' +
            'placeholder="FIRST &amp; LAST NAME">' +
          '<span class="gate-field__tick" aria-hidden="true">' + tickSVG() + '</span>' +
        '</label>'
      : '<label class="gate-field" data-sign-field for="sign-name">' +
          '<span class="gate-field__label">FULL NAME — FIRST AND LAST' +
            '<span class="gate-field__tick" aria-hidden="true">' + tickSVG() + '</span></span>' +
          '<input class="gate-input" id="sign-name" name="signature" type="text" autocomplete="off" ' +
            'autocapitalize="characters" enterkeyhint="done" spellcheck="false" maxlength="48" ' +
            'placeholder="TYPE YOUR FULL NAME">' +
        '</label>';
    card.className = "gate-panel__card gate-panel__card--sign";
    card.innerHTML =
      head +
      '<div class="sign-terms" data-sign-terms role="region" tabindex="0" aria-label="License terms">' +
        termsHTML(beat, pack) +
      '</div>' +
      /* A guided nudge for a stalled visitor: if the terms have not been read
         (scrolled to the end) after a short delay, the card explains why
         SIGN & UNLOCK is still locked and offers one tap that scrolls the
         terms pane straight to the end. */
      '<div class="sign-help" data-sign-help data-sign-nudge data-contract-help hidden aria-live="polite">' +
        '<span class="sign-help__text">READ &amp; SCROLL THROUGH THE TERMS TO CONTINUE</span>' +
      '</div>' +
      /* The FULL NAME field sits directly above the signature pad: the typed
         name attributes the license and is always required, with no mode to
         switch through. */
      nameField +
      /* The signature sheet: a clean field, so the customer never signs over the
         brand's flower mark. It is clearly labelled as the box to sign in, and
         the pad carries a "SIGN HERE" prompt until the first stroke lands. */
      '<div class="sign-sheet">' +
        '<div class="sign-sheet__head">' +
          '<span class="sign-sheet__label">SIGNATURE — SIGN IN THE BOX TO AGREE</span>' +
          '<span class="sign-sheet__note">DRAW YOUR FULL SIGNATURE BELOW. IT IS STAMPED ONTO YOUR LICENSE PDF.</span>' +
        '</div>' +
        '<div class="sign-pad" data-sign-pad>' +
          '<div class="sign-pad__field">' +
            '<canvas class="sign-pad__canvas" data-sign-canvas width="' + SIGN_PAD.w + '" height="' + SIGN_PAD.h + '"></canvas>' +
            '<span class="sign-pad__prompt" data-sign-prompt aria-hidden="true">SIGN HERE</span>' +
          '</div>' +
          '<div class="sign-pad__row"><span class="sign-pad__hint">DRAG TO SIGN — MOUSE OR FINGER</span>' +
            '<button type="button" class="sign-pad__clear" data-sign-clear>CLEAR</button></div>' +
        '</div>' +
        '<span class="license-cert__stamp" data-sign-stamp data-stamped="false"></span>' +
      '</div>' +
      '<p class="gate-error" id="gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-gate-cancel>CANCEL</button>' +
        '<button type="button" class="kyrolll-btn" data-sign-submit disabled>SIGN &amp; UNLOCK</button>' +
      '</div>' +
      /* The initial hint already states the required order, so the card reads
         correctly in the frame before the first `refresh()`. */
      '<p class="gate-panel__hint" id="gate-hint">SCROLL THROUGH THE TERMS TO THE END</p>';
    wireGateDismiss(modal);

    const terms = card.querySelector("[data-sign-terms]");
    const field = card.querySelector("[data-sign-field]");
    const nameInput = card.querySelector("#sign-name");
    const padEl = card.querySelector("[data-sign-pad]");
    const canvas = card.querySelector("[data-sign-canvas]");
    const stamp = card.querySelector("[data-sign-stamp]");
    const errEl = card.querySelector("#gate-error");
    const hint = card.querySelector("#gate-hint");
    const submitBtn = card.querySelector("[data-sign-submit]");
    const helpBanner = card.querySelector("[data-sign-help]");

    let strokes = [];
    let current = null;
    let submitted = false;
    const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;

    /* The breadcrumb follows the visitor through the one combined card: the
       terms while they are unread, the name once the terms are read, then the
       signature once a full name is on file. Files is the next stage and is
       painted by `showFilesStage`. */
    function setRail(activeKey) {
      const items = card.querySelectorAll(".sign-steps__item");
      if (!items.length) return;
      const at = FLOW_STEPS.findIndex((step) => step[0] === activeKey);
      items.forEach((item, i) => {
        item.classList.toggle("is-active", i === at);
        item.classList.toggle("is-done", i < at);
      });
    }

    /* A crisp pen on a retina phone: the bitmap is scaled by the device pixel
       ratio (capped at 2×) while the strokes stay normalised 0..1, so the ink is
       sharp on any screen and the drawing — and the payload it travels in — is
       identical everywhere. */
    if (canvas && ctx) {
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      if (dpr > 1) {
        canvas.width = Math.round(SIGN_PAD.w * dpr);
        canvas.height = Math.round(SIGN_PAD.h * dpr);
      }
    }

    /* Terms read to the end (or short enough to fit without scrolling). Once the
       visitor has reached the bottom it stays "read" — a reflow that grew the
       card (a hint line, a stamp) must not un-read it and lock the button. */
    let termsEverRead = false;
    function termsRead() {
      if (!terms) return true;
      const read = terms.scrollHeight <= terms.clientHeight + 4 ||
        terms.scrollTop + terms.clientHeight >= terms.scrollHeight - 6;
      if (read) termsEverRead = true;
      return read || termsEverRead;
    }
    function typedName() { return String(nameInput && nameInput.value || "").trim(); }
    function drawPoints() { return strokes.reduce((sum, stroke) => sum + stroke.length, 0); }
    /* How much of the pad the drawing actually covers: a tap, a dot or a two-point
       flick fails this, so the pad cannot be satisfied with a stray mark. */
    function strokeSpan() {
      if (!strokes.length) return 0;
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      strokes.forEach((stroke) => stroke.forEach((point) => {
        minX = Math.min(minX, point[0]); maxX = Math.max(maxX, point[0]);
        minY = Math.min(minY, point[1]); maxY = Math.max(maxY, point[1]);
      }));
      return (maxX - minX) + (maxY - minY);
    }
    function drawingValid() {
      return strokes.length > 0 && drawPoints() >= SIGN_INK_MIN && strokeSpan() >= SIGN_SPAN_MIN;
    }
    /* The one readiness rule:
         isFullName(name) && a genuine drawing on the pad
       The name field is not a shortcut past the pad and the pad is not a
       shortcut past the name. */
    function hasDrawnSignature() {
      return drawingValid();
    }
    function isReady() {
      return isFullName(typedName()) && hasDrawnSignature();
    }
    function nameProblem() {
      const value = typedName();
      if (!value) return "ENTER YOUR FULL NAME — FIRST AND LAST";
      if (!isFullName(value)) return "FIRST AND LAST NAME REQUIRED — A SINGLE WORD CANNOT SIGN";
      return "";
    }
    /* The unlock button's whole state — and deliberately NOT the error line.
       Reporting a refusal makes the card grow, the terms pane takes a scroll
       from that reflow, and the pane's own scroll listener used to land here:
       the refusal hid itself in the very frame it was announced. Only a
       deliberate edit clears it (see `refresh`). */
    function applyState() {
      const read = termsRead();
      const named = isFullName(typedName());
      const drawn = hasDrawnSignature();
      /* The one readiness condition the visitor sees. */
      const signed = isReady();
      const ready = read && signed;
      if (submitBtn) submitBtn.disabled = !ready;
      if (field) field.classList.toggle("is-valid", named);
      /* The pad's "SIGN HERE" prompt belongs to the empty state: the first
         stroke hides it so the ink is never read through a label. */
      if (padEl) padEl.classList.toggle("has-ink", strokes.length > 0);
      if (inlineSign) setRail(!read ? "terms" : (named ? "sign" : "name"));
      if (stamp) {
        let label = "NOTHING SIGNED YET";
        if (signed) label = "SIGNATURE CAPTURED — " + strokes.length + " STROKE" + (strokes.length === 1 ? "" : "S");
        else if (drawn) label = "FULL NAME REQUIRED — FIRST AND LAST";
        else if (typedName()) label = typedName().toUpperCase();
        stamp.textContent = label;
        stamp.dataset.stamped = signed ? "true" : "false";
      }
      if (hint) {
        /* The three synchronized states, in one place: the pad is the missing
           half when the name is set, the name is the missing half when the pad
           is signed, and only both together is "all set" (with the terms read). */
        if (signed) hint.textContent = read ? "ALL SET — SIGN & UNLOCK" : "SCROLL THROUGH THE TERMS TO THE END";
        else if (named) hint.textContent = "FULL NAME SET — DRAW YOUR SIGNATURE ON THE PAD TO UNLOCK";
        else if (drawn) hint.textContent = "SIGNATURE CAPTURED — ENTER YOUR FULL FIRST & LAST NAME TO UNLOCK";
        else if (typedName()) hint.textContent = nameProblem();
        else hint.textContent = read ? "ENTER YOUR FULL NAME — FIRST AND LAST" : "SCROLL THROUGH THE TERMS TO THE END";
      }
    }
    /* A visitor editing something also dismisses a refusal that no longer
       applies. */
    function refresh() {
      applyState();
      if (errEl) hideGateError(errEl);
    }
    /* Guided nudge for a stalled sign stage: after a short delay with the terms
       still unread, explain why SIGN & UNLOCK is locked and offer a one-tap
       scroll to the end of the terms pane. */
    let helpTimer = null;
    let lastActivityAt = Date.now();
    const HELP_DELAY = 9000;
    function markActivity() {
      lastActivityAt = Date.now();
      if (helpTimer) { clearTimeout(helpTimer); helpTimer = null; }
      hideHelp();
    }
    function hideHelp() {
      if (helpBanner) helpBanner.hidden = true;
    }
    function showHelp() {
      if (!helpBanner) return;
      if (termsRead()) { hideHelp(); return; }
      if (Date.now() - lastActivityAt < HELP_DELAY) return;
      helpBanner.hidden = false;
    }
    function armHelp() {
      if (helpTimer) clearTimeout(helpTimer);
      helpTimer = setTimeout(() => {
        if (terms && !termsRead() && Date.now() - lastActivityAt >= HELP_DELAY) showHelp();
      }, HELP_DELAY);
    }
    /* ----------------------------------------------------------- the pad */
    function paint() {
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.6 * (canvas.width / SIGN_PAD.w);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      strokes.forEach((stroke) => {
        ctx.beginPath();
        stroke.forEach((point, i) => {
          const x = point[0] * canvas.width, y = point[1] * canvas.height;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      });
    }
    function pointAt(event) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / (rect.width || 1);
      const y = (event.clientY - rect.top) / (rect.height || 1);
      return [Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1)];
    }
    if (canvas) {
      canvas.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ } }
        current = [pointAt(event)];
        strokes.push(current);
        paint();
        refresh();
        markActivity(); if (!termsRead()) armHelp();
      });
      canvas.addEventListener("pointermove", (event) => {
        if (!current) return;
        event.preventDefault();
        const point = pointAt(event);
        const last = current[current.length - 1];
        /* Thin the trail: a point is only kept when the pen really moved, which
           keeps both the drawing and its URL payload small. */
        if (current.length >= SIGN_POINTS) return;
        if (Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) < 0.004) return;
        current.push(point);
        paint();
        refresh();
        markActivity(); if (!termsRead()) armHelp();
      });
      /* A stroke ends when the pen lifts. On touch it must NOT end because the
         finger slid past an edge (the pointer is captured, so the drawing keeps
         going) — a dropped stroke is exactly the "had to sign it twice" bug. */
      ["pointerup", "pointercancel"].forEach((type) =>
        canvas.addEventListener(type, () => {
          current = null;
          /* A finished drawing that has no valid full name on file reports the
             one thing still missing, instead of letting a bare stroke read as a
             signature. */
          if (drawingValid() && !isFullName(typedName())) {
            showGateError(errEl, "ENTER YOUR FULL NAME — FIRST AND LAST TO UNLOCK");
          }
        }));
      canvas.addEventListener("pointerleave", (event) => {
        if (event && event.pointerType !== "mouse") return;
        current = null;
      });
      /* No long-press menu / text selection while signing on a phone. */
      canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    }
    const clearBtn = card.querySelector("[data-sign-clear]");
    if (clearBtn) clearBtn.addEventListener("click", () => {
      strokes = [];
      current = null;
      paint();
      refresh();
      markActivity(); if (!termsRead()) armHelp();
    });

    if (nameInput) {
      nameInput.addEventListener("input", () => { refresh(); markActivity(); if (!termsRead()) armHelp(); });
      nameInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        submitBtn && submitBtn.click();
      });
      setTimeout(() => {
        try { nameInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }, 60);
    }
    /* Entering REVIEW & SIGN lands the visitor on the form itself. The stage is
       taller than most viewports (terms pane + name + pad + actions), so once
       the card has laid out, the action row — with the name field and the pad
       directly above it — is scrolled into clear view. `block: "nearest"`
       never moves a form that already fits, and reduced motion switches the
       glide for an instant jump. It runs once, on entry, so it can never fight
       a visitor who is scrolling or signing. */
    setTimeout(() => {
      const actions = card.querySelector(".gate-panel__actions") || card;
      const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      try {
        actions.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
      } catch (err) { /* ignore */ }
    }, 140);
    /* Reading the terms is not an edit: it moves the button's state and nothing
       else. `refresh` here is what made a scroll dismiss a refusal. */
    if (terms) terms.addEventListener("scroll", () => {
      applyState();
      if (termsRead()) { hideHelp(); if (helpTimer) clearTimeout(helpTimer); }
    }, { passive: true });
    /* The first pass is deferred by one frame, because the sheet has to be laid
       out before its terms pane can report whether it scrolls. */
    requestAnimationFrame(() => { applyState(); markActivity(); armHelp(); });

    if (submitBtn) submitBtn.addEventListener("click", () => {
      if (helpTimer) clearTimeout(helpTimer);
      if (submitted) return;
      if (!termsRead()) { showGateError(errEl, "READ THE TERMS TO THE END FIRST"); return; }
      /* The full name is enforced again here — the one thing a script can do is
         strip the `disabled` attribute, so a single word is refused on submit. */
      if (!isFullName(typedName())) {
        showGateError(errEl, nameProblem() || "TYPE YOUR FULL NAME TO UNLOCK");
        return;
      }
      /* The drawing is enforced again here too: the readiness rule is one shared
         state, so a script that strips `disabled` still cannot turn a typed name
         into a license without the pad's ink. */
      if (!hasDrawnSignature()) {
        showGateError(errEl, "DRAW YOUR FULL SIGNATURE ON THE PAD TO UNLOCK");
        return;
      }
      /* Capture BOTH halves — the typed full name AND the drawn signature — and
         hand them to the flow together. The
         full name is what attributes the drawing in the PDF's LICENSEE metadata
         line; `setSignature` clears a drawing, so the strokes are laid back over
         the name last. */
      setSignature(typedName());
      setDrawnSignature(strokes);
      submitted = true;
      submitBtn.disabled = true;
      if (hint) hint.textContent = "SIGNED — UNLOCKING YOUR FILES…";
      /* This is the single authoritative Formspree POST. By now the email step
         has supplied the address and opt-in, and this stage supplies the
         verified name and drawing, so the record is complete. The serial is
         minted here and travels in the flow URL so the download page — and the
         PDF it issues — print exactly the serial already recorded. */
      const serial = makeLicenseSerial(beat);
      const payload = analyticsPayload(beat, pack, email, typedName(), serial, optin, strokes.length);
      postAnalytics(payload).then((res) => {
        if (!res.ok && typeof console !== "undefined") console.warn("kyrolll analytics post failed:", res.error);
      });
      /* The drop opt-in itself is not a Formspree submission: it goes straight
         to the store's shared Supabase subscriber register. Best-effort, so a
         failed write never holds the files back. */
      saveDropSubscriber(email, "beat", optin, true, beatSubscriberContext(beat, pack, serial));
      /* The panel stays in place and turns into the ALL SET confirmation; the
         flow moves on from `finalizeGate`, which collapses it on the way out. */
      finalizeGate(beat, pack, onUnlocked, email, serial);
    });
  }

  /* Common completion: record the grant for this page view (a record only — it
     never skips a later gate), then proceed and hand the just-submitted address
     and the serial minted at SIGN & UNLOCK to the next step. Nothing about the
     gate input is ever written down. The exclusive claim is the one durable
     record, and it is issued exactly once: if another tab claimed the beat while
     this gate was open, the flow is refused instead of handing over a second
     exclusive license. */
  function finalizeGate(beat, pack, onUnlocked, email, serial) {
    const complete = () => {
      /* A gate cancelled while the claim was in flight hands over nothing: the
         visitor closed it deliberately, and no navigation rides out behind the
         panel they dismissed. */
      if (!gate) return;
      rememberGrant(beat.id, pack.id, email);
      if (gate.inline) {
        /* The unified inline flow: the same panel turns into the files shelf,
           with the license beside them. Nothing navigates and no separate
           download page is ever needed — the record is still on screen. The
           shelf is a confirmation rather than a destination for every beat
           (retired or not), so it closes itself after the buyer has had it;
           any interaction re-arms the window. The record's own controls stay
           one tap away. */
        showFilesStage(beat, pack, email, serial, { claimed: pack.id === "exclusive" });
        if (onUnlocked) onUnlocked(beat, pack, email || "", serial || "");
        return;
      }
      showSuccessPanel();
      setTimeout(() => {
        closeGate();
        if (onUnlocked) onUnlocked(beat, pack, email || "", serial || "");
      }, 1400);
    };
    /* The exclusive license is the claim, so it is issued through the
       register's claim path: it refreshes the shared seed, writes the lock
       immediately, publishes it to the bus and confirms no earlier claim won.
       A refusal means another device secured the beat while this gate was open,
       so no second exclusive license is handed over and the record repaints as
       sold out. Nothing here trusts a cached unlock: the claim is re-decided on
       every signature, for every beat. */
    if (pack.id === "exclusive") {
      const h = helpers();
      const claim = h && h.claimExclusive
        ? h.claimExclusive(beat.id)
        : Promise.resolve(h && h.lockExclusive ? h.lockExclusive(beat.id) : true);
      Promise.resolve(claim).then((claimed) => {
        if (!claimed) {
          closeGate();
          showToast("CLAIMED / SOLD OUT — THIS BEAT IS SECURED");
          return;
        }
        complete();
      });
      return;
    }
    complete();
  }

  /* ------------------------------------------------------------ gate errors */
  function showGateError(el, message) {
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }
  function hideGateError(el) {
    if (!el) return;
    el.hidden = true;
    el.textContent = "";
  }

  /* ------------------------------------------------------- the gate hand-off
     Validate the email step and hand the card to REVIEW & SIGN. The one
     Formspree POST deliberately does not happen here: it belongs at SIGN &
     UNLOCK, where the full name, the drawing and the license serial also exist,
     so a record can never arrive half-empty. The button is only ever enabled
     once the whole form is valid, so this is also the Enter-key and defensive
     path. */
  async function submitGate(beat, pack, modal, onUnlocked, read) {
    const errEl = modal.querySelector("#gate-error");
    const submit = modal.querySelector("[data-gate-submit]");
    const input = modal.querySelector("#gate-email");
    const state = (read && read()) || {};
    if (!EMAIL_RE.test(String(state.email || ""))) {
      showGateError(errEl, "ENTER A VALID EMAIL ADDRESS");
      try { if (input) input.focus(); } catch (err) { /* ignore */ }
      return;
    }
    if (!state.optin) {
      showGateError(errEl, "TICK THE BOX TO UNLOCK YOUR DOWNLOAD");
      return;
    }
    hideGateError(errEl);
    if (submit) submit.disabled = true;
    const hint = modal.querySelector("#gate-hint");

    const AUTH = window.KYROlll_AUTH;
    const configured = !!(AUTH && typeof AUTH.isConfigured === "function" && AUTH.isConfigured());

    /* No Supabase configured: keep the original behaviour so downloads never
       break on a preview or a misconfigured deploy. */
    if (!configured) {
      if (hint) hint.textContent = "EMAIL CONFIRMED — REVIEW & SIGN TO UNLOCK";
      showSignStage(beat, pack, state.email, onUnlocked, state.optin);
      return;
    }

    /* A verified session for this same address skips the code entirely. */
    try {
      if (typeof AUTH.isVerified === "function" && AUTH.isVerified(state.email)) {
        if (hint) hint.textContent = "EMAIL VERIFIED — REVIEW & SIGN TO UNLOCK";
        showSignStage(beat, pack, state.email, onUnlocked, state.optin);
        return;
      }
    } catch (e) { /* fall through to OTP */ }

    if (hint) hint.textContent = "SENDING VERIFICATION CODE…";
    let res;
    try { res = await AUTH.requestOtp(state.email); }
    catch (e) { res = { ok: false, error: (e && e.message) || "network error" }; }
    if (!res || !res.ok) {
      showGateError(errEl, (res && res.error) ? String(res.error).toUpperCase() : "COULD NOT SEND CODE — TRY AGAIN");
      if (submit) submit.disabled = false;
      if (hint) hint.textContent = "ENTER EMAIL, TICK THE BOX AND SUBMIT";
      return;
    }
    showCodeStage(beat, pack, state.email, onUnlocked, state.optin);
  }

  /* ---------------------------------------------------------- openGate dispatcher
     `opts.host` names the slot the panel expands into (the focus sheet passes
     its own). Without one, the first visible `[data-gate-host]` on the page is
     used, so the beat card and the download page open the same panel in their
     own column. There is no overlay fallback: the last resort is the page's
     own <main>. */
  function openGate(beat, pack, onUnlocked, opts) {
    closeGate();
    /* No session shortcut: selecting a package always renders the gate from
       scratch and always requires the REVIEW & SIGNATURE stage, even if this
       view already passed it. The in-page `grants` Map is only a record for the
       API — it is never consulted to skip a step. */
    const host = resolveGateHost(opts && opts.host);
    const panel = document.createElement("div");
    panel.className = "gate-panel";
    panel.setAttribute("data-gate-panel", "");

    /* Every package opens the same two-step gate: the email form now, then the
       REVIEW & SIGN stage. There is no social step, no like and no follow to
       verify, so the panel is one clean sheet. */
    const body = emailGateBody(pack, { inline: !!(opts && opts.inline) });
    const hideTitle = !!(opts && opts.inline);
    panel.innerHTML = gateCard(pack, beat, null, body, "", hideTitle);
    gate = {
      el: panel, host: host, inline: !!(opts && opts.inline),
      beatId: beat.id, packageId: pack.id
    };
    document.documentElement.classList.add("gate-open");
    document.dispatchEvent(new CustomEvent("kyrolll:gate-open", {
      detail: { beatId: beat.id, packageId: pack.id }
    }));

    if (host) {
      expandHost(host, panel);
    } else {
      /* Defensive: a page with no declared slot still gets the panel inline,
         inside its own content column — never a floating window over it. */
      (document.querySelector("main") || document.body).appendChild(panel);
    }

    const modal = panel;
    const submit = modal.querySelector("[data-gate-submit]");
    const input = modal.querySelector("#gate-email");
    const optin = modal.querySelector("#gate-optin");
    const errEl = modal.querySelector("#gate-error");
    const hint = modal.querySelector("#gate-hint");
    const form = modal.querySelector("[data-gate-form]");
    if (form) form.addEventListener("submit", (ev) => ev.preventDefault());

    /* The whole gate, for every package: the address AND the mandatory opt-in,
       then the license. Nothing else stands in front of the files — no social
       step, no like, no follow, no subscribe. */
    const STEP_COPY = {
      idle: "ENTER EMAIL, TICK THE BOX AND SUBMIT",
      ready: "ALL SET — REVIEW & SIGN"
    };
    const readState = () => ({
      email: String(input && input.value || "").trim(),
      optin: !!(optin && optin.checked)
    });
    function refresh() {
      const emailOk = EMAIL_RE.test(String(input && input.value || "").trim());
      const ready = emailOk && !!(optin && optin.checked);
      submit.disabled = !ready;
      setFieldValid(modal, emailOk);
      hideGateError(errEl);
      if (hint) hint.textContent = ready ? STEP_COPY.ready : STEP_COPY.idle;
    }
    input && input.addEventListener("input", refresh);
    optin && optin.addEventListener("change", refresh);
    input && input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      submitGate(beat, pack, modal, onUnlocked, readState);
    });
    submit.addEventListener("click", () => submitGate(beat, pack, modal, onUnlocked, readState));
    refresh();

    /* Every gate opens straight on the field, so the caret goes into it — but
       the page is never wrenched to the top doing it: the field is focused
       without scrolling and the panel itself is eased into view inside its own
       scroll container. The address is never prefilled: a fresh gate is always
       a fresh gate. */
    if (input) setTimeout(() => { try { input.focus({ preventScroll: true }); input.select(); } catch (err) { /* ignore */ } }, 90);
    /* Once the expansion has settled the panel is brought fully into its own
       scroll container — measured after the growth, so the buttons at the foot
       of the form are on screen and not just the first field. */
    setTimeout(() => {
      const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      try { panel.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }); } catch (err) { /* ignore */ }
    }, 600);

    // The only dismissal is CANCEL (bound by `wireGateDismiss` below). There is
    // deliberately no Escape or outside-click close, so a stray tap or key can
    // never wipe the gate or the signature in progress.
    wireGateDismiss(modal);
  }

  /* ------------------------------------------------------ drop subscribers
     Record the gate's opt-in in the store's subscriber register
     (`drop_subscribers` in Supabase, written by supabase-subscribers.js). The
     beat gate is source "beat"; the kyrolll MANAGER gate records "app" from
     studio.js. Only an opted-in address is written and nothing is kept in the
     browser, so the register is the single source for drop mail.

     `context` names where the opt-in came from (section, item and a small
     metadata record), so one register can tell a beat from a build. */
  function saveDropSubscriber(email, source, optin, verified, context) {
    const subs = window.KYROlll_SUBSCRIBERS;
    if (!subs || typeof subs.save !== "function") return;
    const extra = context || {};
    try {
      Promise.resolve(subs.save({
        email: email,
        source: source,
        optedIn: !!optin,
        verified: !!verified,
        section: extra.section,
        itemId: extra.itemId,
        itemTitle: extra.itemTitle,
        metadata: extra.metadata,
        interest: extra.interest
      })).catch(() => { /* the record is never a gate on the files */ });
    } catch (e) { /* the record is never a gate on the files */ }
  }

  /* The beat's own context for the subscriber row: the archive section, the
     record, and a small record of the flow (package, serial, the steps that
     were actually completed). No address and no signature ever goes here. */
  function beatSubscriberContext(beat, pack, serial) {
    return {
      section: "FREE BEATS",
      itemId: beat && beat.id,
      itemTitle: beat && beat.title,
      interest: {
        type: "beat",
        slug: (beat && (beat.slug || beat.id)) || "",
        name: (beat && beat.title) || "",
        source: "web",
        category: "beats",
        eventType: "download",
        metadata: {
          surface: "beat gate",
          category: "beats",
          beatId: beat && beat.id,
          package: pack && pack.id
        }
      },
      metadata: {
        surface: "beat gate",
        category: "beats",
        beat: {
          id: beat && beat.id,
          title: beat && beat.title,
          bpm: beat && beat.bpm,
          key: beat && beat.key
        },
        package: pack && pack.id,
        license: serial,
        actions: ["email gate", "license signed", "exclusive claim"]
      }
    };
  }

  /* ------------------------------------------------------- analytics submission
     The licence/claim record: a JSON record to the configured provider
     (Formspree) at SIGN & UNLOCK, once every field exists. `keepalive` lets the
     request finish while the flow moves on to the download page, so the record
     is not lost to the navigation. The promise never rejects — a failed post
     never blocks the free files, it is logged and the unlock continues. */
  function postAnalytics(payload) {
    const endpoint = newsletterEndpoint();
    if (!endpoint) return Promise.resolve({ ok: false, error: "no newsletter endpoint configured" });
    return fetch(endpoint, {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload || {}),
      keepalive: true
    }).then((res) => {
      if (!res || !res.ok) return { ok: false, error: "HTTP " + (res ? res.status : "0") };
      return { ok: true };
    }).catch((err) => ({ ok: false, error: (err && err.message) || "network error" }));
  }

  /* toast */
  let toastTimer = 0;
  function showToast(message) {
    let toast = document.querySelector(".kyrolll-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "kyrolll-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  /* One delegated listener for every "DOWNLOAD FREE" trigger on the page —
     installed once, at module load, in the capture phase, so a re-rendered grid
     keeps working and no per-button listener is ever left behind. */
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;
    /* A tap inside the open drawer belongs to the drawer, never to the button. */
    if (target.closest(".download-menu")) return;
    const btn = target.closest(".download-trigger, [data-download-trigger]");
    /* The button is the whole control: a tap that lands on the strip it lives in
       (a catalog tile's footer is padding around a slim button, and a finger is
       not a pixel) is the same intent, so the nearest trigger inside that
       container is opened. Without this a tap that missed the button by a couple
       of pixels did nothing but follow the tile's own link. */
    const host = btn ? null : target.closest(".download-actions, .catalog-tile__actions");
    const trigger = btn || (host ? host.querySelector("[data-download-trigger]") : null);
    if (!trigger) return;
    event.preventDefault();
    event.stopPropagation();
    /* The trigger is a switch, not a one-way opener: a second tap closes the
       drawer it opened. Re-rendering it instead (the old behaviour) restarted its
       reveal animation under the finger and read as a second, stray panel. */
    if (activeMenu && activeMenu.anchor === trigger) { closeMenu(); return; }
    const beatId = trigger.getAttribute("data-beat-id");
    if (beatId) openMenu(trigger, beatId);
  }, true);

  /* The only memory in this module is the in-page `grants` Map: no storage
     write, no cookie, no unlock set that outlives the page and no remembered
     address. `isUnlocked` answers from that Map alone, so it is false on every
     fresh load, and the address a visitor typed only travels forward inside the
     current flow's URL. */
  window.KYROlll_DOWNLOADS = {
    isUnlocked: isUnlocked,
    isFullName: isFullName,
    setSignature: setSignature,
    setDrawnSignature: setDrawnSignature,
    signaturePayload: signaturePayload,
    adoptSignature: adoptSignature,
    licenseeName: licenseeName,
    downloadUrl, start, goToDownload, openMenu, closeMenu, openGate, closeGate,
    deliverablesFor: deliverablesFor,
    proFileName: proFileName,
    openOwnedFiles: openOwnedFiles,
    newsletterEndpoint, postAnalytics,
    downloadItem, showToast
  };
  } catch (e) { /* ignore top-level errors */ }
})();