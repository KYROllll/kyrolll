import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";

import worker from "./worker/media-relay.js";
import {
  CALENDAR_DROPS,
  CALENDAR_REFRESH_NOTE,
  CALENDAR_TIMEZONE,
  buildCalendar,
  calendarDropsFor,
  escapeICSText,
  eventSequence,
  eventUid,
  foldICalLine,
  formatLocalLabel,
  normalizeChannel,
  parseReleaseInstant
} from "./worker/calendar.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

function loadCatalog(seed) {
  const window = Object.assign({}, seed || {});
  const context = vm.createContext({ window, console, Date, Intl, URLSearchParams });
  vm.runInContext(read("./catalog.js"), context);
  return window;
}

/* Unfold RFC 5545 lines and split the feed into property lines + events. */
function unfold(ics) {
  return String(ics).replace(/\r\n[ \t]/g, "");
}

function parseFeed(ics) {
  const lines = unfold(ics).split("\r\n");
  const events = [];
  let current = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT") { events.push(current); current = null; }
    else if (current) current.push(line);
  }
  const property = (event, name) => {
    const found = event.find((line) => line.startsWith(name + ":") || line.startsWith(name + ";"));
    return found ? found.slice(found.indexOf(":") + 1) : "";
  };
  return { lines, events, property };
}

function firstEvent(ics) {
  const feed = parseFeed(ics);
  return { ...feed, event: feed.events[0] };
}

test("the calendar schedule mirrors catalog.js and includes MELTDOWN locked for 2026-12-25", () => {
  const window = loadCatalog();
  const scheduledBeats = window.KYROlll_CATALOG.filter((beat) => beat.releaseAt);
  const beatDrops = CALENDAR_DROPS.filter((drop) => drop.kind === "beat");
  assert.equal(beatDrops.length, scheduledBeats.length, "every scheduled beat is in the feed schedule");
  for (const beat of scheduledBeats) {
    const drop = beatDrops.find((item) => item.slug === beat.slug);
    assert.ok(drop, `${beat.slug} is in the calendar schedule`);
    assert.equal(drop.releaseAt, beat.releaseAt, `${beat.slug} keeps the catalog release instant`);
    assert.equal(drop.title, beat.title, `${beat.slug} keeps the catalog title`);
    assert.equal(drop.timezone, CALENDAR_TIMEZONE);
    assert.ok(Number.isInteger(drop.sequence) && drop.sequence >= 1, `${beat.slug} carries a sequence`);
  }
  const plugin = window.KYROlll_PLUGIN_DROP;
  const meltdown = CALENDAR_DROPS.find((drop) => drop.slug === plugin.slug);
  assert.ok(meltdown, "MELTDOWN is in the feed schedule");
  assert.equal(meltdown.kind, "plugin");
  assert.equal(meltdown.channel, "plugins");
  assert.equal(meltdown.releaseAt, "2026-12-25T00:00:00", "MELTDOWN stays locked for 2026-12-25");
  assert.equal(meltdown.model, plugin.id);
  assert.equal(eventSequence(meltdown) >= 1, true);

  const feed = parseFeed(buildCalendar({ channel: "all", now: Date.UTC(2026, 11, 23) }));
  assert.equal(feed.events.length, scheduledBeats.length + 1);
  const pluginEvent = feed.events.find((event) => feed.property(event, "UID") === "kyrolll-meltdown@kyrolll.store");
  assert.ok(pluginEvent, "the plugin drop has its event");
  assert.equal(feed.property(pluginEvent, "DTSTART"), "20261225T000000", "MELTDOWN midnight is local Asia/Jerusalem time");
  assert.match(pluginEvent.find((line) => line.startsWith("DTSTART")), /^DTSTART;TZID=Asia\/Jerusalem:/);
  assert.equal(feed.property(pluginEvent, "URL"), "https://www.kyrolll.store/?focus=meltdown");
  assert.match(unfold(feed.lines.join("\r\n")), /VALARM/);
  for (const event of feed.events) {
    const description = feed.property(event, "DESCRIPTION");
    assert.match(feed.property(event, "URL"), /^https:\/\/www\.kyrolll\.store\/\?focus=[a-z0-9-]+$/);
    if (feed.property(event, "UID") !== "kyrolll-meltdown@kyrolll.store") {
      assert.match(description, /TRACKED STEMS/, "every beat drop names its tracked stems");
    }
  }
});

