/* kyrolll calendar feed — pure iCalendar builder for the relay Worker.
 *
 * The subscription feed serves scheduled drops without touching GitHub Release
 * assets: beats (the full drop with untagged MP3, WAV and tracked stems) and
 * plug-in releases, including kyrolll MELTDOWN (MT-201), locked for
 * 2026-12-25 in Asia/Jerusalem. Every event has a stable UID per drop slug,
 * a stored SEQUENCE that is bumped whenever its schedule or metadata changes,
 * two VALARM reminders and a link to the current focus URL.
 *
 * The schedule mirrors the dated entries in the store's `catalog.js`; the
 * root `calendar-feed.test.mjs` keeps the two in step.
 */

export const CALENDAR_TIMEZONE = "Asia/Jerusalem";
export const CALENDAR_CHANNELS = ["all", "beats", "plugins"];
export const CALENDAR_PATH = "/calendar.ics";
export const CALENDAR_REFRESH_NOTE =
  "EXTERNAL CALENDARS REFRESH PERIODICALLY — SET AUTO-REFRESH TO EVERY 5 MINUTES (OR EVERY HOUR).";
export const CALENDAR_CACHE_CONTROL =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=3600";

const STORE_ORIGIN = "https://www.kyrolll.store";
const PRODID = "-//kyrolll//STORE CALENDAR//EN";
const EVENT_MINUTES = 30;
const ALARM_TRIGGERS = ["-P1D", "-PT15M"];
/* A stable revision stamp so the feed body (and its ETag) only changes when a
   drop's schedule or metadata changes. Bump `updatedAt` on a drop when editing
   it, or this constant when the feed as a whole is revised. */
export const CALENDAR_UPDATED_AT = "2026-12-30T00:00:00Z";
const VTIMEZONE_YEARS = [2026, 2035];

export const CALENDAR_DROPS = [
  {
    slug: "the-flow",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] FUTURE TYPE BEAT - THE FLOW",
    releaseAt: "2026-10-19T23:00:00+03:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 124,
    key: "C#m",
    sequence: 1
  },
  {
    slug: "green-flesh",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] LIL BABY TYPE BEAT - GREEN FLESH",
    releaseAt: "2026-10-22T23:00:00+03:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 138,
    key: "B",
    sequence: 1
  },
  {
    slug: "squish",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] LIL GOTIT TYPE BEAT - SQUISH!",
    shortTitle: "SQUISH!",
    releaseAt: "2026-10-25T23:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 124,
    key: "FM",
    sequence: 1
  },
  {
    slug: "just-d0-it",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] YEAT TYPE BEAT - JUST D0 IT",
    shortTitle: "JUST D0 IT",
    releaseAt: "2026-10-27T23:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 135,
    key: "Am",
    sequence: 1
  },
  {
    slug: "adll",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] YEAT TYPE BEAT - A.D.L",
    shortTitle: "A.D.L",
    releaseAt: "2026-11-02T19:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 124,
    key: "C#",
    sequence: 1
  },
  {
    slug: "gunna-type",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] GUNNA TYPE BEAT - VVS MOTION",
    releaseAt: "2026-11-07T22:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 146,
    key: "Fm",
    sequence: 1
  },
  {
    slug: "white-night",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] FUTURE TYPE BEAT - WHITE NIGHT",
    shortTitle: "WHITE NIGHT",
    releaseAt: "2026-11-09T20:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 142,
    key: "A",
    sequence: 1
  },
  {
    slug: "beat-0009",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] BEAT 0009",
    shortTitle: "BEAT 0009",
    releaseAt: "2026-11-16T21:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 150,
    key: "C",
    sequence: 1
  },
  {
    slug: "texas-tape",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] BIGXTHAPLUG TYPE BEAT - TEXAS TAPE",
    shortTitle: "TEXAS TAPE",
    releaseAt: "2026-11-23T23:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 119,
    key: "D",
    sequence: 1
  },
  {
    slug: "no-cap",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] NBA YOUNGBOY TYPE BEAT - NO CAP",
    shortTitle: "NO CAP",
    releaseAt: "2026-12-04T22:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 100,
    key: "Fm",
    sequence: 1
  },
  {
    slug: "cochise-type-beat",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] COCHISE TYPE BEAT - SORY",
    shortTitle: "SORY",
    releaseAt: "2026-12-23T23:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 120,
    key: "C",
    sequence: 2
  },
  {
    slug: "meltdown",
    kind: "plugin",
    channel: "plugins",
    title: "kyrolll MELTDOWN",
    model: "MT-201",
    version: "1.0.0",
    releaseAt: "2026-12-25T00:00:00",
    timezone: CALENDAR_TIMEZONE,
    sequence: 1
  },
  {
    slug: "mask",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] BEAT 13 - MASK",
    shortTitle: "MASK",
    releaseAt: "2026-12-29T21:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 126,
    key: "G",
    sequence: 1
  },
  {
    slug: "not-a-follower",
    kind: "beat",
    channel: "beats",
    title: "[FREE 100%] BEAT 14 - NOT A FOLLOWER.",
    shortTitle: "NOT A FOLLOWER.",
    releaseAt: "2027-01-01T21:00:00+02:00",
    timezone: CALENDAR_TIMEZONE,
    bpm: 140,
    key: "C",
    sequence: 1
  }
];

