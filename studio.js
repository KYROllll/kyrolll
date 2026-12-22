/* kyrolll — the studio tools view.
 *
 * The TOOLS category is the studio catalog: a hub bar over a grid of compact
 * product cards (today the kyrolll SOUL audio plug-in), with the kyrolll
 * MANAGER desktop app behind the hanging all-builds plaque every card's CTA
 * opens. The section is static markup so it paints with the page; this file only does the
 * things markup cannot: it reads the MANAGER catalog for the current version,
 * file sizes and download URLs, starts a manager download without leaving the
 * page, tilts the two product cards with the pointer, and copies the macOS
 * first-launch command to the clipboard.
 *
 * Motion is decoration only. Every pointer effect is skipped under
 * `prefers-reduced-motion` and on touch/coarse pointers, so the content is
 * fully usable with the cards at rest.
 */
(function () {
  "use strict";

  const section = document.getElementById("yx-tools");
  if (!section) return;

  const qa = (selector, scope) => [...(scope || section).querySelectorAll(selector)];
  const setText = (selector, value) => {
    if (value == null || value === "") return;
    qa(selector).forEach((node) => { node.textContent = String(value); });
  };
  /* The hub bar's instrument count is read from the catalog itself, so a new
     product card raises it without a second edit in the bar. */
  setText("[data-studio-count]", String(qa(".studio-card--plugin").length).padStart(2, "0"));

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const canTilt = () => finePointer.matches && !reducedMotion.matches;

  /* ------------------------------------------------------------- catalog */

  /* The release assets live on the MANAGER repo, but nothing on the page links
     out to it: the download rows are buttons and the file is pulled through a
     detached frame, so the visitor never leaves the store. These fallbacks are
     the last-known URLs (the markup carries the matching names) and
     `catalog.json` overwrites them as soon as it lands. */
  const DOWNLOAD_FALLBACKS = {
    macArm64: "https://github.com/KYROllll/KYROlll-MANAGER/releases/latest/download/KYROlll-MANAGER-1.0.18-arm64.dmg",
    macIntel: "https://github.com/KYROllll/KYROlll-MANAGER/releases/latest/download/KYROlll-MANAGER-1.0.18-x64.dmg",
    win: "https://github.com/KYROllll/KYROlll-MANAGER/releases/latest/download/KYROlll-MANAGER-Setup-1.0.18.exe"
  };
  const downloadUrls = Object.assign({}, DOWNLOAD_FALLBACKS);

  const DEFAULT_REPO = { owner: "KYROllll", repo: "KYROlll-MANAGER" };
  let repo = Object.assign({}, DEFAULT_REPO);
  let appVersion = "";
  let pluginVersion = "";
  let syncStarted = false;

  const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return "";
    return `${Math.round(value / 1e6)} MB`;
  }

  function formatDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
    if (!match) return "";
    const month = MONTHS[Number(match[2]) - 1];
    return month ? `${match[3]} ${month} ${match[1]}` : "";
  }

  /* The plugin drop (MT-201) has its own identity so its release alert never
     shares copy, badge or an interest row with general plug-in/app updates. */
  const PLUGIN_DROP_FALLBACK = {
    id: "MT-201",
    slug: "meltdown",
    name: "kyrolll MELTDOWN",
    shortName: "MELTDOWN",
    model: "MT-201",
    version: "1.0.0",
    releaseDate: "2026-12-25",
    formats: ["AU", "VST3"],
    platforms: ["MACOS UNIVERSAL", "WINDOWS X64"]
  };

  function pluginDropInfo() {
    return window.KYROlll_PLUGIN_DROP || PLUGIN_DROP_FALLBACK;
  }

  function pluginDropSlug() {
    const drop = pluginDropInfo();
    const base = String(drop.slug || drop.shortName || "meltdown").trim().toLowerCase();
    const model = String(drop.model || drop.id || "mt-201").trim().toLowerCase();
    return `${base}-${model}`;
  }

  function pluginDropDateLabel(drop) {
    const info = drop || pluginDropInfo();
    return formatDate(info.releaseDate) || "25 DEC 2026";
  }

  function pluginDropIdentity(drop) {
    const info = drop || pluginDropInfo();
    const id = String(info.id || info.model || "MT-201").trim();
    const name = String(info.name || "kyrolll MELTDOWN").trim();
    return {
      id: id,
      name: name,
      slug: pluginDropSlug(),
      version: String(info.version || "1.0.0"),
      date: pluginDropDateLabel(info),
      formats: Array.isArray(info.formats) ? info.formats.join(" · ") : String(info.formats || "AU · VST3"),
      platforms: Array.isArray(info.platforms) ? info.platforms.join(" · ") : String(info.platforms || "MACOS UNIVERSAL · WINDOWS X64")
    };
  }

  function isNewer(candidate, current) {
    if (!candidate) return false;
    if (!current) return true;
    const next = String(candidate).match(/\d+(?:\.\d+)*/);
    const prev = String(current).match(/\d+(?:\.\d+)*/);
    if (!next) return false;
    if (!prev) return true;
    const a = next[0].split(".").map(Number);
    const b = prev[0].split(".").map(Number);
    for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
      const delta = (a[index] || 0) - (b[index] || 0);
      if (delta !== 0) return delta > 0;
    }
    return false;
  }

  function fileNameFromUrl(url) {
    const match = /\/([^/?#]+)(?:[?#].*)?$/.exec(String(url || ""));
    return match ? decodeURIComponent(match[1]) : "";
  }

  /* A release asset is matched by what it is, not by a hard-coded name, so a
     future build number or a renamed installer still finds its row. */
  function assetKey(name) {
    const lower = String(name || "").toLowerCase();
    if (lower.endsWith(".dmg")) {
      if (/arm64|aarch64|apple/.test(lower)) return "macArm64";
      if (/x64|intel|x86_64/.test(lower)) return "macIntel";
      return null;
    }
    if (lower.endsWith(".exe")) return "win";
    return null;
  }

  function catalogSnapshot(data) {
    const app = data && data.app;
    if (!app) return null;
    const downloads = {};
    Object.keys(app.downloads || {}).forEach((key) => {
      const item = app.downloads[key];
      if (!item || !item.url) return;
      downloads[key] = { url: item.url, size: item.size, file: fileNameFromUrl(item.url) };
    });
    const plugin = Array.isArray(data.plugins)
      ? (data.plugins.find((item) => item && item.id === "kyrolll-soul") || data.plugins[0])
      : null;
    return {
      version: app.latestVersion,
      releasedAt: app.releasedAt,
      downloads,
      pluginVersion: plugin && plugin.version
    };
  }

  function releaseSnapshot(release) {
    if (!release || release.draft || release.prerelease) return null;
    const version = String(release.tag_name || release.name || "").replace(/^v/i, "").trim();
    const downloads = {};
    (Array.isArray(release.assets) ? release.assets : []).forEach((asset) => {
      const key = assetKey(asset && asset.name);
      if (!key || downloads[key]) return;
      downloads[key] = {
        url: asset.browser_download_url,
        size: asset.size,
        file: asset.name
      };
    });
    return { version, releasedAt: release.published_at, downloads };
  }

  /* Versions only ever move forwards: a stale catalog or an old release can
     never pull a newer page back down. The plug-in version is independent of
     the desktop app and is adopted on its own. */
  function adoptSnapshot(snapshot) {
    if (!snapshot) return false;
    let applied = false;
    if (snapshot.version && isNewer(snapshot.version, appVersion)) {
      applied = true;
      appVersion = snapshot.version;
      setText("[data-studio-version]", appVersion);
      const released = formatDate(snapshot.releasedAt);
      if (released) setText("[data-studio-released]", released);
      const downloads = snapshot.downloads || {};
      Object.keys(downloads).forEach((key) => {
        const item = downloads[key];
        if (!item || !item.url) return;
        downloadUrls[key] = item.url;
        if (item.size) {
          const size = formatBytes(item.size);
          if (size) qa(`[data-studio-size="${key}"]`).forEach((node) => { node.textContent = size; });
        }
        if (item.file) {
          qa(`[data-studio-build="${key}"]`).forEach((node) => {
            node.setAttribute("data-studio-file", item.file);
          });
        }
      });
    }
    if (snapshot.pluginVersion && isNewer(snapshot.pluginVersion, pluginVersion)) {
      pluginVersion = snapshot.pluginVersion;
      setText("[data-studio-plugin-version]", pluginVersion);
    }
    return applied;
  }

  function readRepo(data) {
    const info = data && data.repository;
    if (!info || !info.owner || !info.repo) return;
    repo = { owner: info.owner, repo: info.repo };
  }

  /* A local copy of the MANAGER catalog is the seed: it paints the release
     numbers and asset URLs with no network at all, so a failed or slow fetch
     never leaves a dead download button. Bump the `v` query whenever
     catalog.json changes: it is the cache-buster a static host needs
     (server.mjs only revalidates .html/.js/.mjs/.css). */
  fetch("catalog.json?v=4", { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data) return;
      readRepo(data);
      adoptSnapshot(catalogSnapshot(data));
    })
    .catch(() => {});

  /* The live sync. Two independent public reads, both CORS-enabled and both
     optional: the repo's own catalog carries the plug-in version, and the
     Releases API is the authority on the desktop app and its assets. Each one
     only speaks when it is ahead of what the page already shows, so publishing
     a release is the whole update — no site edit, no rebuild. The calls wait
     until the tools view is looked at, so the archive home never pays for
     them. */
  function repoCatalogUrl() {
    return `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/main/catalog.json`;
  }

  function repoReleaseUrl() {
    return `https://api.github.com/repos/${repo.owner}/${repo.repo}/releases/latest`;
  }

  function syncFromGitHub() {
    if (syncStarted) return;
    syncStarted = true;
    Promise.allSettled([
      fetch(repoCatalogUrl(), { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => { if (data) adoptSnapshot(catalogSnapshot(data)); }),
      fetch(repoReleaseUrl(), {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json" }
      })
        .then((response) => (response.ok ? response.json() : null))
        .then((release) => { if (release) adoptSnapshot(releaseSnapshot(release)); })
    ]);
  }

  /* ---------------------------------------------------------------- tilt */

  const tiltCards = [...document.querySelectorAll("#yx-tools [data-studio-tilt]")];
  const MAX_TILT = 5.5;
  let tiltFrame = 0;
  let tiltTarget = null;

  function writeTilt() {
    tiltFrame = 0;
    if (!tiltTarget) return;
    const { card, x, y } = tiltTarget;
    tiltTarget = null;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(-1, Math.min(1, ((x - rect.left) / rect.width) * 2 - 1));
    const py = Math.max(-1, Math.min(1, ((y - rect.top) / rect.height) * 2 - 1));
    card.style.setProperty("--rx", `${(-py * MAX_TILT).toFixed(2)}deg`);
    card.style.setProperty("--ry", `${(px * MAX_TILT).toFixed(2)}deg`);
    card.style.setProperty("--px", px.toFixed(3));
    card.style.setProperty("--py", py.toFixed(3));
    card.style.setProperty("--mx", `${(((x - rect.left) / rect.width) * 100).toFixed(1)}%`);
    card.style.setProperty("--my", `${(((y - rect.top) / rect.height) * 100).toFixed(1)}%`);
    card.style.setProperty("--glow", "1");
  }

  function resetTilt(card) {
    card.classList.remove("is-tilting");
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
    card.style.setProperty("--px", "0");
    card.style.setProperty("--py", "0");
    card.style.setProperty("--glow", "0");
  }

  tiltCards.forEach((card) => {
    card.addEventListener("pointerenter", (event) => {
      if (!canTilt() || event.pointerType === "touch") return;
      card.classList.add("is-tilting");
    });
    card.addEventListener("pointermove", (event) => {
      if (!canTilt() || event.pointerType === "touch") return;
      tiltTarget = { card, x: event.clientX, y: event.clientY };
      if (!tiltFrame) tiltFrame = requestAnimationFrame(writeTilt);
    });
    card.addEventListener("pointerleave", () => resetTilt(card));
    card.addEventListener("pointercancel", () => resetTilt(card));
  });

  const stopTilt = () => {
    if (tiltFrame) cancelAnimationFrame(tiltFrame);
    tiltFrame = 0;
    tiltTarget = null;
    tiltCards.forEach(resetTilt);
  };
  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", () => {
      if (!reducedMotion.matches) return;
      stopTilt();
    });
    finePointer.addEventListener("change", () => { if (!finePointer.matches) stopTilt(); });
  }
  /* Leaving the view while a card is tilted never fires pointerleave, because
     the section goes `hidden` under the pointer. Settle it on the way out so a
     return never shows a stale angle. The same observer starts the release
     sync the first time the tools view is actually looked at. */
  new MutationObserver(() => {
    if (!section.hidden) {
      syncFromGitHub();
      return;
    }
    stopTilt();
    if (buildsOpen) setBuilds(false, false);
  }).observe(section, { attributes: true, attributeFilter: ["hidden"] });
  if (!section.hidden) syncFromGitHub();

  /* ------------------------------------------------------ plug-in placeholder */

  /* The faceplate is a lazy image on a black frame. Until it has decoded the
     frame holds the original flat logo, turning in place, so the wait is the
     brand rather than an empty square. A cache hit is marked on the spot. */
  const media = section.querySelector("[data-studio-media]");
  const pluginImg = media && media.querySelector(".studio-card__plugin-img");
  if (media && pluginImg) {
    const settleMedia = () => media.classList.add("is-loaded");
    if (pluginImg.complete && pluginImg.naturalWidth) settleMedia();
    else {
      pluginImg.addEventListener("load", settleMedia, { once: true });
      pluginImg.addEventListener("error", settleMedia, { once: true });
    }
  }

  /* ------------------------------------------------------- download rows */

  /* A download row is a button, not a link. The release asset is served with
     `Content-Disposition: attachment`, so a detached, invisible frame streams it
     to the browser's download manager while the storefront stays on screen. */
  function downloadFrame(url, title) {
    const frame = document.createElement("iframe");
    frame.className = "studio-dl-frame";
    frame.title = title || "MANAGER DOWNLOAD";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.src = url;
    document.body.appendChild(frame);
    /* The frame keeps the response alive while the file streams; it is dropped
       well after any download manager has taken the transfer over. */
    window.setTimeout(() => frame.remove(), 120000);
  }

  /* One hand-over for every file on TOOLS: the MANAGER build rows and the
     MELTDOWN calendar both pass through here. A named file (a generated
     calendar blob) saves through a hidden download anchor so the browser keeps
     the studio name; a remote release asset streams through the detached
     frame. Both mark the triggering control with the turning flower. */
  function handOverFile(url, row, filename) {
    if (row && row.isConnected) markDownloading(row);
    if (!filename) {
      downloadFrame(url);
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /* The clicked row wears the brand flower while the transfer is handed over:
     the platform glyph gives way to a small turning mark, and the row settles
     back to rest as soon as the download has been triggered. Under reduced
     motion the mark is shown still (no clock) and settles sooner. */
  const DOWNLOAD_FEEDBACK_MS = 1100;
  const downloadTimers = new WeakMap();

  function settleDownload(row) {
    const timer = downloadTimers.get(row);
    if (timer) window.clearTimeout(timer);
    downloadTimers.delete(row);
    row.classList.remove("is-downloading");
    row.removeAttribute("aria-busy");
  }

  function markDownloading(row) {
    const timer = downloadTimers.get(row);
    if (timer) window.clearTimeout(timer);
    row.classList.add("is-downloading");
    row.setAttribute("aria-busy", "true");
    downloadTimers.set(
      row,
      window.setTimeout(() => settleDownload(row), reducedMotion.matches ? 420 : DOWNLOAD_FEEDBACK_MS)
    );
  }

  /* ------------------------------------------------- app download gate
     Every MANAGER build sits behind the store's own email gate before the
     transfer starts: an address, an explicit opt-in and — when Supabase Auth
     is configured — the same 6-digit code the beat gates use. The verified
     address is recorded in the store's shared Supabase subscriber register
     (`drop_subscribers`, source "app"), then the file is handed over. If
     Supabase is off (a preview or a local run), the flow still ends in the
     download, so the storefront cannot dead-end on a missing service. */
  /* One strict "is this address finished" test: a non-empty local part, a
     domain of real labels (no leading/trailing dot, no double dot, no space)
     and a letters-only TLD of two or more. It is used both to arm the send
     control and to refuse an explicit attempt, so the two can never disagree. */
  const EMAIL_RE = /^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
  const isEmailAddress = (value) => {
    const address = String(value == null ? "" : value).trim();
    return address.length > 0 && address.length <= 254 && EMAIL_RE.test(address);
  };
  let appGate = null;
  let appGateFocus = null;
  let activeGateMeta = null;

  const escapeHTML = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  /* The real brand logo (flower emblem + official wordmark) used in TOOLS and
     the studio gates instead of a typeset `kyrolll` text mark. */
  const BRAND_LOGO_HTML = '<span class="brand-logo" role="img" aria-label="kyrolll">' +
    '<img class="brand-logo__flower" src="assets/kyrolll-logo.png?v=2" alt="" width="512" height="512" decoding="async">' +
    '<img class="brand-logo__wordmark" src="assets/kyrolll-wordmark.png?v=2" alt="" width="429" height="100" decoding="async">' +
    '</span>';
  function brandifyHTML(value) {
    return escapeHTML(value).replace(/\bkyrolll\b/gi, BRAND_LOGO_HTML);
  }

  function setAppError(message) {
    if (!appGate) return;
    const el = appGate.querySelector("#app-gate-error");
    if (!el) return;
    if (!message) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = String(message).toUpperCase();
  }

  function setAppHint(message) {
    if (!appGate) return;
    const el = appGate.querySelector("#app-gate-hint");
    if (el && message) el.textContent = String(message).toUpperCase();
  }

  function appGateEscape(event) {
    if (event.key !== "Escape" || !appGate) return;
    event.preventDefault();
    closeAppGate();
  }

  function closeAppGate(returnFocus) {
    if (!appGate) return;
    const node = appGate;
    appGate = null;
    node.remove();
    document.documentElement.classList.remove("app-gate-open");
    document.removeEventListener("keydown", appGateEscape, true);
    if (returnFocus !== false && appGateFocus && appGateFocus.isConnected) {
      try { appGateFocus.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
    appGateFocus = null;
  }

  function rowText(row, selector) {
    const node = row && row.querySelector ? row.querySelector(selector) : null;
    return node ? String(node.textContent || "").trim() : "";
  }

  /* The MELTDOWN release pass is a real calendar/receipt file. It is handed
     over the moment the locked CTA is pressed — before any email field is
     seen — and the same helper backs the card's re-download action. */
  function icsStamp(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }

  function icsText(value) {
    return String(value == null ? "" : value)
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function dropReleaseAtMs() {
    const drop = window.KYROlll_PLUGIN_DROP || null;
    if (!drop) return null;
    const helpers = window.KYROlll_HELPERS || {};
    if (typeof helpers.releaseAt === "function") return helpers.releaseAt(drop);
    const parsed = Date.parse(drop.releaseAt);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function handOverDropCalendar(trigger) {
    const drop = window.KYROlll_PLUGIN_DROP || null;
    const start = dropReleaseAtMs();
    if (!drop || start == null) return false;
    const info = pluginDropIdentity(drop);
    const end = start + 60 * 60 * 1000;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//kyrolll//STUDIO TOOLS//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:" + info.slug + "-release-pass@kyrolll.store",
      "DTSTAMP:" + icsStamp(Date.now()),
      "DTSTART:" + icsStamp(start),
      "DTEND:" + icsStamp(end),
      "SUMMARY:" + icsText(info.name + " (" + info.id + ") RELEASE PASS"),
      "DESCRIPTION:" + icsText("RELEASE PASS // " + info.id + " // " + info.date + " // " + info.formats + " // " + info.platforms + " // Open the store: https://www.kyrolll.store/?view=tools"),
      "LOCATION:" + icsText("https://www.kyrolll.store/?view=tools"),
      "URL:https://www.kyrolll.store/?view=tools",
      "END:VEVENT",
      "END:VCALENDAR",
      ""
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    handOverFile(href, trigger, "kyrolll-" + info.id + "-release-pass.ics");
    window.setTimeout(() => URL.revokeObjectURL(href), 4000);
    return true;
  }

  /* The MELTDOWN plugin drop carries its own copy, badge and interest row.
     It shows the drop id (MT-201) and release date and records a drop-specific
     opt-in in the unified app_and_drops category. */
  function dropNotifyMeta() {
    const info = pluginDropIdentity();
    const upperName = String(info.name || "kyrolll MELTDOWN").toUpperCase();
    const skin = upperName.replace(/^KYROLLL\s+/, "");
    const dropName = info.name + " (" + info.id + ")";
    return {
      source: "plugin",
      sectionName: "STUDIO TOOLS",
      surface: "drop release pass",
      category: "app_and_drops",
      kind: "plugin_drop",
      kicker: "kyrolll " + skin + " · " + info.id,
      tone: "amber",
      badge: "PLUGIN DROP // " + info.id,
      badgeNote: "RELEASES " + info.date + " · " + info.formats,
      title: "RELEASE PASS SAVED",
      copy: "YOUR " + upperName + " (" + info.id + ") RELEASE PASS IS SAVED. THE DROP LANDS ON " + info.date + " — ADD YOUR EMAIL BELOW IF YOU ALSO WANT A RELEASE ALERT (OPTIONAL).",
      optin: "EMAIL ME ABOUT THE " + info.id + " PLUGIN DROP — RELEASE ALERTS ONLY, NOT GENERAL UPDATES",
      sendLabel: "EMAIL ME TOO",
      success: "YOU ARE ON THE LIST // WE WILL NOTIFY YOU WHEN " + info.id + " RELEASES.",
      passTag: "RELEASE PASS",
      passStatus: "SAVED TO DEVICE — .ICS",
      passFile: "kyrolll-" + info.id + "-release-pass.ics",
      passId: "KYPASS // " + info.id,
      dropName: dropName,
      releaseDate: info.date,
      formats: info.formats,
      platforms: info.platforms,
      itemId: info.slug,
      itemTitle: dropName,
      calendar: true,
      calendarLabel: "DOWNLOAD PASS (.ICS)",
      calendarNote: "THE PASS IS SAVED — OPEN IT IN YOUR CALENDAR OR DOWNLOAD IT AGAIN.",
      interestType: "plugin",
      itemSlug: info.slug,
      itemName: info.name,
      interestSource: "web",
      interestCategory: "app_and_drops",
      interestEventType: "drop_interest",
      metadata: {
        surface: "drop release pass",
        category: "app_and_drops",
        kind: "plugin_drop",
        product: info.name,
        dropId: info.id,
        release: info.date,
        itemSlug: info.slug,
        actions: ["release pass", "notify me"]
      }
    };
  }

  /* The notify card is a dark-glass release pass/receipt, not an email-first
     gate: opening it immediately hands over the .ics pass/receipt, shows the
     ticket, and keeps the email log completely optional. The logged opt-in
     still writes to the shared subscriber register with the surface's interest
     row exactly as before. */
  function openNotifyGate(meta) {
    if (appGate) closeAppGate(false);
    const info = meta || {};
    const trigger = document.activeElement && document.activeElement.closest
      ? document.activeElement.closest("[data-meltdown-notify]")
      : null;
    handOverDropCalendar(trigger || section.querySelector("[data-meltdown-notify]"));
    appGateFocus = document.activeElement;
    appGate = document.createElement("div");
    appGate.className = "app-gate";
    appGate.setAttribute("role", "dialog");
    appGate.setAttribute("aria-modal", "true");
    appGate.setAttribute("aria-labelledby", "notify-gate-title");
    appGate.innerHTML = '<div class="app-gate__sheet gate-panel__card notify-gate' +
      (info.tone === "amber" ? " notify-gate--amber" : "") + '"></div>';
    document.body.appendChild(appGate);
    document.documentElement.classList.add("app-gate-open");
    document.addEventListener("keydown", appGateEscape, true);
    const sheet = appGate.querySelector(".app-gate__sheet");
    sheet.innerHTML =
      '<span class="gate-panel__kicker">' + brandifyHTML(info.kicker || "kyrolll") + '</span>' +
      '<p class="notify-gate__badge" data-notify-badge>' +
        '<strong data-notify-badge-id>' + escapeHTML(info.badge || "") + '</strong>' +
        (info.badgeNote ? '<span data-notify-badge-note>' + escapeHTML(info.badgeNote) + '</span>' : '') +
      '</p>' +
      '<h2 class="gate-panel__title" id="notify-gate-title">' + escapeHTML(info.title || "RELEASE PASS SAVED") + '</h2>' +
      '<p class="gate-panel__copy">' + brandifyHTML(info.copy || "YOUR RELEASE PASS IS SAVED. ADD YOUR EMAIL BELOW IF YOU ALSO WANT A RELEASE ALERT (OPTIONAL).") + '</p>' +
      '<div class="notify-pass" data-notify-pass>' +
        '<div class="notify-pass__head">' +
          '<span class="notify-pass__tag">' + escapeHTML(info.passTag || "RELEASE PASS") + '</span>' +
          '<span class="notify-pass__status" data-notify-pass-status>' + escapeHTML(info.passStatus || "SAVED TO DEVICE — .ICS") + '</span>' +
        '</div>' +
        '<dl class="notify-pass__grid">' +
          '<div><dt>DROP</dt><dd>' + escapeHTML(info.dropName || info.itemTitle || "") + '</dd></div>' +
          '<div><dt>RELEASE</dt><dd>' + escapeHTML(info.releaseDate || "") + '</dd></div>' +
          '<div><dt>FORMATS</dt><dd>' + escapeHTML(info.formats || "") + '</dd></div>' +
          '<div><dt>PLATFORMS</dt><dd>' + escapeHTML(info.platforms || "") + '</dd></div>' +
        '</dl>' +
        '<div class="notify-pass__barcode" aria-hidden="true"></div>' +
        '<div class="notify-pass__foot"><span>' + escapeHTML(info.passFile || "") + '</span><span>' + escapeHTML(info.passId || "") + '</span></div>' +
      '</div>' +
      '<form class="gate-form" data-notify-form novalidate>' +
        '<p class="notify-gate__optional"><strong>OPTIONAL</strong> — EMAIL ME WHEN ' + escapeHTML(info.dropName || "THIS DROP") + ' RELEASES</p>' +
        '<label class="gate-field"><span class="gate-field__label">EMAIL</span>' +
          '<input class="gate-input" id="notify-gate-email" type="email" inputmode="email" autocomplete="off" spellcheck="false" placeholder="YOU@DOMAIN.COM">' +
        '</label>' +
        '<label class="gate-optin"><input type="checkbox" id="notify-gate-optin">' +
          '<span>' + brandifyHTML(info.optin || "EMAIL ME ABOUT NEW RELEASES AND UPDATES") + '</span></label>' +
      '</form>' +
      '<p class="gate-error" id="notify-gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-notify-cancel>CLOSE</button>' +
        '<button type="button" class="kyrolll-btn" data-notify-send disabled>' + escapeHTML(info.sendLabel || "EMAIL ME TOO") + '</button>' +
      '</div>' +
      (info.calendar
        ? '<div class="notify-gate__calendar-row">' +
            '<span class="notify-gate__calendar-note">' + escapeHTML(info.calendarNote || "THE PASS IS SAVED — ADD IT TO YOUR CALENDAR OR DOWNLOAD IT AGAIN.") + '</span>' +
            '<button type="button" class="notify-gate__calendar-btn" data-meltdown-calendar>' + escapeHTML(info.calendarLabel || "DOWNLOAD PASS (.ICS)") + '</button>' +
          '</div>'
        : '');
    const input = sheet.querySelector("#notify-gate-email");
    const optin = sheet.querySelector("#notify-gate-optin");
    const send = sheet.querySelector("[data-notify-send]");
    const cancel = sheet.querySelector("[data-notify-cancel]");
    const err = sheet.querySelector("#notify-gate-error");
    const refresh = () => {
      const ok = isEmailAddress(String(input && input.value || "").trim()) && !!(optin && optin.checked);
      if (send) send.disabled = !ok;
      if (ok && err) { err.hidden = true; err.textContent = ""; }
    };
    if (input) input.addEventListener("input", refresh);
    if (optin) optin.addEventListener("change", refresh);
    if (cancel) cancel.addEventListener("click", () => closeAppGate());
    if (send) send.addEventListener("click", async () => {
      const email = String(input && input.value || "").trim();
      if (!isEmailAddress(email) || !optin || !optin.checked) return;
      send.disabled = true;
      const subs = window.KYROlll_SUBSCRIBERS;
      if (subs && typeof subs.save === "function") {
        try {
          await subs.save({
            email: email,
            source: info.source || "update",
            optedIn: true,
            verified: false,
            section: info.sectionName || "STUDIO TOOLS",
            itemId: info.itemId || info.category,
            itemTitle: info.itemTitle || info.kicker || "kyrolll",
            metadata: info.metadata || {},
            interest: {
              type: info.interestType,
              slug: info.itemSlug,
              name: info.itemName,
              source: info.interestSource,
              category: info.interestCategory,
              eventType: info.interestEventType,
              metadata: {
                surface: info.surface,
                category: info.category,
                itemSlug: info.itemSlug,
                dropId: info.metadata && info.metadata.dropId
              }
            }
          });
        } catch (error) { /* best effort */ }
      }
      const copyEl = sheet.querySelector(".gate-panel__copy");
      if (copyEl) copyEl.innerHTML = brandifyHTML(info.success || "YOU ARE ON THE LIST // WE WILL NOTIFY YOU ON RELEASE OR UPDATE.");
      const form = sheet.querySelector("[data-notify-form]");
      if (form) form.remove();
      const actions = sheet.querySelector(".gate-panel__actions");
      if (actions) {
        actions.innerHTML = '<button type="button" class="kyrolll-btn" data-notify-close>CLOSE</button>';
        const closeBtn = actions.querySelector("[data-notify-close]");
        if (closeBtn) closeBtn.addEventListener("click", () => closeAppGate());
      }
    });
    window.setTimeout(() => { try { if (input) input.focus({ preventScroll: true }); } catch (error) {} }, 40);
  }

  /* One gate serves every build surface: the MANAGER desktop app and the
     MELTDOWN plugin drop. The job carries the product name and the subscriber
     context, so the two can never disagree and a plugin drop is recorded as
     `source: "plugin"`. */
  function managerGateMeta(key) {
    const versionNode = section && section.querySelector("[data-studio-version]");
    const release = versionNode ? String(versionNode.textContent || "").trim() : "";
    return {
      product: "kyrolll MANAGER",
      kicker: "kyrolll MANAGER",
      source: /plugin/i.test(String(key || "")) ? "plugin" : "app",
      sectionName: "STUDIO TOOLS",
      surface: "app gate",
      release: release,
      frameTitle: "MANAGER DOWNLOAD",
      emailHeading: "UNLOCK YOUR APP DOWNLOAD",
      emailCopy: "ENTER YOUR EMAIL TO GET THE BUILD. WE SEND A CODE WHEN VERIFICATION IS ON.",
      itemTitle: ""
    };
  }

  /* The STUDIO TOOLS context for a subscriber row: the product, the build
     that was released and a small record of the flow. The address is the only
     personal value in the row; no signature or session token is stored. */
  function appSubscriberContext(row, key) {
    const meta = activeGateMeta || {};
    const os = rowText(row, ".studio-dl__os");
    const arch = rowText(row, ".studio-dl__arch");
    const file = row && row.getAttribute
      ? (row.getAttribute("data-studio-file") || row.getAttribute("data-meltdown-file") || "")
      : "";
    const versionNode = section && section.querySelector("[data-studio-version]");
    const release = meta.release || (versionNode ? String(versionNode.textContent || "").trim() : "");
    const product = meta.product || "kyrolll MANAGER";
    const itemTitle = meta.itemTitle || [product, os, arch].filter(Boolean).join(" — ");
    const fallbackSource = /plugin/i.test(String(key || "")) ? "plugin" : "app";
    const source = meta.source || fallbackSource;
    const dropInfo = pluginDropIdentity();
    const isPlugin = source === "plugin" || /meltdown/i.test(String(key || ""));
    const interest = isPlugin
      ? {
          type: "plugin",
          slug: dropInfo.slug,
          name: dropInfo.name,
          source: "app",
          category: "app_and_drops",
          eventType: "download",
          metadata: { surface: "plugin download gate", category: "app_and_drops", dropId: dropInfo.id, build: key, release: release }
        }
      : {
          type: "app_download",
          slug: "kyrolll-manager",
          name: "kyrolll MANAGER",
          source: "manager",
          category: "app_and_drops",
          eventType: "download",
          metadata: { surface: "app download gate", category: "app_and_drops", build: key, release: release }
        };
    return {
      source: source,
      section: meta.sectionName || "STUDIO TOOLS",
      itemId: key,
      itemTitle: itemTitle,
      interest: interest,
      metadata: {
        surface: meta.surface || "app gate",
        category: "app_and_drops",
        product: product,
        release: release,
        build: { key: key, file: file, platform: os, architecture: arch },
        actions: ["email gate", "code verified", "download started"]
      }
    };
  }

  /* The verified address goes to the shared Supabase subscriber register, and
     the transfer never waits on it: a failed or slow record is swallowed so the
     visitor still gets the file. */
  async function recordAppSubscriber(email, key, row) {
    const subs = window.KYROlll_SUBSCRIBERS;
    if (!subs || typeof subs.save !== "function") return;
    let context = { source: "app", section: "STUDIO TOOLS", itemId: key, itemTitle: "", metadata: {}, interest: null };
    try { context = appSubscriberContext(row, key); } catch (error) { /* keep the plain context */ }
    try {
      await subs.save({
        email: email,
        source: context.source,
        optedIn: true,
        verified: true,
        section: context.section,
        itemId: context.itemId,
        itemTitle: context.itemTitle,
        metadata: context.metadata,
        interest: context.interest
      });
    } catch (error) { /* the record is not a gate on the file */ }
  }

  function startAppDownload(email, key, row, url) {
    Promise.resolve(recordAppSubscriber(email, key, row)).finally(() => {
      closeAppGate(false);
      handOverFile(url, row);
    });
  }

  function appSheet() {
    return appGate && appGate.querySelector(".app-gate__sheet");
  }

  function showAppCodeStep(email, key, row, url) {
    const sheet = appSheet();
    if (!sheet) return;
    sheet.classList.add("gate-panel__card--code");
    const codeKicker = (activeGateMeta && activeGateMeta.kicker) || "kyrolll MANAGER";
    sheet.innerHTML =
      '<span class="gate-panel__kicker">' + brandifyHTML(codeKicker) + '</span>' +
      '<h2 class="gate-panel__title" id="app-gate-title">VERIFY YOUR EMAIL</h2>' +
      '<p class="gate-panel__copy">WE SENT A 6-DIGIT CODE TO ' + escapeHTML(email) + '.</p>' +
      '<div class="otp-row"><div class="otp-boxes" role="group" aria-label="6-digit verification code">' +
        [0, 1, 2, 3, 4, 5].map((index) =>
          '<input class="otp-box" type="text" inputmode="numeric" maxlength="1" ' +
          'autocomplete="one-time-code" aria-label="Verification digit ' + (index + 1) + '">'
        ).join("") +
      '</div>' +
      '<button type="button" class="kyrolll-btn kyrolll-btn--ghost otp-paste" data-app-paste>PASTE</button>' +
      '</div>' +
      '<p class="gate-error" id="app-gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-app-cancel>CANCEL</button>' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-app-resend>RESEND</button>' +
        '<button type="button" class="kyrolll-btn" data-app-verify disabled>VERIFY</button>' +
      '</div>' +
      '<p class="gate-panel__hint" id="app-gate-hint">ENTER THE 6-DIGIT CODE TO CONTINUE</p>';

    const boxes = [...sheet.querySelectorAll(".otp-box")];
    const verifyBtn = sheet.querySelector("[data-app-verify]");
    const resendBtn = sheet.querySelector("[data-app-resend]");
    const cancelBtn = sheet.querySelector("[data-app-cancel]");
    const pasteBtn = sheet.querySelector("[data-app-paste]");

    const readCode = () => boxes.map((box) => String(box.value || "").replace(/\D/g, "").slice(0, 1)).join("");
    function writeCode(value) {
      const digits = String(value || "").replace(/\D/g, "").slice(0, 6);
      boxes.forEach((box, index) => {
        box.value = digits.charAt(index) || "";
        box.classList.toggle("filled", !!digits.charAt(index));
      });
      if (verifyBtn) verifyBtn.disabled = digits.length !== 6;
      setAppError("");
    }
    function focusBox(index) {
      const target = boxes[Math.max(0, Math.min(boxes.length - 1, index))];
      if (target) { try { target.focus({ preventScroll: true }); target.select(); } catch (error) { /* ignore */ } }
    }

    async function verifyCode() {
      const code = readCode();
      if (!/^\d{6}$/.test(code)) return;
      setAppError("");
      if (verifyBtn) verifyBtn.disabled = true;
      const AUTH = window.KYROlll_AUTH;
      let res;
      try { res = await AUTH.verifyOtp(email, code); }
      catch (error) { res = { ok: false, error: (error && error.message) || "NETWORK ERROR" }; }
      if (!res || !res.ok) {
        setAppError((res && res.error) ? res.error : "INVALID OR EXPIRED CODE");
        if (verifyBtn) verifyBtn.disabled = false;
        focusBox(0);
        return;
      }
      setAppHint("EMAIL VERIFIED — STARTING YOUR DOWNLOAD…");
      startAppDownload(email, key, row, url);
    }

    boxes.forEach((box, index) => {
      box.addEventListener("input", () => {
        const digit = String(box.value || "").replace(/\D/g, "").slice(-1);
        box.value = digit;
        box.classList.toggle("filled", !!digit);
        const code = readCode();
        if (verifyBtn) verifyBtn.disabled = code.length !== 6;
        setAppError("");
        if (digit && index < boxes.length - 1) focusBox(index + 1);
        if (code.length === 6) window.setTimeout(() => { if (verifyBtn && !verifyBtn.disabled) verifyCode(); }, 60);
      });
      box.addEventListener("keydown", (event) => {
        if (event.key === "Backspace" && !box.value && index > 0) {
          event.preventDefault();
          focusBox(index - 1);
          boxes[index - 1].value = "";
          writeCode(readCode());
          return;
        }
        if (event.key === "ArrowLeft" && index > 0) { event.preventDefault(); focusBox(index - 1); return; }
        if (event.key === "ArrowRight" && index < boxes.length - 1) { event.preventDefault(); focusBox(index + 1); return; }
        if (event.key === "Enter") {
          event.preventDefault();
          if (verifyBtn && !verifyBtn.disabled) verifyCode();
          return;
        }
        if (!/^[0-9]$/.test(event.key) && event.key.length === 1) event.preventDefault();
      });
      box.addEventListener("paste", (event) => {
        const text = (event.clipboardData && event.clipboardData.getData) ? event.clipboardData.getData("text") : "";
        const digits = String(text || "").replace(/\D/g, "").slice(0, 6);
        if (!digits) return;
        event.preventDefault();
        writeCode(digits);
        focusBox(Math.min(digits.length, boxes.length - 1));
        if (digits.length === 6) window.setTimeout(() => { if (verifyBtn && !verifyBtn.disabled) verifyCode(); }, 60);
      });
    });

    if (verifyBtn) verifyBtn.addEventListener("click", verifyCode);

    /* The clipboard button fills the six tiles from whatever the code arrived
       in. A missing API, a refused permission and an empty clipboard each say
       so plainly instead of failing silently. */
    if (pasteBtn) {
      pasteBtn.addEventListener("click", async () => {
        setAppError("");
        const clip = navigator.clipboard;
        if (!clip || typeof clip.readText !== "function") {
          setAppError("PASTE NOT AVAILABLE — TYPE THE CODE");
          focusBox(0);
          return;
        }
        let text = "";
        try { text = await clip.readText(); }
        catch (error) { text = ""; }
        const digits = String(text || "").replace(/\D/g, "").slice(0, 6);
        if (!digits) {
          setAppError("CLIPBOARD EMPTY — TYPE THE CODE");
          focusBox(0);
          return;
        }
        writeCode(digits);
        focusBox(Math.min(digits.length, boxes.length - 1));
        if (digits.length === 6) {
          window.setTimeout(() => { if (verifyBtn && !verifyBtn.disabled) verifyCode(); }, 60);
        }
      });
    }

    if (resendBtn) {
      resendBtn.addEventListener("click", async () => {
        setAppError("");
        resendBtn.disabled = true;
        const AUTH = window.KYROlll_AUTH;
        let res;
        try { res = await AUTH.requestOtp(email); }
        catch (error) { res = { ok: false, error: (error && error.message) || "NETWORK ERROR" }; }
        if (!res || !res.ok) setAppError((res && res.error) ? res.error : "COULD NOT RESEND CODE");
        else setAppHint("NEW CODE SENT");
        window.setTimeout(() => { resendBtn.disabled = false; }, 20000);
      });
    }
    if (cancelBtn) cancelBtn.addEventListener("click", () => closeAppGate());
    focusBox(0);
  }

  function showAppEmailStep(key, row, url) {
    const sheet = appSheet();
    if (!sheet) return;
    sheet.classList.remove("gate-panel__card--code");
    const AUTH = window.KYROlll_AUTH;
    const configured = !!(AUTH && typeof AUTH.isConfigured === "function" && AUTH.isConfigured());
    const submitLabel = configured ? "SEND CODE" : "CONTINUE";
    const meta = activeGateMeta || managerGateMeta(key);
    const baseHint = "ENTER YOUR EMAIL AND TICK THE BOX TO CONTINUE";
    const readyHint = configured
      ? "PRESS SEND CODE TO GET A 6-DIGIT CODE"
      : "PRESS CONTINUE TO GET THE BUILD";
    sheet.innerHTML =
      '<span class="gate-panel__kicker">' + brandifyHTML(meta.kicker || "kyrolll MANAGER") + '</span>' +
      '<h2 class="gate-panel__title" id="app-gate-title">' + escapeHTML(meta.emailHeading || "UNLOCK YOUR APP DOWNLOAD") + '</h2>' +
      '<p class="gate-panel__copy">' + escapeHTML(meta.emailCopy || "ENTER YOUR EMAIL TO GET THE BUILD. WE SEND A CODE WHEN VERIFICATION IS ON.") + '</p>' +
      '<form class="gate-form" data-app-form novalidate>' +
        '<label class="gate-field"><span class="gate-field__label">EMAIL</span>' +
          '<input class="gate-input" id="app-gate-email" name="email" type="email" inputmode="email" ' +
            'autocomplete="off" spellcheck="false" placeholder="YOU@EMAIL.COM" required>' +
        '</label>' +
        '<label class="gate-optin"><input type="checkbox" id="app-gate-optin" name="opt_in">' +
          '<span>EMAIL ME WHEN NEW PLUG-INS AND APP BUILDS RELEASE</span></label>' +
      '</form>' +
      '<p class="gate-error" id="app-gate-error" role="alert" hidden></p>' +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-app-cancel>CANCEL</button>' +
        '<button type="button" class="kyrolll-btn" data-app-send disabled>' + submitLabel + '</button>' +
      '</div>' +
      '<p class="gate-panel__hint" id="app-gate-hint">' + baseHint + '</p>';

    const form = sheet.querySelector("[data-app-form]");
    const input = sheet.querySelector("#app-gate-email");
    const optin = sheet.querySelector("#app-gate-optin");
    const sendBtn = sheet.querySelector("[data-app-send]");
    const cancelBtn = sheet.querySelector("[data-app-cancel]");
    const hintEl = sheet.querySelector("#app-gate-hint");

    const readEmail = () => String(input && input.value || "").trim();
    const optedIn = () => !!(optin && optin.checked);

    /* The send control is only white and live once the address is well formed
       AND the consent box is ticked; until then it stays a dark, dead button. */
    const refresh = () => {
      const emailOk = isEmailAddress(readEmail());
      const opted = optedIn();
      if (sendBtn) sendBtn.disabled = !(emailOk && opted);
      /* A well-formed address retires any stale refusal at once, so a message
         from an earlier attempt can never sit under a valid field. */
      if (emailOk) setAppError("");
      if (hintEl) {
        /* While the visitor is still typing, the hint stays neutral. The
           missing-address refusal belongs to an explicit submit attempt
           (`showBlocked`), never to a half-typed address. */
        if (!opted && emailOk) hintEl.textContent = "TICK THE BOX TO ENABLE " + submitLabel;
        else if (emailOk && opted) hintEl.textContent = readyHint;
        else hintEl.textContent = baseHint;
      }
    };

    function showBlocked() {
      if (!optedIn()) {
        setAppError("TICK THE BOX FIRST TO ENABLE " + submitLabel);
      } else {
        setAppError("ENTER A VALID EMAIL ADDRESS");
        try { if (input) input.focus(); } catch (error) { /* ignore */ }
      }
    }

    /* One submission path for the button, Enter and any implicit form submit.
       A live control advances the flow; only a blocked one reports why, so a
       valid address can never be answered with a refusal. */
    function attemptSubmit() {
      if (sendBtn && !sendBtn.disabled) { sendBtn.click(); return; }
      showBlocked();
    }

    if (form) form.addEventListener("submit", (event) => { event.preventDefault(); attemptSubmit(); });
    if (input) {
      input.addEventListener("input", () => { setAppError(""); refresh(); });
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        attemptSubmit();
      });
    }
    if (optin) optin.addEventListener("change", () => { setAppError(""); refresh(); });
    if (cancelBtn) cancelBtn.addEventListener("click", () => closeAppGate());

    /* The dead button takes no clicks, so a press on the action row answers
       with the reason instead of doing nothing. */
    const actions = sheet.querySelector(".gate-panel__actions");
    if (actions) {
      actions.addEventListener("click", (event) => {
        if (!sendBtn || !sendBtn.disabled) return;
        if (event.target.closest("[data-app-cancel]")) return;
        /* A programmatic press on the send control (Enter goes through
           `attemptSubmit` -> `click()`) disables the button while the event is
           still bubbling, so this row would read it as a dead button and
           refuse a valid address. Only a press that did not come from the
           control itself is a blocked attempt. */
        if (event.target.closest("[data-app-send]")) return;
        showBlocked();
      });
    }

    if (sendBtn) {
      sendBtn.addEventListener("click", async () => {
        const email = String(input && input.value || "").trim();
        if (!isEmailAddress(email)) {
          setAppError("ENTER A VALID EMAIL ADDRESS");
          try { if (input) input.focus(); } catch (error) { /* ignore */ }
          return;
        }
        if (!optin || !optin.checked) {
          showBlocked();
          return;
        }
        setAppError("");
        sendBtn.disabled = true;

        if (!configured) {
          setAppHint("CONFIRMED — STARTING YOUR DOWNLOAD…");
          startAppDownload(email, key, row, url);
          return;
        }

        try {
          if (typeof AUTH.isVerified === "function" && AUTH.isVerified(email)) {
            setAppHint("EMAIL VERIFIED — STARTING YOUR DOWNLOAD…");
            startAppDownload(email, key, row, url);
            return;
          }
        } catch (error) { /* fall through to the code */ }

        setAppHint("SENDING VERIFICATION CODE…");
        let res;
        try { res = await AUTH.requestOtp(email); }
        catch (error) { res = { ok: false, error: (error && error.message) || "NETWORK ERROR" }; }
        if (!res || !res.ok) {
          setAppError((res && res.error) ? res.error : "COULD NOT SEND CODE — TRY AGAIN");
          setAppHint(readyHint);
          sendBtn.disabled = false;
          return;
        }
        showAppCodeStep(email, key, row, url);
      });
    }
    refresh();
  }

  function openAppGate(key, row, url, meta) {
    if (appGate) closeAppGate(false);
    activeGateMeta = meta || managerGateMeta(key);
    appGateFocus = row || document.activeElement;
    appGate = document.createElement("div");
    appGate.className = "app-gate";
    appGate.setAttribute("role", "dialog");
    appGate.setAttribute("aria-modal", "true");
    appGate.setAttribute("aria-labelledby", "app-gate-title");
    appGate.innerHTML = '<div class="app-gate__sheet gate-panel__card"></div>';
    document.body.appendChild(appGate);
    document.documentElement.classList.add("app-gate-open");
    document.addEventListener("keydown", appGateEscape, true);
    showAppEmailStep(key, row, url);
    window.setTimeout(() => {
      const input = appGate && appGate.querySelector("#app-gate-email");
      if (input) { try { input.focus({ preventScroll: true }); } catch (error) { /* ignore */ } }
    }, 40);
  }

  /* The all-builds plaque is the only download surface, so one wiring pass
     covers every build row — and every row opens the same gate. */
  qa("[data-studio-build]").forEach((row) => {
    row.addEventListener("click", () => {
      if (row.classList.contains("is-downloading")) return;
      const key = row.getAttribute("data-studio-build");
      const url = downloadUrls[key];
      if (!url) return;
      openAppGate(key, row, url);
    });
  });

  /* ------------------------------------------------------ all builds plaque */

  /* The plug-in has no standalone installer: the CTA hangs the MANAGER plaque
     from the header, and it gathers every build and the current release
     number. The plaque is fixed to the viewport, so it never joins the catalog
     grid; it drops on a cord when opened, retracts before it is hidden, and
     closes from its own button, from the CTA again, or with Escape. */
  const buildsCard = document.getElementById("studio-builds");
  const buildsHang = buildsCard && buildsCard.querySelector(".studio-builds__hang");
  const buildsToggle = section.querySelector("[data-studio-builds-toggle]");
  const buildsClose = section.querySelector("[data-studio-builds-close]");
  const BUILD_HIDE_BUFFER_MS = 140;
  const BUILD_FALLBACK_RETRACT_MS = 560;
  let buildsOpen = false;
  let buildsHideTimer = 0;
  let buildsHideListener = null;

  /* Drop the pending hide work in one place: a reopen (or a route change) must
     never leave a stale timer/listener that hides a plaque which is already
     coming back down. */
  function cancelBuildsHide() {
    if (buildsHideTimer) {
      window.clearTimeout(buildsHideTimer);
      buildsHideTimer = 0;
    }
    if (buildsHideListener && buildsCard) {
      buildsCard.removeEventListener("animationend", buildsHideListener);
      buildsHideListener = null;
    }
  }

  function hideBuildsPlaque() {
    if (!buildsCard) return;
    cancelBuildsHide();
    buildsCard.hidden = true;
    buildsCard.classList.remove("is-closing");
  }

  /* The cord, hook and plaque are one animated rig, so a single `animationend`
     on the wrapper is the exact moment the combined retraction is complete.
     The duration is read back from CSS rather than duplicated here, and a
     fallback timer covers a skipped event (a paused page, an interrupted
     animation) without ever hiding the plaque early. */
  function retractDurationMs() {
    if (!buildsCard) return BUILD_FALLBACK_RETRACT_MS;
    const styles = window.getComputedStyle(buildsCard);
    const raw = (styles.animationDuration || "").split(",")[0].trim();
    const value = parseFloat(raw);
    if (!Number.isFinite(value) || value <= 0) return BUILD_FALLBACK_RETRACT_MS;
    return /ms$/.test(raw) ? value : value * 1000;
  }

  function armBuildsHide() {
    if (!buildsCard) return;
    const onEnd = (event) => {
      if (event.target !== buildsCard || event.animationName !== "studioRigRetract") return;
      hideBuildsPlaque();
    };
    buildsHideListener = onEnd;
    buildsCard.addEventListener("animationend", onEnd);
    buildsHideTimer = window.setTimeout(hideBuildsPlaque, retractDurationMs() + BUILD_HIDE_BUFFER_MS);
  }

  function setBuilds(open, returnFocus) {
    if (!buildsCard) return;
    const next = Boolean(open);
    const wasOpen = buildsOpen;
    buildsOpen = next;
    if (buildsToggle) buildsToggle.setAttribute("aria-expanded", next ? "true" : "false");
    cancelBuildsHide();
    if (!reducedMotion.matches) resetTilt(buildsHang || buildsCard);
    if (!next) {
      if (wasOpen || !buildsCard.hidden) {
        buildsCard.classList.remove("is-open");
        if (reducedMotion.matches) {
          buildsCard.hidden = true;
          buildsCard.classList.remove("is-closing");
        } else {
          buildsCard.classList.add("is-closing");
          armBuildsHide();
        }
      }
      if (returnFocus && buildsToggle) buildsToggle.focus({ preventScroll: true });
      return;
    }
    buildsCard.hidden = false;
    buildsCard.classList.remove("is-closing", "is-open");
    /* Read layout between the two classes so the drop restarts even when the
       plaque is reopened while it is still retracting. */
    void buildsCard.offsetWidth;
    buildsCard.classList.add("is-open");
    if (buildsClose) buildsClose.focus({ preventScroll: true });
  }

  if (buildsToggle) {
    buildsToggle.addEventListener("click", () => setBuilds(!buildsOpen, true));
  }
  if (buildsClose) {
    buildsClose.addEventListener("click", () => setBuilds(false, true));
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !buildsOpen) return;
    setBuilds(false, true);
  });

  /* ------------------------------------------------------------- lock */

  /* The studio catalog publishes at 23:00 on 4 December 2026. Until that
     instant the catalog is visible but locked: a live countdown shows when it
     opens, the download rows are disabled, and the moment the clock lands the
     lock drops on its own — no refresh, no reload. The clock honours the same
     `?now=` / `window.KYROlll_NOW` override as the beat catalog, so a preview
     or a test can stand at any moment. */
  const UNLOCK_AT = Date.parse('2026-12-04T23:00:00+02:00');
  const CLOCK_OFFSET = (function () {
    let override = null;
    if (typeof window !== 'undefined' && window.KYROlll_NOW != null) {
      const v = window.KYROlll_NOW;
      const t = typeof v === 'number' ? v : (/^-?\d+$/.test(String(v).trim()) ? Number(v) : Date.parse(v));
      if (Number.isFinite(t)) override = t;
    }
    if (override == null && typeof location !== 'undefined' && location.search) {
      try {
        const q = new URLSearchParams(location.search).get('now');
        if (q != null) {
          const t = /^-?\d+$/.test(q.trim()) ? Number(q) : Date.parse(q);
          if (Number.isFinite(t)) override = t;
        }
      } catch (error) { override = null; }
    }
    return override == null ? 0 : override - Date.now();
  })();
  function studioNow() { return Date.now() + CLOCK_OFFSET; }
  function isUnlocked() { return studioNow() >= UNLOCK_AT; }
  function msUntilUnlock() { return Math.max(0, UNLOCK_AT - studioNow()); }
  function formatStudioCountdown(ms) {
    const total = Math.max(0, Math.floor(Number(ms) / 1000));
    const pad = (n) => ('0' + n).slice(-2);
    return pad(Math.floor(total / 3600)) + ':' + pad(Math.floor((total % 3600) / 60)) + ':' + pad(total % 60);
  }

  const lockEl = section.querySelector('[data-studio-lock]');
  const countdownEl = section.querySelector('[data-studio-countdown]');

  function applyStudioLock() {
    const unlocked = isUnlocked();
    if (lockEl) lockEl.hidden = unlocked;
    section.classList.toggle('is-studio-locked', !unlocked);
    qa('[data-studio-build]').forEach((row) => {
      if (unlocked) {
        row.removeAttribute('disabled');
        row.removeAttribute('aria-disabled');
      } else {
        row.setAttribute('disabled', '');
        row.setAttribute('aria-disabled', 'true');
      }
    });
    if (!unlocked && countdownEl) {
      countdownEl.textContent = formatStudioCountdown(msUntilUnlock());
    }
  }

  function tickStudioLock() {
    applyStudioLock();
    if (isUnlocked()) return;
    window.setTimeout(tickStudioLock, 1000);
  }

  applyStudioLock();
  if (!isUnlocked()) {
    window.setTimeout(tickStudioLock, 1000);
    const wait = msUntilUnlock();
    if (wait > 0 && wait < 2147483647) {
      window.setTimeout(applyStudioLock, wait);
    }
  }

  /* ------------------------------------------------------- copy the command */

  const copyButton = section.querySelector("[data-studio-copy]");
  const command = section.querySelector("[data-studio-command]");
  const copyLabel = section.querySelector("[data-studio-copy-label]");
  const copyStatus = section.querySelector("[data-studio-copy-status]");
  let copyTimer = 0;

  function selectCommand() {
    if (!command) return;
    const range = document.createRange();
    range.selectNodeContents(command);
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function writeClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.top = "-1000px";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      field.setSelectionRange(0, field.value.length);
      let copied = false;
      try { copied = document.execCommand("copy"); } catch (error) { copied = false; }
      field.remove();
      if (copied) resolve();
      else reject(new Error("copy unavailable"));
    });
  }

  function resetCopyFeedback() {
    window.clearTimeout(copyTimer);
    copyTimer = 0;
    if (copyButton) copyButton.dataset.copied = "false";
    if (copyLabel) copyLabel.textContent = "COPY COMMAND";
    if (copyStatus) {
      copyStatus.textContent = "ONE CLICK — READY TO PASTE IN TERMINAL";
      copyStatus.classList.remove("is-live");
    }
  }

  if (copyButton && command) {
    copyButton.addEventListener("click", () => {
      const text = command.textContent.trim();
      writeClipboard(text).then(() => {
        window.clearTimeout(copyTimer);
        copyButton.dataset.copied = "true";
        if (copyLabel) copyLabel.textContent = "COPIED";
        if (copyStatus) {
          copyStatus.textContent = "COPIED TO CLIPBOARD — PASTE IT IN TERMINAL AND PRESS RETURN.";
          copyStatus.classList.add("is-live");
        }
        copyTimer = window.setTimeout(resetCopyFeedback, 2600);
      }).catch(() => {
        selectCommand();
        if (copyButton) copyButton.dataset.copied = "false";
        if (copyLabel) copyLabel.textContent = "COPY COMMAND";
        if (copyStatus) {
          copyStatus.textContent = "CLIPBOARD BLOCKED — THE COMMAND IS SELECTED; COPY IT MANUALLY.";
          copyStatus.classList.add("is-live");
        }
      });
    });
  }

  /* ------------------------------------------------ MELTDOWN plugin drop
     The plugin drop is a separate release, not a beat. Until its countdown
     reaches 2026-12-25T00:00:00 the card is locked: no artwork src, no
     download rows, no CTA. The exact instant the clock lands the real artwork
     is loaded, the rows are built and the same email + code gate used by
     kyrolll MANAGER opens each build. */
  const drop = window.KYROlll_PLUGIN_DROP || null;
  if (drop && section) {
    const dropCard = section.querySelector("[data-meltdown-card]");
    const dropMedia = section.querySelector("[data-meltdown-media]");
    const dropArt = section.querySelector("[data-meltdown-art]");
    const dropLock = section.querySelector("[data-meltdown-lock]");
    const dropStatus = section.querySelector("[data-meltdown-status]");
    const dropToggle = section.querySelector("[data-meltdown-builds-toggle]");
    const dropCtaLabel = section.querySelector("[data-meltdown-cta-label]");
    const dropRows = section.querySelector("[data-meltdown-rows]");
    const dropBuildsCard = document.getElementById("meltdown-builds");
    const dropBuildsHang = dropBuildsCard && dropBuildsCard.querySelector(".studio-builds__hang");
    const dropBuildsClose = section.querySelector("[data-meltdown-builds-close]");
    const dropHelpers = window.KYROlll_HELPERS || {};
    let dropUnlocked = false;
    let dropTimer = 0;
    let dropTimeout = 0;
    let dropBuildsOpen = false;
    let dropHideTimer = 0;
    let dropHideListener = null;

    const dropEsc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

    function formatDropCountdown(ms) {
      const total = Math.max(0, Math.floor(Number(ms) / 1000));
      const pad = (n) => ("0" + n).slice(-2);
      const days = Math.floor(total / 86400);
      return pad(days) + ":" + pad(Math.floor((total % 86400) / 3600)) + ":"
        + pad(Math.floor((total % 3600) / 60)) + ":" + pad(total % 60);
    }

    function dropReleaseAt() {
      if (dropHelpers.releaseAt) return dropHelpers.releaseAt(drop);
      const t = Date.parse(drop.releaseAt);
      return Number.isFinite(t) ? t : null;
    }

    function dropReleased() {
      if (dropHelpers.isReleased) return dropHelpers.isReleased(drop);
      const at = dropReleaseAt();
      return at == null || Date.now() >= at;
    }

    function dropRemaining() {
      if (dropHelpers.msUntilRelease) return dropHelpers.msUntilRelease(drop);
      const at = dropReleaseAt();
      return at == null ? 0 : Math.max(0, at - Date.now());
    }

    function dropDownloadHref(item) {
      const base = String(item.url || "");
      const join = base.includes("?") ? "&" : "?";
      return base + join + "dl=1&name=" + encodeURIComponent(item.file || "");
    }

    function meltdownGateMeta(item) {
      return {
        product: drop.name,
        kicker: drop.name,
        source: "plugin",
        sectionName: "STUDIO TOOLS",
        surface: "app gate",
        release: drop.version,
        frameTitle: "MELTDOWN DOWNLOAD",
        emailHeading: "UNLOCK YOUR PLUGIN DOWNLOAD",
        emailCopy: "ENTER YOUR EMAIL TO GET THE PLUG-IN BUILD. WE SEND A CODE WHEN VERIFICATION IS ON.",
        itemTitle: [drop.name, item.osLabel, item.format].filter(Boolean).join(" — ")
      };
    }

    function meltdownRowHTML(item) {
      return '<button class="studio-dl" type="button" data-meltdown-download="' + dropEsc(item.key) + '" data-meltdown-file="' + dropEsc(item.file) + '">' +
        '<span class="studio-dl__icon" aria-hidden="true">' +
          '<svg viewBox="0 0 16 19" focusable="false"><path d="M13.1 10.1c0-2.2 1.8-3.3 1.9-3.4-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8-.7 0-1.8-.8-3-.8-1.5 0-2.9 1-3.7 2.6-1.6 2.7-.4 6.8 1.1 9 .8 1.1 1.7 2.3 2.9 2.3 1.1 0 1.6-.7 3-.7s1.8.7 3 .7c1.2 0 2-1.1 2.8-2.2.9-1.3 1.3-2.6 1.3-2.7-.1 0-2.7-1-2.7-3.9zM10.9 3.6c.6-.8 1.1-1.9 1-3-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2-.5 2.7-1.3z"/></svg>' +
          '<span class="studio-dl__load" aria-hidden="true"><img src="assets/kyrolll-logo-original.png" alt="" width="18" height="18" loading="lazy" decoding="async"></span>' +
        '</span>' +
        '<span class="studio-dl__copy">' +
          '<span class="studio-dl__os">' + dropEsc(item.osLabel || "MACOS") + '</span>' +
          '<span class="studio-dl__arch">' + dropEsc(item.archLabel || item.format || "") + '</span>' +
        '</span>' +
        '<span class="studio-dl__file">' + dropEsc(item.format || "ZIP") + ' <span class="studio-dl__size">' + dropEsc(item.fileLabel || "") + '</span></span>' +
      '</button>';
    }

    function renderDropRows() {
      if (!dropRows || dropRows.dataset.rendered === "true") return;
      const items = Array.isArray(drop.downloads) ? drop.downloads : [];
      dropRows.innerHTML = items.map(meltdownRowHTML).join("");
      dropRows.dataset.rendered = "true";
      dropRows.querySelectorAll("[data-meltdown-download]").forEach((row) => {
        row.addEventListener("click", () => {
          if (!dropUnlocked || row.classList.contains("is-downloading")) return;
          const item = items.find((entry) => entry.key === row.getAttribute("data-meltdown-download"));
          if (!item) return;
          openAppGate(item.key, row, dropDownloadHref(item), meltdownGateMeta(item));
        });
      });
    }

    function cancelDropHide() {
      if (dropHideTimer) {
        window.clearTimeout(dropHideTimer);
        dropHideTimer = 0;
      }
      if (dropHideListener && dropBuildsCard) {
        dropBuildsCard.removeEventListener("animationend", dropHideListener);
        dropHideListener = null;
      }
    }

    function hideDropPlaque() {
      if (!dropBuildsCard) return;
      cancelDropHide();
      dropBuildsCard.hidden = true;
      dropBuildsCard.classList.remove("is-closing");
    }

    function dropRetractMs() {
      if (!dropBuildsCard) return BUILD_FALLBACK_RETRACT_MS;
      const styles = window.getComputedStyle(dropBuildsCard);
      const raw = (styles.animationDuration || "").split(",")[0].trim();
      const value = parseFloat(raw);
      if (!Number.isFinite(value) || value <= 0) return BUILD_FALLBACK_RETRACT_MS;
      return /ms$/.test(raw) ? value : value * 1000;
    }

    function armDropHide() {
      if (!dropBuildsCard) return;
      const onEnd = (event) => {
        if (event.target !== dropBuildsCard || event.animationName !== "studioRigRetract") return;
        hideDropPlaque();
      };
      dropHideListener = onEnd;
      dropBuildsCard.addEventListener("animationend", onEnd);
      dropHideTimer = window.setTimeout(hideDropPlaque, dropRetractMs() + BUILD_HIDE_BUFFER_MS);
    }

    function setDropBuilds(open, returnFocus) {
      if (!dropBuildsCard) return;
      const next = Boolean(open) && dropUnlocked;
      const wasOpen = dropBuildsOpen;
      dropBuildsOpen = next;
      if (dropToggle) dropToggle.setAttribute("aria-expanded", next ? "true" : "false");
      cancelDropHide();
      if (!reducedMotion.matches) resetTilt(dropBuildsHang || dropBuildsCard);
      if (!next) {
        if (wasOpen || !dropBuildsCard.hidden) {
          dropBuildsCard.classList.remove("is-open");
          if (reducedMotion.matches) {
            dropBuildsCard.hidden = true;
            dropBuildsCard.classList.remove("is-closing");
          } else {
            dropBuildsCard.classList.add("is-closing");
            armDropHide();
          }
        }
        if (returnFocus && dropToggle) dropToggle.focus({ preventScroll: true });
        return;
      }
      dropBuildsCard.hidden = false;
      dropBuildsCard.classList.remove("is-closing", "is-open");
      void dropBuildsCard.offsetWidth;
      dropBuildsCard.classList.add("is-open");
      if (dropBuildsClose) dropBuildsClose.focus({ preventScroll: true });
    }

    function revealDropArtwork() {
      if (!dropArt) return;
      dropArt.src = drop.image;
      dropArt.alt = drop.name + " plug-in interface — forged cast-iron thermal circuit melter with a molten CORE TEMP porthole, HEAT dial, MODE switch and OVERLOAD switch.";
      dropArt.hidden = false;
      if (dropMedia) {
        const settle = () => dropMedia.classList.add("is-loaded");
        if (dropArt.complete && dropArt.naturalWidth) settle();
        else {
          dropArt.addEventListener("load", settle, { once: true });
          dropArt.addEventListener("error", settle, { once: true });
        }
      }
    }

    function unlockDrop() {
      if (dropUnlocked) return;
      dropUnlocked = true;
      window.clearInterval(dropTimer);
      window.clearTimeout(dropTimeout);
      dropTimer = 0;
      dropTimeout = 0;
      section.classList.add("is-unlocked");
      if (dropCard) {
        dropCard.classList.remove("is-locked");
        dropCard.classList.add("is-unlocked");
      }
      if (dropLock) dropLock.hidden = true;
      if (dropStatus) dropStatus.textContent = "UNLOCKED";
      revealDropArtwork();
      if (dropToggle) {
        dropToggle.disabled = false;
        dropToggle.removeAttribute("aria-disabled");
      }
      if (dropCtaLabel) {
        dropCtaLabel.innerHTML = '<span>GET</span>' + BRAND_LOGO_HTML + '<span>MELTDOWN</span>';
      }
      renderDropRows();
      if (!section.hidden) setDropBuilds(true, false);
    }

    function tickDrop() {
      if (dropReleased()) {
        unlockDrop();
        return;
      }
      const remaining = dropRemaining();
      section.querySelectorAll("[data-meltdown-countdown]").forEach((node) => {
        node.textContent = formatDropCountdown(remaining);
      });
      if (dropStatus) dropStatus.textContent = "LOCKED";
    }

    function armDropClock() {
      tickDrop();
      if (dropUnlocked) return;
      dropTimer = window.setInterval(tickDrop, 1000);
      const wait = dropRemaining();
      if (wait > 0 && wait < 2147483647) {
        dropTimeout = window.setTimeout(tickDrop, wait + 25);
      }
      document.addEventListener("visibilitychange", () => {
        if (!dropUnlocked && document.visibilityState === "visible") tickDrop();
      });
    }

    if (dropToggle) {
      dropToggle.addEventListener("click", () => {
        if (!dropUnlocked) {
          openNotifyGate(dropNotifyMeta());
          return;
        }
        setDropBuilds(!dropBuildsOpen, true);
      });
    }
    if (dropBuildsClose) dropBuildsClose.addEventListener("click", () => setDropBuilds(false, true));
    document.addEventListener("click", (event) => {
      const trigger = event.target && event.target.closest ? event.target.closest("[data-meltdown-calendar]") : null;
      if (!trigger) return;
      handOverDropCalendar(trigger);
      trigger.dataset.calendarState = "added";
      window.setTimeout(() => { delete trigger.dataset.calendarState; }, 2400);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !dropBuildsOpen) return;
      setDropBuilds(false, true);
    });

    if (typeof MutationObserver !== "undefined") {
      new MutationObserver(() => {
        if (!section.hidden) {
          if (dropUnlocked && !dropBuildsOpen) setDropBuilds(true, false);
          return;
        }
        if (dropBuildsOpen) {
          dropBuildsOpen = false;
          cancelDropHide();
          if (dropBuildsCard) {
            dropBuildsCard.hidden = true;
            dropBuildsCard.classList.remove("is-open", "is-closing");
          }
          if (dropToggle) dropToggle.setAttribute("aria-expanded", "false");
        }
      }).observe(section, { attributes: true, attributeFilter: ["hidden"] });
    }

    armDropClock();
  }
})();
