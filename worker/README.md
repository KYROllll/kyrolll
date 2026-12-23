# kyrolll relay

This Worker serves two things for the static storefront:

1. **Media relay** — GitHub release assets rewrite spaces and parentheses in
   their filenames to dots, and they send no CORS headers, so a static storefront
   cannot save a WAV or a stems archive under the exact studio name. The Worker
   streams the same release bytes with the correct `Content-Disposition`
   filename.
2. **Calendar subscription feed** — `GET /calendar.ics` serves the scheduled
   drops as an iCalendar feed. It builds the feed from the small schedule table
   in `worker/calendar.js` and never touches GitHub Release assets.

## Deploy (one time)

```bash
cd worker
npx wrangler login          # once, opens the browser
npx wrangler deploy
```

`wrangler.toml` names the Worker `kyrolll-relay` and binds the custom domain
`cal.kyrolll.store` through its `routes` block. The Worker is still reachable at
`https://kyrolll-relay.matan-mamadov-5567.workers.dev`.

### Calendar custom domain

The calendar feed and `webcal://` links use `https://cal.kyrolll.store`:

```text
https://cal.kyrolll.store/calendar.ics?channel=all
webcal://cal.kyrolll.store/calendar.ics?channel=all
```

`storage`/DNS for `cal.kyrolll.store` must live in the same Cloudflare account
as the Worker, so `wrangler deploy` can create the custom domain route.
`catalog.js` sets the same host in `window.KYROlll_CALENDAR_DOMAIN`:

```js
window.KYROlll_CALENDAR_DOMAIN = "https://cal.kyrolll.store";
```

`window.KYROlll_CALENDAR_DOMAIN` takes priority over
`window.KYROlll_CALENDAR_RELAY` and `window.KYROlll_MEDIA_RELAY`, so the
calendar subscription links switch host with that one setting. The media relay
keeps using `KYROlll_MEDIA_RELAY` unless it is pointed at the same domain too.

## Media relay

In `catalog.js`, set:

```js
window.KYROlll_MEDIA_RELAY = "https://kyrolll-relay.matan-mamadov-5567.workers.dev";
```

The store probes `?probe=1` on load. When the relay answers `204`, every WAV and
stems hand-over is streamed through it and saved under the exact studio filename
(`kyrolll - GREEN FLESH (138 BPM - B).wav`). If the probe fails, downloads keep
working through the direct GitHub link (saved as the asset's own name).

## Calendar feed

```text
GET /calendar.ics                 # unified kyrolll feed, all scheduled drops (default)
GET /calendar.ics?channel=all     # unified kyrolll feed, all scheduled drops
GET /calendar.ics?channel=beats   # beat drops only (MP3, WAV and tracked stems)
GET /calendar.ics?channel=plugins # plug-in drops only (kyrolll MELTDOWN / MT-201)
```

The default `all` feed is the one the store subscribes every reminder button to
(beat drops, stems and plug-in drops alike). Its display name is
`X-WR-CALNAME:kyrolll`.

The feed uses the `Asia/Jerusalem` timezone, deterministic `UID`s per drop slug,
a `SEQUENCE` value per drop, two `VALARM` reminders and links to
`https://www.kyrolll.store/?focus=<slug>`. It responds with
`Content-Type: text/calendar; charset=utf-8` and a short, revalidating
`Cache-Control` so calendar clients pick up schedule changes without hammering
the Worker.

When a drop's schedule or metadata changes in `worker/calendar.js`, increment its
`sequence` field so subscribed calendars accept the update.

The website's reminder buttons open a calendar subscription chooser: Apple /
iOS / macOS gets the `webcal://` feed URL, and Google Calendar gets the same
feed through its add-by-URL helper. Every button points at the unified
`channel=all` feed.

## Test without deploying

Append `?relay=https://your-relay-url` to the store URL for media downloads.
For the calendar feed, set `window.KYROlll_CALENDAR_DOMAIN` (preferred) or
`window.KYROlll_CALENDAR_RELAY` before `catalog.js` loads, or run the offline
tests:

```bash
node --test calendar-feed.test.mjs
```