export function normalizeChannel(value) {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw || raw === "all") return "all";
  if (raw === "beats" || raw === "beat") return "beats";
  if (raw === "plugins" || raw === "plugin") return "plugins";
  return null;
}

export function dropSlug(drop) {
  return String((drop && (drop.slug || drop.id)) || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
}

export function eventUid(drop) {
  return "kyrolll-" + dropSlug(drop) + "@kyrolll.store";
}

export function eventLink(drop) {
  return STORE_ORIGIN + "/?focus=" + encodeURIComponent(dropSlug(drop));
}

export function eventSequence(drop) {
  const value = Number(drop && drop.sequence);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

export function escapeICSText(value) {
  return String(value == null ? "" : value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function foldICalLine(line) {
  const text = String(line == null ? "" : line);
  const encoder = new TextEncoder();
  const parts = [];
  let current = "";
  let bytes = 0;
  for (const char of text) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75 && current) {
      parts.push(current);
      current = " " + char;
      bytes = 1 + size;
    } else {
      current += char;
      bytes += size;
    }
  }
  parts.push(current);
  return parts.join("\r\n");
}

function naiveParts(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:(?:Z)|(?:[+-]\d{2}:?\d{2}))?$/.exec(text);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: match[6] ? Number(match[6]) : 0,
    ms: match[7] ? Number((match[7] + "00").slice(0, 3)) : 0
  };
}

/* Convert a wall-clock time in `timeZone` to an epoch instant. The catalog's
   releases are written with Israel offsets; the worker intentionally reads the
   wall-clock components in Asia/Jerusalem so the feed never depends on the
   device or the Worker runtime timezone. */
export function zonedTimeToEpoch(parts, timeZone = CALENDAR_TIMEZONE) {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, parts.ms || 0);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const offsetAt = (utcMs) => {
    const values = {};
    formatter.formatToParts(new Date(utcMs)).forEach((part) => {
      if (part.type !== "literal") values[part.type] = Number(part.value);
    });
    const asUtc = Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour === 24 ? 0 : values.hour,
      values.minute,
      values.second
    );
    return asUtc - utcMs;
  };
  let guess = target - offsetAt(target);
  const corrected = target - offsetAt(guess);
  if (corrected !== guess) guess = target - offsetAt(corrected);
  return guess;
}