test("MASK is scheduled in the feed for 2026-12-29 21:00 Asia/Jerusalem", () => {
  const mask = CALENDAR_DROPS.find((drop) => drop.slug === "mask");
  assert.ok(mask, "MASK is in the feed schedule");
  assert.equal(mask.kind, "beat");
  assert.equal(mask.channel, "beats");
  assert.equal(mask.title, "[FREE 100%] BEAT 13 - MASK");
  assert.equal(mask.shortTitle, "MASK");
  assert.equal(mask.releaseAt, "2026-12-29T21:00:00+02:00");
  assert.equal(mask.timezone, CALENDAR_TIMEZONE);
  assert.equal(mask.bpm, 126);
  assert.equal(mask.key, "G");
  assert.equal(eventUid(mask), "kyrolll-mask@kyrolll.store");
  assert.equal(eventSequence(mask), 1);
  const feed = parseFeed(buildCalendar({ channel: "all", now: Date.UTC(2026, 11, 25) }));
  const event = feed.events.find((item) => feed.property(item, "UID") === "kyrolll-mask@kyrolll.store");
  assert.ok(event, "MASK has its own event");
  assert.equal(feed.property(event, "DTSTART"), "20261229T210000", "21:00 Israel time in December");
  assert.equal(feed.property(event, "DTEND"), "20261229T213000");
  assert.match(event.find((line) => line.startsWith("DTSTART")), /^DTSTART;TZID=Asia\/Jerusalem:/);
  assert.equal(feed.property(event, "SEQUENCE"), "1");
  assert.ok(feed.property(event, "DTSTAMP"), "the event carries a DTSTAMP for Apple Calendar");
  assert.ok(feed.property(event, "LAST-MODIFIED"), "the event carries LAST-MODIFIED for Apple Calendar");
  assert.equal(feed.property(event, "URL"), "https://www.kyrolll.store/?focus=mask");
  assert.match(feed.property(event, "SUMMARY"), /BEAT 13 - MASK/);
  assert.match(feed.property(event, "DESCRIPTION"), /126 BPM \/ G/);
  assert.match(feed.property(event, "DESCRIPTION"), /2026-12-29 21:00 ASIA\/JERUSALEM/);
  assert.deepEqual(event.filter((line) => line.startsWith("TRIGGER:")).map((line) => line.slice(8)), ["-P1D", "-PT15M"]);
});

