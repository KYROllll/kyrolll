/* Supabase bridge for the kyrolll storefront.

   Two writes live here, and they never share a table:

   * `drop_subscribers` — one deduplicated row per opted-in address (see
     supabase/migrations/20261213120000_drop_subscribers.sql and
     20261213130000_subscriber_context_and_support.sql). Called through the
     `subscribe_drop_subscriber` RPC. The beat gate records `source: "beat"` in
     `FREE BEATS` with the beat as its item; the kyrolll MANAGER / plug-in gate
     records `source: "app"` (or `"plugin"`) in `STUDIO TOOLS` with the build as
     its item.
   * `subscriber_interests` — the append-only interest/event log, linked to the
     one `drop_subscribers` row by subscriber id and address. Written through
     the `record_subscriber_interest` RPC after a subscriber save succeeds; a
     `save()` call with an `interest` object performs both writes.
   * `support_tickets` — one row per support-desk message, written through the
     `submit_support_ticket` RPC. A ticket never touches the subscriber table.

   It only ever sends an opted-in address. Nothing is stored on the client, no
   address is persisted and a failure never blocks a download — the caller
   treats the write as best-effort.

   Exposes window.KYROlll_SUBSCRIBERS = { save, recordInterest, interestPayload,
   submitTicket, ticketPayload, normalizeEmail, normalizeSource,
   normalizeInterestType, normalizeInterestSource, normalizeCategory,
   normalizeEventType, normalizeSection, cleanMetadata, payloadFor,
   isConfigured, endpointUrl, interestEndpointUrl, ticketEndpointUrl }. */