export function parseReleaseInstant(value, timeZone = CALENDAR_TIMEZONE) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return NaN;
  if (/Z$/i.test(text)) {
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  const parts = naiveParts(text);
  if (parts) {
    try {
      const zoned = zonedTimeToEpoch(parts, timeZone || CALENDAR_TIMEZONE);
      if (Number.isFinite(zoned)) return zoned;
    } catch (error) { /* fall through to the platform parser */ }
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function formatIcsUtc(ms) {
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function formatIcsLocal(ms, timeZone = CALENDAR_TIMEZONE) {
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date).forEach((part) => {
    if (part.type !== "literal") parts[part.type] = part.value;
  });
  const hour = parts.hour === "24" ? "00" : (parts.hour || "00");
  return parts.year + parts.month + parts.day + "T" + hour + (parts.minute || "00") + (parts.second || "00");
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function icsLocalStamp(year, month, day, hour) {
  return String(year) + pad2(month) + pad2(day) + "T" + pad2(hour) + "0000";
}

/* Israel's DST rule since 2013: starts the Friday before the last Sunday of
   March at 02:00 (IST -> IDT), ends the last Sunday of October at 02:00
   (IDT -> IST). Explicit RDATEs keep the definition exact without relying on
   an approximate RRULE and are only informational because event times are
   emitted with TZID Asia/Jerusalem against this block. */
export function vtimezoneLines(timeZone = CALENDAR_TIMEZONE) {
  if (timeZone !== CALENDAR_TIMEZONE) return [];
  const daylight = [];
  const standard = [];
  for (let year = VTIMEZONE_YEARS[0]; year <= VTIMEZONE_YEARS[1]; year += 1) {
    const marchLast = new Date(Date.UTC(year, 3, 0));
    const marchSunday = marchLast.getUTCDate() - marchLast.getUTCDay();
    const friday = new Date(Date.UTC(year, 2, marchSunday - 2));
    daylight.push(icsLocalStamp(friday.getUTCFullYear(), friday.getUTCMonth() + 1, friday.getUTCDate(), 2));
    const octLast = new Date(Date.UTC(year, 10, 0));
    const octSunday = octLast.getUTCDate() - octLast.getUTCDay();
    standard.push(icsLocalStamp(year, 10, octSunday, 2));
  }
  const component = (name, offsetFrom, offsetTo, tzName, rdates) => {
    const lines = [
      "BEGIN:" + name,
      "TZOFFSETFROM:" + offsetFrom,
      "TZOFFSETTO:" + offsetTo,
      "TZNAME:" + tzName,
      "DTSTART:" + rdates[0]
    ];
    for (const rdate of rdates.slice(1)) lines.push("RDATE:" + rdate);
    lines.push("END:" + name);
    return lines;
  };
  return [
    "BEGIN:VTIMEZONE",
    "TZID:" + timeZone,
    "X-LIC-LOCATION:" + timeZone,
    ...component("DAYLIGHT", "+0200", "+0300", "IDT", daylight),
    ...component("STANDARD", "+0300", "+0200", "IST", standard),
    "END:VTIMEZONE"
  ];
}

export function eventUpdatedAt(drop) {
  const raw = drop && drop.updatedAt;
  const parsed = raw ? parseReleaseInstant(raw, (drop && drop.timezone) || CALENDAR_TIMEZONE) : NaN;
  if (Number.isFinite(parsed)) return parsed;
  return parseReleaseInstant(CALENDAR_UPDATED_AT, CALENDAR_TIMEZONE);
}

export function calendarModifiedAt(options = {}) {
  const selected = calendarDropsFor(options.channel, options.drops);
  let latest = parseReleaseInstant(CALENDAR_UPDATED_AT, CALENDAR_TIMEZONE);
  for (const drop of selected) {
    const stamp = eventUpdatedAt(drop);
    if (Number.isFinite(stamp) && stamp > latest) latest = stamp;
  }
  return latest;
}

export function formatLocalLabel(ms, timeZone = CALENDAR_TIMEZONE) {
  const parts = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(ms)).forEach((part) => {
    if (part.type !== "literal") parts[part.type] = part.value;
  });
  if (!parts.year || !parts.month || !parts.day) return String(timeZone || "");
  const hour = parts.hour === "24" ? "00" : (parts.hour || "00");
  return parts.year + "-" + parts.month + "-" + parts.day + " " + hour + ":" + (parts.minute || "00") + " " + String(timeZone || "").toUpperCase();
}

export function cleanCalendarTitle(value) {
  return String(value == null ? "" : value)
    .replace(/^\s*(?:\[[^\]]*\]\s*)+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function summaryFor(drop) {
  if (drop.kind === "plugin") {
    const skin = cleanCalendarTitle(drop.title || "MELTDOWN").replace(/^KYROLLL\s+/, "");
    const model = String(drop.model || drop.id || "").trim().toUpperCase();
    return skin + (model ? " (" + model + ")" : "") + " — RELEASE REMINDER";
  }
  return cleanCalendarTitle(drop.title || drop.slug || "BEAT") + " — RELEASE REMINDER";
}

function descriptionFor(drop, start, url) {
  const when = formatLocalLabel(start, drop.timezone || CALENDAR_TIMEZONE);
  if (drop.kind === "plugin") {
    const skin = cleanCalendarTitle(drop.title || "MELTDOWN").replace(/^KYROLLL\s+/, "");
    const model = String(drop.model || drop.id || "").trim().toUpperCase();
    const version = drop.version ? " // VERSION " + String(drop.version).toUpperCase() : "";
    return "PLUG-IN DROP // kyrolll " + skin + (model ? " (" + model + ")" : "") + version +
      " // LOCKED UNTIL " + when + " // OPEN THE STORE: " + url;
  }
  const specs = [drop.bpm ? drop.bpm + " BPM" : "", drop.key ? String(drop.key).toUpperCase() : ""]
    .filter(Boolean)
    .join(" / ");
  return "FREE BEAT DROP // " + cleanCalendarTitle(drop.title || drop.slug || "BEAT") +
    (specs ? " // " + specs : "") +
    " // UNTAGGED MP3 + WAV + TRACKED STEMS // RELEASE " + when +
    " // OPEN THE STORE: " + url;
}

function eventLines(drop, stampOverride) {
  const slug = dropSlug(drop);
  if (!slug) return [];
  const timeZone = drop.timezone || CALENDAR_TIMEZONE;
  const start = parseReleaseInstant(drop.releaseAt, timeZone);
  if (!Number.isFinite(start)) return [];
  const end = start + EVENT_MINUTES * 60 * 1000;
  const summary = summaryFor(drop);
  const description = descriptionFor(drop, start, eventLink(drop));
  const stamp = Number.isFinite(stampOverride) ? stampOverride : eventUpdatedAt(drop);
  const lines = [
    "BEGIN:VEVENT",
    "UID:" + eventUid(drop),
    "DTSTAMP:" + formatIcsUtc(stamp),
    "LAST-MODIFIED:" + formatIcsUtc(stamp),
    "DTSTART;TZID=" + timeZone + ":" + formatIcsLocal(start, timeZone),
    "DTEND;TZID=" + timeZone + ":" + formatIcsLocal(end, timeZone),
    "SEQUENCE:" + eventSequence(drop),
    "SUMMARY:" + escapeICSText(summary),
    "DESCRIPTION:" + escapeICSText(description),
    "LOCATION:" + escapeICSText(eventLink(drop)),
    "URL:" + eventLink(drop),
    "STATUS:CONFIRMED",
    "TRANSP:OPAQUE"
  ];
  for (const trigger of ALARM_TRIGGERS) {
    lines.push(
      "BEGIN:VALARM",
      "TRIGGER:" + trigger,
      "ACTION:DISPLAY",
      "DESCRIPTION:" + escapeICSText(summary),
      "END:VALARM"
    );
  }
  lines.push("END:VEVENT");
  return lines;
}

export function calendarDropsFor(channel, drops = CALENDAR_DROPS) {
  const selected = normalizeChannel(channel);
  if (!selected) return [];
  const list = Array.isArray(drops) ? drops : CALENDAR_DROPS;
  const filtered = selected === "all"
    ? list.slice()
    : list.filter((drop) => (drop.channel || (drop.kind === "plugin" ? "plugins" : "beats")) === selected);
  return filtered
    .slice()
    .sort((a, b) => {
      const aStart = parseReleaseInstant(a.releaseAt, a.timezone || CALENDAR_TIMEZONE);
      const bStart = parseReleaseInstant(b.releaseAt, b.timezone || CALENDAR_TIMEZONE);
      return (aStart - bStart) || dropSlug(a).localeCompare(dropSlug(b));
    });
}

export function buildCalendar(options = {}) {
  const channel = normalizeChannel(options.channel);
  if (!channel) throw new Error("Unknown calendar channel");
  const drops = calendarDropsFor(channel, options.drops);
  const stampOverride = Number.isFinite(options.now) ? Number(options.now) : NaN;
  const calendarName = channel === "beats"
    ? "kyrolll - BEAT DROPS"
    : channel === "plugins"
      ? "kyrolll - PLUGIN DROPS"
      : "kyrolll";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:" + PRODID,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + calendarName,
    "X-WR-CALDESC:" + "kyrolll scheduled drops - beats, stems and plug-ins",
    "X-WR-TIMEZONE:" + CALENDAR_TIMEZONE,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...vtimezoneLines(CALENDAR_TIMEZONE)
  ];
  for (const drop of drops) lines.push(...eventLines(drop, stampOverride));
  lines.push("END:VCALENDAR");
  return lines.map(foldICalLine).join("\r\n") + "\r\n";
}