test("NOT A FOLLOWER. is scheduled in the feed for 2027-01-01 21:00 Asia/Jerusalem", () => {
  const drop = CALENDAR_DROPS.find((item) => item.slug === "not-a-follower");
  assert.ok(drop, "NOT A FOLLOWER. is in the feed schedule");
  assert.equal(drop.kind, "beat");
  assert.equal(drop.channel, "beats");
  assert.equal(drop.title, "[FREE 100%] BEAT 14 - NOT A FOLLOWER.");
  assert.equal(drop.shortTitle, "NOT A FOLLOWER.");
  assert.equal(drop.releaseAt, "2027-01-01T21:00:00+02:00");
  assert.equal(drop.timezone, CALENDAR_TIMEZONE);
  assert.equal(drop.bpm, 140);
  assert.equal(drop.key, "C");
  assert.equal(eventUid(drop), "kyrolll-not-a-follower@kyrolll.store");
  assert.equal(eventSequence(drop), 1);
  const feed = parseFeed(buildCalendar({ channel: "all", now: Date.UTC(2026, 11, 25) }));
  const event = feed.events.find((item) => feed.property(item, "UID") === "kyrolll-not-a-follower@kyrolll.store");
  assert.ok(event, "NOT A FOLLOWER. has its own event");
  assert.equal(feed.property(event, "DTSTART"), "20270101T210000", "21:00 Israel time in January");
  assert.equal(feed.property(event, "DTEND"), "20270101T213000");
  assert.match(event.find((line) => line.startsWith("DTSTART")), /^DTSTART;TZID=Asia\/Jerusalem:/, "January 2027 carries the Asia/Jerusalem TZID");
  assert.equal(feed.property(event, "SEQUENCE"), "1");
  assert.equal(feed.property(event, "URL"), "https://www.kyrolll.store/?focus=not-a-follower");
  assert.match(feed.property(event, "SUMMARY"), /BEAT 14 - NOT A FOLLOWER\./);
  assert.match(feed.property(event, "DESCRIPTION"), /140 BPM \/ C/);
  assert.match(feed.property(event, "DESCRIPTION"), /2027-01-01 21:00 ASIA\/JERUSALEM/);
  assert.deepEqual(event.filter((line) => line.startsWith("TRIGGER:")).map((line) => line.slice(8)), ["-P1D", "-PT15M"]);
});

test("UIDs are deterministic per drop slug and survive schedule and metadata changes", () => {
  const base = { slug: "the-flow", kind: "beat", channel: "beats", title: "THE FLOW", releaseAt: "2026-10-19T23:00:00+03:00", timezone: CALENDAR_TIMEZONE, sequence: 1 };
  const changed = { ...base, title: "THE FLOW (UPDATED)", releaseAt: "2026-10-20T23:00:00+03:00", sequence: 2 };
  assert.equal(eventUid(base), eventUid(changed), "the UID depends on the slug only");
  assert.equal(eventUid(base), "kyrolll-the-flow@kyrolll.store");
  assert.notEqual(eventUid(base), eventUid({ ...base, slug: "white-night" }));
  const first = firstEvent(buildCalendar({ channel: "beats", drops: [base], now: 0 }));
  const second = firstEvent(buildCalendar({ channel: "beats", drops: [changed], now: 0 }));
  assert.equal(first.property(first.event, "UID"), second.property(second.event, "UID"));
});

test("SEQUENCE bumps when a drop's schedule or metadata changes", () => {
  const base = { slug: "the-flow", kind: "beat", channel: "beats", title: "THE FLOW", releaseAt: "2026-10-19T23:00:00+03:00", timezone: CALENDAR_TIMEZONE, sequence: 1 };
  const changed = { ...base, title: "THE FLOW — NEW", releaseAt: "2026-10-21T23:00:00+03:00", sequence: 2 };
  const one = firstEvent(buildCalendar({ channel: "beats", drops: [base], now: 0 }));
  const two = firstEvent(buildCalendar({ channel: "beats", drops: [changed], now: 0 }));
  assert.equal(one.property(one.event, "SEQUENCE"), "1");
  assert.equal(two.property(two.event, "SEQUENCE"), "2", "a later revision has a higher SEQUENCE");
  assert.equal(two.property(two.event, "DTSTART"), "20261021T230000", "the changed schedule is reflected");
  assert.equal(two.property(two.event, "UID"), one.property(one.event, "UID"), "the UID stays stable");
  assert.equal(eventSequence({ sequence: 7 }), 7);
  assert.equal(eventSequence({}), 0);
});

