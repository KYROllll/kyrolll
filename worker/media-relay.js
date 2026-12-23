/* kyrolll media relay — a tiny Cloudflare Worker.

   GitHub release assets cannot be downloaded under a chosen filename: GitHub
   rewrites spaces and parentheses in the asset name to dots and serves that
   stored name in `Content-Disposition`, and GitHub sends no CORS headers, so a
   static storefront (GitHub Pages) cannot rename the bytes in the browser
   either. This Worker streams the same bytes with the exact studio filename the
   page shows, e.g. `kyrolll - GREEN FLESH (138 BPM - B).wav`.

   It also serves the store's calendar subscription feed, built from the
   schedule table in `calendar.js` without fetching any release asset.

   Contract:
     GET  /calendar.ics[?channel=all|beats|plugins] -> text/calendar feed
     HEAD /calendar.ics...                          -> headers only
     GET  /?url=<github release url>&name=<studio filename>
     HEAD /?probe=1            -> 204 when the relay is live
     Range requests are forwarded, so playback/partial fetch still works.

   Only the store's own release prefix is ever fetched, so this is not an open
   proxy. `name` is sanitised (no quotes/CR/LF) before it becomes a header. */

import {
  CALENDAR_CACHE_CONTROL,
  CALENDAR_PATH,
  buildCalendar,
  normalizeChannel
} from "./calendar.js";

const ALLOW_PREFIX = "https://github.com/KYROllll/KYROlll/releases/download/";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Range",
  "access-control-expose-headers": "Content-Length, Content-Range, Content-Disposition"
};

function dispositionName(raw) {
  return String(raw || "")
    .replace(/[\r\n]/g, "")
    .replace(/["\\]/g, "")
    .trim()
    .slice(0, 200);
}

const MEDIA_TYPES = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp"
};

function mediaTypeFor(target, upstreamType) {
  const type = String(upstreamType || "").trim().toLowerCase();
  if (type && type !== "application/octet-stream" && type !== "binary/octet-stream") return type;
  const ext = (String(target).split("?")[0].match(/\.([a-z0-9]+)$/i) || ["", ""])[1].toLowerCase();
  return MEDIA_TYPES[ext] || "application/octet-stream";
}

function isCalendarPath(pathname) {
  return pathname === CALENDAR_PATH || pathname === CALENDAR_PATH + "/";
}

function calendarResponse(request, url) {
  const channel = normalizeChannel(url.searchParams.get("channel"));
  if (!channel) {
    return new Response("Unknown calendar channel. Use all, beats or plugins.", {
      status: 400,
      headers: {
        ...CORS,
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }
  const body = buildCalendar({ channel, now: Date.now() });
  const headers = {
    ...CORS,
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": 'inline; filename="kyrolll-calendar.ics"',
    "cache-control": CALENDAR_CACHE_CONTROL,
    "x-content-type-options": "nosniff"
  };
  return new Response(request.method === "HEAD" ? null : body, { status: 200, headers });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.searchParams.get("probe") === "1") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: CORS });
    }
    if (isCalendarPath(url.pathname)) return calendarResponse(request, url);

    const target = url.searchParams.get("url") || "";
    if (!target.startsWith(ALLOW_PREFIX)) return new Response("Not found", { status: 404, headers: CORS });

    const headers = {};
    const range = request.headers.get("range");
    if (range) headers.Range = range;

    let upstream;
    try {
      upstream = await fetch(target, { method: request.method, headers, redirect: "follow" });
    } catch (err) {
      // GitHub itself is the fallback if the upstream request fails.
      return Response.redirect(target, 302);
    }

    const name = dispositionName(url.searchParams.get("name"));
    const inline = url.searchParams.get("inline") === "1";
    const out = new Headers(CORS);
    out.set("content-type", mediaTypeFor(target, upstream.headers.get("content-type")));
    const length = upstream.headers.get("content-length");
    if (length) out.set("content-length", length);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) out.set("content-range", contentRange);
    out.set("accept-ranges", upstream.headers.get("accept-ranges") || "bytes");
    if (name) out.set("content-disposition", (inline ? "inline" : "attachment") + '; filename="' + name + '"');

    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers: out,
    });
  },
};
