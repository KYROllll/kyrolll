/* Supabase event analytics bridge for the kyrolll storefront.

   Records anonymous interaction events (button_click, ics_download,
   modal_open, beat_action, plugin_action) through the `track_site_event` RPC
   (see supabase/migrations/20261222000000_site_events_and_counters.sql).

   No marketing email is collected here: the payload has no email field and the
   metadata cleaner drops any email-like key or value. Nothing is stored on the
   client and a failed write never blocks a download or a calendar hand-over —
   every call is best-effort and never rejects.

   Exposes window.KYROlll_EVENTS = { track, payloadFor, normalizeEvent,
   cleanMetadata, isConfigured, endpointUrl, EVENTS }. */
(function () {
  "use strict";

  var RPC_PATH = "/rest/v1/rpc/track_site_event";
  var EVENTS = ["button_click", "ics_download", "modal_open", "beat_action", "plugin_action"];
  var CATEGORIES = ["beats", "app_and_drops", "support", "tools"];
  var META_KEYS_MAX = 24;
  var META_KEY_MAX = 40;
  var META_STRING_MAX = 200;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var BLOCKED_KEY_RE = /(e-?mail|address|phone|contact)/i;

  function cfg() { return window.KYROlll_SUPABASE || {}; }

  function isConfigured() {
    var c = cfg();
    var url = String(c.url || "").trim();
    var key = String(c.anonKey || "").trim();
    if (!url || !key) return false;
    if (/YOUR_PROJECT_REF/i.test(url)) return false;
    if (!/^https?:\/\//i.test(url)) return false;
    return true;
  }

  function endpointUrl() {
    return String(cfg().url || "").replace(/\/+$/, "") + RPC_PATH;
  }

  function normalizeEvent(value) {
    var event = String(value == null ? "" : value).trim().toLowerCase();
    return EVENTS.indexOf(event) === -1 ? "" : event;
  }

  function normalizeCategory(value) {
    var category = String(value == null ? "" : value).trim().toLowerCase();
    return CATEGORIES.indexOf(category) === -1 ? "" : category;
  }

  /* Small flat metadata record: scalars only, no email-like keys or values. */
  function cleanMetadata(value) {
    var out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    var keys = Object.keys(value);
    var kept = 0;
    for (var i = 0; i < keys.length && kept < META_KEYS_MAX; i += 1) {
      var key = String(keys[i] || "").trim();
      if (!key || key.length > META_KEY_MAX || BLOCKED_KEY_RE.test(key)) continue;
      var raw = value[keys[i]];
      var clean;
      if (typeof raw === "string") {
        if (EMAIL_RE.test(raw.trim())) continue;
        clean = raw.slice(0, META_STRING_MAX);
      } else if (typeof raw === "number") {
        if (!isFinite(raw)) continue;
        clean = raw;
      } else if (typeof raw === "boolean") {
        clean = raw;
      } else {
        continue;
      }
      out[key] = clean;
      kept += 1;
    }
    return out;
  }

  function payloadFor(event, details) {
    var item = details || {};
    var name = normalizeEvent(event);
    return {
      p_event: name,
      p_surface: String(item.surface == null ? "" : item.surface).trim().toLowerCase().slice(0, 80),
      p_category: normalizeCategory(item.category),
      p_item_slug: String(item.itemSlug == null ? (item.slug == null ? "" : item.slug) : item.itemSlug).trim().toLowerCase().slice(0, 200),
      p_item_name: String(item.itemName == null ? (item.name == null ? "" : item.name) : item.itemName).trim().slice(0, 200),
      p_metadata: cleanMetadata(item.metadata)
    };
  }

  /* Best-effort, never rejects. Resolves to { ok: true } on 2xx,
     { ok: false, skipped: true, reason } when there is nothing valid to send,
     and { ok: false, error } on a refused request. */
  function track(event, details) {
    var payload = payloadFor(event, details);
    if (!payload.p_event) {
      return Promise.resolve({ ok: false, skipped: true, reason: "unknown event" });
    }
    if (!isConfigured()) {
      return Promise.resolve({ ok: false, skipped: true, reason: "supabase not configured" });
    }
    var send = (typeof window.fetch === "function") ? window.fetch : (typeof fetch === "function" ? fetch : null);
    if (!send) return Promise.resolve({ ok: false, skipped: true, reason: "no fetch" });
    var headers = {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "apikey": String(cfg().anonKey || "")
    };
    headers.Authorization = "Bearer " + headers.apikey;
    return Promise.resolve(send(endpointUrl(), {
      method: "POST",
      headers: headers,
      body: JSON.stringify(payload),
      keepalive: true
    })).then(function (res) {
      if (!res || !res.ok) return { ok: false, error: "HTTP " + (res ? res.status : "0") };
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || "network error" };
    });
  }

  window.KYROlll_EVENTS = {
    track: track,
    payloadFor: payloadFor,
    normalizeEvent: normalizeEvent,
    cleanMetadata: cleanMetadata,
    isConfigured: isConfigured,
    endpointUrl: endpointUrl,
    EVENTS: EVENTS
  };
})();