test("Asia/Jerusalem timezone formatting is correct across DST and for MELTDOWN", () => {
  const summer = parseReleaseInstant("2026-10-19T23:00:00+03:00", CALENDAR_TIMEZONE);
  assert.equal(new Date(summer).toISOString(), "2026-10-19T20:00:00.000Z", "IDT is UTC+3");
  const winter = parseReleaseInstant("2026-10-25T23:00:00+02:00", CALENDAR_TIMEZONE);
  assert.equal(new Date(winter).toISOString(), "2026-10-25T21:00:00.000Z", "IST is UTC+2 after the October change");
  const meltdown = parseReleaseInstant("2026-12-25T00:00:00", "Asia/Jerusalem");
  assert.equal(new Date(meltdown).toISOString(), "2026-12-24T22:00:00.000Z");
  assert.equal(formatLocalLabel(meltdown, CALENDAR_TIMEZONE), "2026-12-25 00:00 ASIA/JERUSALEM");
  const feed = firstEvent(buildCalendar({ channel: "plugins", now: 0 }));
  assert.match(feed.lines.join("\r\n"), /X-WR-TIMEZONE:Asia\/Jerusalem/);
  assert.equal(feed.property(feed.event, "DTSTART"), "20261225T000000");
  assert.match(feed.property(feed.event, "DESCRIPTION"), /2026-12-25 00:00 ASIA\/JERUSALEM/);
  const raw = feed.lines.join("\r\n");
  assert.match(raw, /BEGIN:VTIMEZONE\r\nTZID:Asia\/Jerusalem\r\n/);
  assert.match(raw, /BEGIN:DAYLIGHT[\s\S]*TZOFFSETFROM:\+0200\r\nTZOFFSETTO:\+0300/);
  assert.match(raw, /BEGIN:STANDARD[\s\S]*TZOFFSETFROM:\+0300\r\nTZOFFSETTO:\+0200/);
  assert.match(raw, /DTSTART:20261025T020000\r\n/);
  assert.match(raw, /RDATE:20270326T020000\r\n/);
  assert.match(raw, /END:VTIMEZONE\r\n/);
  // DTSTAMP / LAST-MODIFIED are stable across rebuilds so clients and ETags do not churn.
  const first = firstEvent(buildCalendar({ channel: "plugins" }));
  const second = firstEvent(buildCalendar({ channel: "plugins" }));
  assert.equal(first.property(first.event, "DTSTAMP"), second.property(second.event, "DTSTAMP"));
  assert.equal(first.property(first.event, "DTSTAMP"), "20261230T000000Z");
  assert.equal(first.property(first.event, "LAST-MODIFIED"), first.property(first.event, "DTSTAMP"));
});

test("channel filtering serves all, beats or plugins", () => {
  assert.equal(normalizeChannel(undefined), "all");
  assert.equal(normalizeChannel(""), "all");
  assert.equal(normalizeChannel("beat"), "beats");
  assert.equal(normalizeChannel("BEATS"), "beats");
  assert.equal(normalizeChannel("plugin"), "plugins");
  assert.equal(normalizeChannel("PLUGINS"), "plugins");
  assert.equal(normalizeChannel("unknown"), null);

  const all = calendarDropsFor("all");
  const beats = calendarDropsFor("beats");
  const plugins = calendarDropsFor("plugins");
  assert.equal(beats.length, 13, "thirteen scheduled beats");
  assert.equal(plugins.length, 1, "one scheduled plug-in drop");
  assert.equal(all.length, beats.length + plugins.length);
  assert.equal(plugins[0].slug, "meltdown");
  assert.ok(beats.every((drop) => drop.kind === "beat"));
  assert.ok(plugins.every((drop) => drop.channel === "plugins"));

  const pluginFeed = parseFeed(buildCalendar({ channel: "plugins", now: 0 }));
  assert.equal(pluginFeed.events.length, 1);
  assert.equal(pluginFeed.property(pluginFeed.events[0], "UID"), "kyrolll-meltdown@kyrolll.store");
  const beatFeed = parseFeed(buildCalendar({ channel: "beats", now: 0 }));
  assert.equal(beatFeed.events.length, 13);
  assert.equal(beatFeed.events.some((event) => beatFeed.property(event, "UID") === "kyrolll-meltdown@kyrolll.store"), false);
});