(function () {
  "use strict";

  var RPC_PATH = "/rest/v1/rpc/subscribe_drop_subscriber";
  var INTEREST_RPC_PATH = "/rest/v1/rpc/record_subscriber_interest";
  var TICKET_RPC_PATH = "/rest/v1/rpc/submit_support_ticket";
  var SOURCES = ["beat", "app", "plugin", "update"];
  var INTEREST_TYPES = ["beat", "plugin", "app_download", "update"];
  var ACTIVITY_CATEGORIES = ["beats", "app_and_drops", "support"];
  var EVENT_TYPES = ["signup", "download", "drop_interest", "ticket"];
  var ACTIVITY_SOURCES = ["web", "app", "manager"];
  var INTEREST_SOURCE_ALIASES = {
    beats: "web", drop: "web", tools: "web", update: "web",
    web: "web", app: "app", manager: "manager"
  };
  var INTEREST_DEFAULT_SOURCE = { beat: "web", plugin: "web", app_download: "manager", update: "web" };
  var CATEGORY_BY_TYPE = { beat: "beats", plugin: "app_and_drops", app_download: "app_and_drops", update: "app_and_drops" };
  var EVENT_BY_TYPE = { beat: "download", plugin: "drop_interest", app_download: "download", update: "drop_interest" };
  var SECTIONS = ["FREE BEATS", "STUDIO TOOLS"];
  var SOURCE_SECTION = { beat: "FREE BEATS", app: "STUDIO TOOLS", plugin: "STUDIO TOOLS", update: "STUDIO TOOLS" };
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  var META_KEYS_MAX = 24;
  var META_NESTED_KEYS_MAX = 12;
  var META_ARRAY_MAX = 12;
  var META_STRING_MAX = 300;
  var META_KEY_MAX = 40;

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

  function urlFor(path) {
    return String(cfg().url || "").replace(/\/+$/, "") + path;
  }

  function endpointUrl() {
    return urlFor(RPC_PATH);
  }

  function interestEndpointUrl() {
    return urlFor(INTEREST_RPC_PATH);
  }

  function ticketEndpointUrl() {
    return urlFor(TICKET_RPC_PATH);
  }

  function normalizeEmail(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function normalizeSource(value) {
    var source = String(value == null ? "" : value).trim().toLowerCase();
    return SOURCES.indexOf(source) === -1 ? "" : source;
  }

  function normalizeInterestType(value) {
    var type = String(value == null ? "" : value).trim().toLowerCase();
    return INTEREST_TYPES.indexOf(type) === -1 ? "" : type;
  }

  function normalizeInterestSource(value, interestType) {
    var source = String(value == null ? "" : value).trim().toLowerCase();
    if (INTEREST_SOURCE_ALIASES[source]) return INTEREST_SOURCE_ALIASES[source];
    return INTEREST_DEFAULT_SOURCE[normalizeInterestType(interestType)] || "";
  }

  function normalizeCategory(value, interestType) {
    var category = String(value == null ? "" : value).trim().toLowerCase();
    if (ACTIVITY_CATEGORIES.indexOf(category) !== -1) return category;
    return CATEGORY_BY_TYPE[normalizeInterestType(interestType)] || "beats";
  }

  function normalizeEventType(value, interestType) {
    var eventType = String(value == null ? "" : value).trim().toLowerCase();
    if (EVENT_TYPES.indexOf(eventType) !== -1) return eventType;
    return EVENT_BY_TYPE[normalizeInterestType(interestType)] || "download";
  }

  /* The store section a submission belongs to. An explicit value wins when it
     is one of the two known sections; otherwise the source decides. */
  function normalizeSection(value, source) {
    var section = String(value == null ? "" : value).trim().toUpperCase();
    if (SECTIONS.indexOf(section) !== -1) return section;
    return SOURCE_SECTION[normalizeSource(source) || "beat"] || "FREE BEATS";
  }

  function cleanScalar(value) {
    if (typeof value === "string") return value.slice(0, META_STRING_MAX);
    if (typeof value === "number") return isFinite(value) ? value : undefined;
    if (typeof value === "boolean") return value;
    return undefined;
  }

  function cleanObject(value, maxKeys, depth) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    var out = {};
    var keys = Object.keys(value);
    var kept = 0;
    for (var i = 0; i < keys.length && kept < maxKeys; i += 1) {
      var key = String(keys[i] || "").trim();
      if (!key || key.length > META_KEY_MAX) continue;
      var raw = value[keys[i]];
      var clean = cleanScalar(raw);
      if (clean === undefined && depth > 0) clean = cleanObject(raw, META_NESTED_KEYS_MAX, depth - 1);
      if (clean === undefined && depth > 0 && Array.isArray(raw)) {
        var list = [];
        for (var j = 0; j < raw.length && list.length < META_ARRAY_MAX; j += 1) {
          var item = cleanScalar(raw[j]);
          if (item !== undefined) list.push(item);
        }
        if (list.length) clean = list;
      }
      if (clean === undefined) continue;
      out[key] = clean;
      kept += 1;
    }
    return out;
  }

  /* Metadata is a small, JSON-safe record of the flow (surface, package,
     release, recent actions) — never an address, a signature or a blob. An
     unsupported shape arrives as `{}` and the RPC refuses it too. */
  function cleanMetadata(value) {
    return cleanObject(value, META_KEYS_MAX, 1) || {};
  }

  /* The RPC arguments for one submission. `opted_in` is only ever true: the
     store never stores an address whose consent box was clear. */
  function payloadFor(entry) {
    var item = entry || {};
    var source = normalizeSource(item.source) || "beat";
    return {
      p_email: normalizeEmail(item.email),
      p_source: source,
      p_opted_in: true,
      p_verified: !!item.verified,
      p_section: normalizeSection(item.section, source),
      p_item_id: String(item.itemId == null ? "" : item.itemId).trim().slice(0, 200) || null,
      p_item_title: String(item.itemTitle == null ? "" : item.itemTitle).trim().slice(0, 200) || null,
      p_metadata: cleanMetadata(item.metadata)
    };
  }

  /* The RPC arguments for one interest/event log row. `subscriber_id` is
     resolved server-side from the email so the row always links to the one
     consent/opt-out record in drop_subscribers. */
  function interestPayload(entry) {
    var item = entry || {};
    var type = normalizeInterestType(item.interestType != null ? item.interestType : item.type);
    return {
      p_email: normalizeEmail(item.email),
      p_interest_type: type,
      p_item_slug: String(item.itemSlug != null ? item.itemSlug : (item.slug != null ? item.slug : "")).trim().toLowerCase().slice(0, 200),
      p_item_name: String(item.itemName != null ? item.itemName : (item.name != null ? item.name : "")).trim().slice(0, 200),
      p_source: normalizeInterestSource(item.source, type) || "web",
      p_category: normalizeCategory(item.category != null ? item.category : item.activityCategory, type),
      p_event_type: normalizeEventType(item.eventType != null ? item.eventType : item.event_type, type),
      p_message: String(item.message == null ? "" : item.message).trim().slice(0, 4000),
      p_metadata: cleanMetadata(item.metadata)
    };
  }

  /* The RPC arguments for one support ticket. The desk's three core fields are
     always present; `context` is optional detail. There is no name: the form
     never asks for one, so the table does not store one. */
  function ticketPayload(entry) {
    var item = entry || {};
    return {
      p_email: normalizeEmail(item.email),
      p_subject: String(item.subject == null ? "" : item.subject).trim().slice(0, 200),
      p_message: String(item.message == null ? "" : item.message).trim().slice(0, 4000),
      p_context: cleanMetadata(item.context)
    };
  }

  function fetcher() {
    if (typeof window.fetch === "function") return window.fetch;
    if (typeof fetch === "function") return fetch;
    return null;
  }

  function rpc(path, payload) {
    var send = fetcher();
    if (!send) return Promise.resolve({ ok: false, skipped: true, reason: "no fetch" });
    var headers = {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "apikey": String(cfg().anonKey || "")
    };
    headers.Authorization = "Bearer " + headers.apikey;
    return Promise.resolve(send(urlFor(path), {
      method: "POST",
      headers: headers,
      body: JSON.stringify(payload),
      keepalive: true
    })).then(function (res) {
      if (!res || !res.ok) return { ok: false, error: "HTTP " + (res ? res.status : "0") };
      var body = null;
      try { body = typeof res.json === "function" ? res.json() : null; } catch (e) { body = null; }
      return Promise.resolve(body).then(
        function (value) { return value == null ? { ok: true } : { ok: true, id: value }; },
        function () { return { ok: true }; }
      );
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || "network error" };
    });
  }

  /* Append one interest event for an already-recorded subscriber. Best-effort
     like save(): resolves to { ok: true } or { ok: false, skipped: true }
     when there is nothing valid to send; it never rejects. */
  function recordInterest(entry) {
    var item = entry || {};
    if (!isConfigured()) {
      return Promise.resolve({ ok: false, skipped: true, reason: "supabase not configured" });
    }
    var payload = interestPayload(item);
    if (!EMAIL_RE.test(payload.p_email)) {
      return Promise.resolve({ ok: false, skipped: true, reason: "invalid email" });
    }
    if (!payload.p_interest_type) {
      return Promise.resolve({ ok: false, skipped: true, reason: "invalid interest type" });
    }
    if (!payload.p_item_slug) {
      return Promise.resolve({ ok: false, skipped: true, reason: "invalid item slug" });
    }
    return rpc(INTEREST_RPC_PATH, payload);
  }

  /* Best-effort. Resolves to { ok: true } on a 2xx, { ok: false, skipped: true }
     when there is nothing to send (no Supabase, no valid address or no opt-in),
     and { ok: false, error } on a refused request. It never rejects. An
     optional `interest` object is logged after the subscriber write succeeds;
     an interest failure never changes the save result. */
  function save(entry) {
    var item = entry || {};
    if (item.optedIn === false) {
      return Promise.resolve({ ok: false, skipped: true, reason: "not opted in" });
    }
    if (!isConfigured()) {
      return Promise.resolve({ ok: false, skipped: true, reason: "supabase not configured" });
    }
    var payload = payloadFor(item);
    if (!EMAIL_RE.test(payload.p_email)) {
      return Promise.resolve({ ok: false, skipped: true, reason: "invalid email" });
    }
    var saved = rpc(RPC_PATH, payload);
    if (!item.interest) return saved;
    return saved.then(function (result) {
      if (!result || !result.ok) return result;
      var interest = {};
      if (typeof item.interest === "object") {
        for (var key in item.interest) {
          if (Object.prototype.hasOwnProperty.call(item.interest, key)) interest[key] = item.interest[key];
        }
      }
      interest.email = payload.p_email;
      if (!interest.metadata && payload.p_metadata && Object.keys(payload.p_metadata).length) {
        interest.metadata = payload.p_metadata;
      }
      return recordInterest(interest).then(function () { return result; });
    });
  }

  /* Best-effort too: a ticket that cannot reach Supabase answers
     { ok: false, skipped: true } so the desk can use its own fallback. */
  function submitTicket(entry) {
    var payload = ticketPayload(entry);
    if (!EMAIL_RE.test(payload.p_email)) {
      return Promise.resolve({ ok: false, skipped: true, reason: "invalid email" });
    }
    if (payload.p_subject.length < 3) {
      return Promise.resolve({ ok: false, skipped: true, reason: "subject too short" });
    }
    if (payload.p_message.length < 12) {
      return Promise.resolve({ ok: false, skipped: true, reason: "message too short" });
    }
    if (!isConfigured()) {
      return Promise.resolve({ ok: false, skipped: true, reason: "supabase not configured" });
    }
    return rpc(TICKET_RPC_PATH, payload);
  }

  window.KYROlll_SUBSCRIBERS = {
    save: save,
    recordInterest: recordInterest,
    interestPayload: interestPayload,
    submitTicket: submitTicket,
    ticketPayload: ticketPayload,
    normalizeEmail: normalizeEmail,
    normalizeSource: normalizeSource,
    normalizeInterestType: normalizeInterestType,
    normalizeInterestSource: normalizeInterestSource,
    normalizeCategory: normalizeCategory,
    normalizeEventType: normalizeEventType,
    normalizeSection: normalizeSection,
    cleanMetadata: cleanMetadata,
    payloadFor: payloadFor,
    isConfigured: isConfigured,
    endpointUrl: endpointUrl,
    interestEndpointUrl: interestEndpointUrl,
    ticketEndpointUrl: ticketEndpointUrl
  };
})();
