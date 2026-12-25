/* kyrolll — the always-available calendar subscription modal.
   -------------------------------------------------------------------------
   The CALENDAR button in the header opens this dark-glass sheet on click,
   from any view and on every storefront page. It never opens on page load,
   on a hash, or on entering TOOLS: only an explicit press on a
   `[data-calendar-open]` control opens it.

   The modal reuses the same feed helpers as the beat focus sheet and the
   MELTDOWN release pass (catalog.js): the Apple / iOS / macOS webcal link,
   the Google Calendar add-by-URL helper, a one-tap COPY URL control, one
   concise auto-refresh line and the compact live-sync pulse. It records
   anonymous interaction analytics only — there is no email field and no
   subscriber write here. */
(function () {
  "use strict";

  var COPY_RESET_MS = 2200;
  var calendarGate = null;
  var calendarFocus = null;
  var copyTimers = new WeakMap();

  var BRAND_LOGO_HTML = '<span class="brand-logo" role="img" aria-label="kyrolll">' +
    '<img class="brand-logo__flower" src="assets/kyrolll-logo.png?v=2" alt="" width="512" height="512" decoding="async">' +
    '<img class="brand-logo__wordmark" src="assets/kyrolll-wordmark.png?v=2" alt="" width="429" height="100" decoding="async">' +
    '</span>';

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function brandifyHTML(value) {
    return escapeHTML(value).replace(/\bkyrolll\b/gi, BRAND_LOGO_HTML);
  }

  function trackEvent(event, details) {
    var api = window.KYROlll_EVENTS;
    if (api && typeof api.track === "function") api.track(event, details);
  }

  /* Prefer the shared catalog helpers so the header modal, the beat focus
     sheet and the plugin-drop pass all point at the exact same feed. The
     fallback keeps the modal functional on a page loaded without catalog.js. */
  function calendarSubscription() {
    var helpers = window.KYROlll_HELPERS || {};
    if (typeof helpers.calendarSubscription === "function") return helpers.calendarSubscription("all");
    var base = String(window.KYROlll_CALENDAR_DOMAIN || window.KYROlll_CALENDAR_RELAY ||
      window.KYROlll_MEDIA_RELAY || "https://cal.kyrolll.store").trim().replace(/\/+$/, "");
    var feed = base + "/calendar.ics?channel=all";
    var webcal = feed.replace(/^https:\/\//i, "webcal://");
    return {
      channel: "all",
      feed: feed,
      webcal: webcal,
      google: "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal),
      note: "EXTERNAL CALENDARS REFRESH PERIODICALLY — SET AUTO-REFRESH TO EVERY 5 MINUTES (OR EVERY HOUR)."
    };
  }

  function calendarSyncMarkup(feed) {
    var helpers = window.KYROlll_HELPERS || {};
    if (typeof helpers.calendarSyncMarkup === "function") return helpers.calendarSyncMarkup(feed);
    return "";
  }

  function calendarPanelHTML(sub, note) {
    return '<div class="notify-gate__calendar">' +
        '<div class="notify-gate__calendar-links">' +
          '<a class="notify-gate__calendar-btn" href="' + escapeHTML(sub.webcal) + '" data-calendar-link="apple">APPLE / IOS / MACOS</a>' +
          '<a class="notify-gate__calendar-btn" href="' + escapeHTML(sub.google) + '" target="_blank" rel="noopener noreferrer" data-calendar-link="google">GOOGLE CALENDAR</a>' +
          '<button type="button" class="notify-gate__calendar-btn" data-calendar-copy="' + escapeHTML(sub.feed) + '">COPY URL</button>' +
        '</div>' +
        calendarSyncMarkup(sub.feed) +
        '<p class="notify-gate__calendar-note">' + escapeHTML(note || sub.note) + '</p>' +
      '</div>';
  }

  function generalMeta() {
    var helpers = window.KYROlll_HELPERS || {};
    return {
      kicker: "kyrolll CALENDAR",
      title: "CALENDAR SUBSCRIPTION",
      note: helpers.calendarRefreshNote || "EXTERNAL CALENDARS REFRESH PERIODICALLY — SET AUTO-REFRESH TO EVERY 5 MINUTES (OR EVERY HOUR)."
    };
  }

  function closeCalendarModal(returnFocus) {
    if (!calendarGate) return;
    var node = calendarGate;
    calendarGate = null;
    node.remove();
    document.documentElement.classList.remove("app-gate-open");
    document.removeEventListener("keydown", calendarEscape, true);
    syncHeaderTrigger();
    if (returnFocus !== false && calendarFocus && calendarFocus.isConnected) {
      try { calendarFocus.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
    calendarFocus = null;
  }

  function calendarEscape(event) {
    if (event.key !== "Escape" || !calendarGate) return;
    event.preventDefault();
    closeCalendarModal();
  }

  function syncHeaderTrigger() {
    var open = !!calendarGate;
    var triggers = document.querySelectorAll("[data-calendar-open]");
    for (var index = 0; index < triggers.length; index += 1) {
      triggers[index].setAttribute("aria-expanded", open ? "true" : "false");
    }
  }

  function openCalendarModal() {
    if (calendarGate) closeCalendarModal(false);
    var sub = calendarSubscription();
    var info = generalMeta();
    trackEvent("modal_open", {
      surface: "header calendar",
      category: "app_and_drops",
      itemSlug: "calendar",
      itemName: "kyrolll calendar",
      metadata: { kind: "calendar", channel: sub.channel || "all" }
    });
    calendarFocus = document.activeElement;
    calendarGate = document.createElement("div");
    calendarGate.className = "app-gate";
    calendarGate.setAttribute("data-calendar-modal", "");
    calendarGate.setAttribute("role", "dialog");
    calendarGate.setAttribute("aria-modal", "true");
    calendarGate.setAttribute("aria-labelledby", "calendar-gate-title");
    calendarGate.innerHTML = '<div class="app-gate__sheet gate-panel__card notify-gate calendar-gate"></div>';
    document.body.appendChild(calendarGate);
    document.documentElement.classList.add("app-gate-open");
    document.addEventListener("keydown", calendarEscape, true);
    syncHeaderTrigger();
    var sheet = calendarGate.querySelector(".app-gate__sheet");
    sheet.innerHTML =
      '<span class="gate-panel__kicker">' + brandifyHTML(info.kicker) + '</span>' +
      '<h2 class="gate-panel__title" id="calendar-gate-title">' + escapeHTML(info.title) + '</h2>' +
      calendarPanelHTML(sub, info.note) +
      '<div class="gate-panel__actions">' +
        '<button type="button" class="kyrolll-btn kyrolll-btn--ghost" data-calendar-cancel>CLOSE</button>' +
      '</div>';
    var cancel = sheet.querySelector("[data-calendar-cancel]");
    if (cancel) cancel.addEventListener("click", function () { closeCalendarModal(); });
    window.setTimeout(function () {
      try { if (cancel) cancel.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }, 40);
  }

  /* One-tap COPY URL works inside the header modal and every inline calendar
     chooser (beat focus, legacy beat card and the plugin-drop pass). */
  function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "-1000px";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand && document.execCommand("copy");
        area.remove();
        if (ok) resolve(); else reject(new Error("copy unavailable"));
      } catch (error) {
        reject(error);
      }
    });
  }

  document.addEventListener("click", function (event) {
    var trigger = event.target && event.target.closest ? event.target.closest("[data-calendar-open]") : null;
    if (!trigger) return;
    event.preventDefault();
    trackEvent("button_click", {
      surface: "header calendar",
      category: "app_and_drops",
      itemSlug: "calendar",
      itemName: "kyrolll calendar",
      metadata: { control: "calendar-subscribe" }
    });
    openCalendarModal();
  });

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest("[data-calendar-link]") : null;
    if (!link) return;
    var sub = calendarSubscription();
    var method = link.getAttribute("data-calendar-link") === "google" ? "google" : "apple";
    trackEvent("ics_download", {
      surface: "header calendar",
      category: "app_and_drops",
      itemSlug: "calendar",
      itemName: "kyrolll calendar",
      metadata: {
        kind: "calendar",
        channel: sub.channel || "all",
        method: method,
        feed: sub.feed || ""
      }
    });
    link.dataset.calendarState = "added";
    window.setTimeout(function () { delete link.dataset.calendarState; }, COPY_RESET_MS);
  });

  document.addEventListener("click", function (event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-calendar-copy]") : null;
    if (!button) return;
    event.preventDefault();
    var text = button.getAttribute("data-calendar-copy") || "";
    if (!text) return;
    var original = button.getAttribute("data-calendar-copy-label") || button.textContent;
    button.setAttribute("data-calendar-copy-label", original);
    copyToClipboard(text).then(function () {
      button.textContent = "URL COPIED";
      button.dataset.calendarState = "copied";
    }, function () {
      button.textContent = "COPY FAILED";
      button.dataset.calendarState = "error";
    });
    var existing = copyTimers.get(button);
    if (existing) window.clearTimeout(existing);
    copyTimers.set(button, window.setTimeout(function () {
      button.textContent = original;
      delete button.dataset.calendarState;
    }, COPY_RESET_MS));
  });

  window.addEventListener("pagehide", function () { closeCalendarModal(false); });

  window.KYROlll_CALENDAR = {
    open: openCalendarModal,
    close: closeCalendarModal,
    subscription: calendarSubscription,
    panelHTML: calendarPanelHTML
  };
})();