test("ICS escaping and line folding handle reserved characters", () => {
  assert.equal(escapeICSText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
  assert.equal(escapeICSText("line1\r\nline2"), "line1\\nline2");
  const long = foldICalLine("DESCRIPTION:" + "x".repeat(200));
  const parts = long.split("\r\n");
  assert.ok(parts.length > 1, "a long line is folded");
  assert.ok(parts.slice(1).every((part) => part.startsWith(" ")), "continuation lines start with a space");
  assert.ok(parts.every((part) => Buffer.byteLength(part, "utf8") <= 75), "every folded line fits 75 octets");

  const drop = {
    slug: "edge-case",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] A, B; C\\D\nE — LONG " + "TITLE ".repeat(20),
    releaseAt: "2026-10-19T23:00:00+03:00",
    timezone: CALENDAR_TIMEZONE,
    sequence: 1
  };
  const ics = buildCalendar({ channel: "beats", drops: [drop], now: 0 });
  const feed = firstEvent(ics);
  const summary = feed.property(feed.event, "SUMMARY");
  assert.match(summary, /A\\, B\\; C\\\\D E/, "reserved characters are escaped in the ICS");
  assert.doesNotMatch(ics, /\r\n[^ ]*A, B; C/, "raw unescaped reserved text is not emitted");
  assert.ok(ics.endsWith("\r\n"), "the feed uses CRLF and ends with a newline");
});

test("the Worker serves calendar.ics with calendar headers and balanced caching", async () => {
  const all = await worker.fetch(new Request("https://relay.test/calendar.ics"));
  assert.equal(all.status, 200);
  assert.equal(all.headers.get("content-type"), "text/calendar; charset=utf-8");
  assert.match(all.headers.get("cache-control") || "", /max-age=\d+/, "a finite max-age is set");
  assert.match(all.headers.get("cache-control") || "", /stale-while-revalidate=\d+/, "stale-while-revalidate is set");
  assert.doesNotMatch(all.headers.get("cache-control") || "", /immutable|no-store/i, "the feed is revalidated, not pinned forever");
  const etag = all.headers.get("etag");
  assert.match(etag || "", /^"[0-9a-f]{16}"$/, "a stable ETag is sent for calendar client revalidation");
  assert.equal(all.headers.get("last-modified"), "Wed, 30 Dec 2026 00:00:00 GMT", "Last-Modified tracks the feed revision");
  const allBody = await all.text();
  assert.match(allBody, /BEGIN:VCALENDAR/);
  assert.match(allBody, /END:VCALENDAR/);
  assert.match(allBody, /X-WR-CALNAME:kyrolll\r\n/, "the unified feed is named kyrolll");
  assert.doesNotMatch(allBody, /X-WR-CALNAME:kyrolll - PLUGIN DROPS/, "the unified feed is not plugin-specific");
  assert.match(allBody, /BEGIN:VTIMEZONE/);
  assert.match(allBody, /TZID:Asia\/Jerusalem/);
  assert.match(allBody, /UID:kyrolll-meltdown@kyrolll\.store/);
  assert.match(allBody, /UID:kyrolll-mask@kyrolll\.store/);
  assert.match(allBody, /DTSTART;TZID=Asia\/Jerusalem:20261229T210000/, "MASK is a valid TZID event");
  assert.match(allBody, /UID:kyrolll-not-a-follower@kyrolll\.store/);
  assert.match(allBody, /DTSTART;TZID=Asia\/Jerusalem:20270101T210000/, "NOT A FOLLOWER. is a valid TZID event");
  assert.match(allBody, /BEGIN:VALARM/);
  assert.match(allBody, /TRIGGER:-PT15M/);

  const revalidated = await worker.fetch(new Request("https://relay.test/calendar.ics", {
    headers: { "If-None-Match": etag }
  }));
  assert.equal(revalidated.status, 304, "a matching ETag returns 304 Not Modified");
  assert.equal(await revalidated.text(), "");
  assert.equal(revalidated.headers.get("etag"), etag);
  assert.equal(revalidated.headers.get("cache-control"), all.headers.get("cache-control"));

  const stale = await worker.fetch(new Request("https://relay.test/calendar.ics", {
    headers: { "If-None-Match": '"stale-etag"' }
  }));
  assert.equal(stale.status, 200, "a stale ETag gets the fresh feed");

  const since = await worker.fetch(new Request("https://relay.test/calendar.ics", {
    headers: { "If-Modified-Since": "Wed, 30 Dec 2026 00:00:00 GMT" }
  }));
  assert.equal(since.status, 304, "a current If-Modified-Since returns 304");

  const allAgain = await worker.fetch(new Request("https://relay.test/calendar.ics"));
  assert.equal(allAgain.headers.get("etag"), etag, "the ETag stays stable across identical requests");

  const plugins = await worker.fetch(new Request("https://relay.test/calendar.ics?channel=plugins"));
  assert.equal(plugins.status, 200);
  const pluginBody = await plugins.text();
  assert.match(pluginBody, /kyrolll-meltdown@kyrolll\.store/);
  assert.doesNotMatch(pluginBody, /kyrolll-the-flow@kyrolll\.store/);

  const head = await worker.fetch(new Request("https://relay.test/calendar.ics?channel=beats", { method: "HEAD" }));
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-type"), "text/calendar; charset=utf-8");
  assert.ok(head.headers.get("etag"));
  assert.equal(await head.text(), "");

  const bad = await worker.fetch(new Request("https://relay.test/calendar.ics?channel=unknown"));
  assert.equal(bad.status, 400);

  const probe = await worker.fetch(new Request("https://relay.test/?probe=1", { method: "HEAD" }));
  assert.equal(probe.status, 204);
});

test("the media relay serves a playable preview with CORS, inline disposition and audio type", async () => {
  const originalFetch = globalThis.fetch;
  let forwarded = null;
  globalThis.fetch = async (target, options) => {
    forwarded = { target, options };
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: {
        "content-type": "application/octet-stream",
        "content-length": "4",
        "content-range": "bytes 0-3/4",
        "accept-ranges": "bytes"
      }
    });
  };
  try {
    const asset = "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat.mp3";
    const requestUrl = "https://relay.test/?url=" + encodeURIComponent(asset) +
      "&name=" + encodeURIComponent("cochise-type-beat.mp3") + "&inline=1";
    const response = await worker.fetch(new Request(requestUrl, { headers: { Range: "bytes=0-3" } }));
    assert.equal(response.status, 206);
    assert.equal(forwarded.target, asset, "only the allowlisted release asset is fetched");
    assert.equal(forwarded.options.headers.Range, "bytes=0-3", "range requests are forwarded for playback");
    assert.equal(response.headers.get("access-control-allow-origin"), "*", "CORS is set for Web Audio and fetch");
    assert.equal(response.headers.get("content-type"), "audio/mpeg", "a generic upstream type becomes playable audio");
    assert.equal(response.headers.get("content-disposition"), 'inline; filename="cochise-type-beat.mp3"', "the preview plays inline");
    assert.equal((await response.arrayBuffer()).byteLength, 4);

    const download = await worker.fetch(new Request("https://relay.test/?url=" + encodeURIComponent(asset) + "&name=" + encodeURIComponent("kyrolll - SORY.mp3")));
    assert.equal(download.headers.get("content-disposition"), 'attachment; filename="kyrolll - SORY.mp3"', "a hand-over still keeps the studio filename as an attachment");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the catalog builds kyrolll webcal and Google Calendar subscription helpers", () => {
  const window = loadCatalog();
  const helpers = window.KYROlll_HELPERS;
  const all = helpers.calendarSubscription();
  assert.equal(all.channel, "all", "the default subscription target is the unified kyrolll feed");
  assert.equal(all.feed, "https://cal.kyrolll.store/calendar.ics?channel=all");
  assert.equal(all.webcal, "webcal://cal.kyrolll.store/calendar.ics?channel=all");
  assert.equal(all.google, "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(all.webcal));
  assert.match(all.note, /EXTERNAL CALENDARS REFRESH PERIODICALLY/);

  const beats = helpers.calendarSubscription("beats");
  assert.equal(beats.channel, "beats");
  assert.equal(beats.feed, "https://cal.kyrolll.store/calendar.ics?channel=beats");

  const plugins = helpers.calendarSubscription("plugin");
  assert.equal(plugins.channel, "plugins");
  assert.match(plugins.webcal, /^webcal:\/\/cal\.kyrolll\.store\/calendar\.ics\?channel=plugins$/);

  const fallback = helpers.calendarSubscription("something-else");
  assert.equal(fallback.channel, "all");
  assert.match(fallback.feed, /\?channel=all$/);
  assert.equal(helpers.calendarRefreshNote, CALENDAR_REFRESH_NOTE);

  const storefrontSource = read("./storefront.js");
  const scriptSource = read("./script.js");
  const studioSource = read("./studio.js");
  assert.match(storefrontSource, /calendarSubscription\("all"\)/, "beat focus buttons subscribe to the unified feed");
  assert.match(scriptSource, /calendarSubscription\("all"\)/, "legacy beat cards subscribe to the unified feed");
  assert.match(studioSource, /calendarSubscription\("all"\)/, "the plugin drop subscribes to the unified feed");
  assert.doesNotMatch(storefrontSource, /calendarSubscription\("beats"\)/);
  assert.doesNotMatch(scriptSource, /calendarSubscription\("beats"\)/);
  assert.doesNotMatch(studioSource, /calendarSubscription\("plugins"\)/);
  assert.match(storefrontSource, /data-yx-calendar-apple/);
  assert.match(storefrontSource, /data-yx-calendar-google/);
  assert.match(studioSource, /data-meltdown-calendar="apple"/);
  assert.match(studioSource, /data-meltdown-calendar="google"/);
  assert.doesNotMatch(storefrontSource, /handOverCalendar\s*\(/);
  assert.doesNotMatch(studioSource, /handOverDropCalendar\s*\(/);
});

test("the calendar feed host can switch to a custom domain", () => {
  const window = loadCatalog({ KYROlll_CALENDAR_DOMAIN: "https://cal.kyrolll.store/" });
  const sub = window.KYROlll_HELPERS.calendarSubscription();
  assert.equal(sub.channel, "all");
  assert.equal(sub.feed, "https://cal.kyrolll.store/calendar.ics?channel=all");
  assert.equal(sub.webcal, "webcal://cal.kyrolll.store/calendar.ics?channel=all");
  assert.equal(sub.google, "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(sub.webcal));
  assert.match(read("./worker/wrangler.toml"), /custom_domain\s*=\s*true/);
  assert.match(read("./worker/README.md"), /KYROlll_CALENDAR_DOMAIN/);
});

test("the default calendar feed uses cal.kyrolll.store, never workers.dev", () => {
  const wrangler = read("./worker/wrangler.toml");
  assert.match(wrangler, /routes\s*=\s*\[\s*\{\s*pattern\s*=\s*"cal\.kyrolll\.store",\s*custom_domain\s*=\s*true\s*\}/);
  const window = loadCatalog();
  const sub = window.KYROlll_HELPERS.calendarSubscription();
  assert.equal(sub.feed, "https://cal.kyrolll.store/calendar.ics?channel=all");
  assert.equal(sub.webcal, "webcal://cal.kyrolll.store/calendar.ics?channel=all");
  assert.doesNotMatch(sub.feed, /workers\.dev/);
});
