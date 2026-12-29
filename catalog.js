/* kyrolll — shared catalog and free download packages.

 * Loaded by every page so the store, the download menu and the download page
 * all agree on the same beats, packages and files. It is plain data plus tiny
 * helpers, with no DOM access, so it is safe to include before anything else.
 *
 * Every beat is 100% free. There is no cart, no checkout and no payment
 * gateway: every package is unlocked behind the same friction-free gate — an
 * email address plus acceptance of the license terms — with no social like,
 * follow or subscribe step of any kind (see `downloads.js`). Every gate then
 * closes with a REVIEW & SIGN stage, and the signature captured there is
 * stamped into the PDF license. Nothing is written down, so a fresh visit asks
 * again; only the current page view remembers a package it already unlocked. */

(function () {
  "use strict";

  // The official profiles. The footers link straight to these, and the gate
  // steps open the same destinations, so the store and the gates can never
  // drift apart. `?sub_confirmation=1` makes YouTube show its own subscribe
  // prompt on arrival, so one click both opens the channel and asks to
  // subscribe.
  window.KYROlll_SOCIAL = {
    youtube: "https://www.youtube.com/@KYROlll00",
    instagram: "https://www.instagram.com/kyrolll00/",
    facebook: "https://www.facebook.com/profile.php?id=61596994847075",
    tiktok: "https://www.tiktok.com/@kyrolll00",
    x: "https://x.com/KYROlll00"
  };
  window.KYROlll_YOUTUBE_CHANNEL = window.KYROlll_SOCIAL.youtube + "?sub_confirmation=1";

  // The store's external endpoints. `formspreeEndpoint` is authoritative for
  // every [FREE 100%] beat download; `paidFormspreeEndpoint` is reserved for a
  // future paid category, so free and paid submissions can never drift onto the
  // same Formspree form. The free form is the `kyrolll — FREE DOWNLOADS` form.
  const SITE = window.KYROlll_SITE = {
    formspreeEndpoint: "https://formspree.io/f/mvkkkoew",
    paidFormspreeEndpoint: ""
  };

  // Where the beat gate records the licence/claim submission. The gate
  // `fetch`es this URL with `Accept: application/json`, so the record lands in
  // the dashboard instead of navigating the page. Drop opt-ins are no longer a
  // Formspree submission: the gates write those straight to the shared Supabase
  // `drop_subscribers` register through supabase-subscribers.js.
  window.KYROlll_NEWSLETTER = {
    provider: "formspree",
    username: "",
    endpoint: SITE.formspreeEndpoint,
    paidEndpoint: SITE.paidFormspreeEndpoint
  };

  // A beat leaves the store exactly one way: a single 100% exclusive license,
  // granted first come, first served. There are no leases and no tiers. The
  // claimant receives full ownership, owes no royalties and MUST carry the
  // producer credit on every release (see `KYROlll_CREDIT` below). Every claim
  // still uses the same two-step gate, with no social requirement anywhere:
  //   step 1 — email + mandatory opt-in → submit
  //   step 2 — read the license terms, type a full name and sign → SIGN & UNLOCK
  // `gate` is kept as a package field for callers, but the only value in use is
  // "email"; "instant" remains available for a package that should skip the
  // gate entirely. `includes` is the plain-language list of what the package
  // hands over; it is printed in the generated license (see `downloads.js`).
  window.KYROlll_PACKAGES = [
    {
      id: "exclusive",
      name: "100% EXCLUSIVE OWNERSHIP",
      tag: "FIRST COME, FIRST SERVED",
      gate: "email",
      /* The grant is the licensing half of the package, read by the generated
         PDF. With one tier it is always `exclusive`: the claim retires the beat
         for everyone else, and the language is shared by every beat so no
         catalog entry can carry its own terms. */
      grant: "exclusive",
      blurb: "CLAIM 100% EXCLUSIVE OWNERSHIP. FIRST COME, FIRST SERVED — ONCE CLAIMED, NO ONE ELSE MAY USE IT.",
      includes: [
        "UNTAGGED MP3 AUDIO FILE",
        "HIGH-QUALITY WAV",
        "TRACKED STEMS",
        "100% EXCLUSIVE OWNERSHIP — FULL RIGHTS",
        "MANDATORY PRODUCER CREDIT / ZERO ROYALTIES"
      ]
    }
  ];

  // The producer credit is compulsory on every release of every beat: it is a
  // condition of the grant, so it is printed in the gate terms, on the download
  // page and in the PDF certificate. The string is derived from the beat, never
  // restated per surface, so a collaboration drop attributes both producers
  // without another edit:
  //   a listed beat                         -> "PROD. kyrolll"
  //   a drop built on someone else's loop
  //   or sample (future drops)              -> "PROD. kyrolll X <CREATOR NAME>"
  // A future drop declares its collaborator with `loopCredit` on its catalog
  // entry (a string, or an array for several creators). `creditFor(beat)` is
  // the single source of the rendered credit.
  window.KYROlll_CREDIT = {
    producer: "kyrolll",
    prefix: "PROD. ",
    join: " X "
  };

  // Optional same-origin-free media relay. GitHub release assets rewrite spaces
  // and parentheses in their filenames to dots, and a static host cannot rename
  // a cross-origin download, so WAV/stem hand-overs are streamed through a tiny
  // relay (`worker/media-relay.js`) that sets the exact studio filename in its
  // `Content-Disposition`. Point this at the deployed Worker (or leave it empty
  // to use the local `server.mjs` `/download-remote` route). A `?relay=<url>`
  // query parameter overrides it for a one-off test.
  window.KYROlll_MEDIA_RELAY = window.KYROlll_MEDIA_RELAY ||
    "https://kyrolll-relay.matan-mamadov-5567.workers.dev";

  // The calendar subscription feed lives on the same relay Worker at
  // `/calendar.ics`. The website never downloads a one-off .ics file: Apple /
  // iOS / macOS open the `webcal://` subscription, and Google Calendar opens
  // its add-by-URL helper pointing at the same feed. External calendars refresh
  // on their own schedule, so the UI says so in one line. Every reminder button
  // subscribes to the one unified `kyrolll` calendar (`channel=all`).
  //
  // The calendar feed uses the Worker's custom domain,
  // `https://cal.kyrolll.store` (route in `worker/wrangler.toml`). Empty it or
  // override it to fall back to `KYROlll_CALENDAR_RELAY` /
  // `KYROlll_MEDIA_RELAY` (the workers.dev URL).
  window.KYROlll_CALENDAR_DOMAIN = window.KYROlll_CALENDAR_DOMAIN ||
    "https://cal.kyrolll.store";
  window.KYROlll_CALENDAR_RELAY = window.KYROlll_CALENDAR_RELAY ||
    window.KYROlll_MEDIA_RELAY || "";
  const CALENDAR_FEED_PATH = "/calendar.ics";
  const CALENDAR_REFRESH_NOTE =
    "EXTERNAL CALENDARS REFRESH PERIODICALLY — SET AUTO-REFRESH TO EVERY 5 MINUTES (OR EVERY HOUR).";
  const CALENDAR_REFRESH_TIP = "";
  function normalizeCalendarChannel(value) {
    const raw = String(value == null ? "" : value).trim().toLowerCase();
    if (raw === "beats" || raw === "beat") return "beats";
    if (raw === "plugins" || raw === "plugin") return "plugins";
    return "all";
  }
  function calendarFeedBase() {
    const candidates = [
      window.KYROlll_CALENDAR_DOMAIN,
      window.KYROlll_CALENDAR_RELAY,
      window.KYROlll_MEDIA_RELAY
    ];
    for (const candidate of candidates) {
      const base = String(candidate || "").trim().replace(/\/+$/, "");
      if (base) return base;
    }
    return "";
  }
  function calendarFeedUrl(channel) {
    const base = calendarFeedBase();
    if (!base) return "";
    return base + CALENDAR_FEED_PATH + "?channel=" + normalizeCalendarChannel(channel);
  }
  function calendarSubscription(channel) {
    const selected = normalizeCalendarChannel(channel);
    const feed = calendarFeedUrl(selected);
    const webcal = feed ? feed.replace(/^https:\/\//i, "webcal://") : "";
    const google = webcal
      ? "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal)
      : "";
    return {
      channel: selected,
      feed: feed,
      webcal: webcal,
      google: google,
      note: CALENDAR_REFRESH_NOTE,
      tip: CALENDAR_REFRESH_TIP
    };
  }
  function escapeCalendarMarkup(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  /* The animated calendar setup guide shared by every subscription surface:
     add the feed, open Info, switch auto-refresh from Every week to Every 5
     minutes / Every hour, then watch the live-sync pulse pick up new drops.
     The four steps light in sequence on one CSS clock; reduced motion and the
     shared motion pause hold every step visible and still. */
  function calendarSyncMarkup(feed) {
    const url = String(feed || calendarFeedUrl("all"));
    const label = "CALENDAR SETUP GUIDE — 1 ADD FEED, 2 OPEN INFO, 3 SET AUTO-REFRESH FROM EVERY WEEK TO EVERY 5 MINUTES OR EVERY HOUR, 4 LIVE SYNC: NEW DROPS SORY, MASK, NOT A FOLLOWER AND MELTDOWN APPEAR AUTOMATICALLY FROM " + url + ".";
    const infoGlyph = '<svg class="yx-calendar-sync__info-glyph" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><circle cx="6" cy="6" r="4.6"/><path d="M6 5.4v3M6 3.5v.1"/></svg>';
    return '<div class="yx-calendar-sync" role="img" aria-label="' + escapeCalendarMarkup(label) + '">' +
        '<span class="yx-calendar-sync__rail" aria-hidden="true"><span class="yx-calendar-sync__rail-dot"></span></span>' +
        '<div class="yx-calendar-sync__head">' +
          '<span class="yx-calendar-sync__label"><span class="yx-calendar-sync__pulse" aria-hidden="true"></span>LIVE SYNC</span>' +
          '<span class="yx-calendar-sync__tag">SETUP GUIDE // 4 STEPS</span>' +
        '</div>' +
        '<ol class="yx-calendar-sync__steps">' +
          '<li class="yx-calendar-sync__step yx-calendar-sync__step--feed">' +
            '<span class="yx-calendar-sync__step-num" aria-hidden="true">01</span>' +
            '<span class="yx-calendar-sync__step-body">' +
              '<span class="yx-calendar-sync__step-title">ADD FEED</span>' +
              '<span class="yx-calendar-sync__step-copy">TAP APPLE / IOS / MACOS OR PASTE THE COPIED URL INTO YOUR CALENDAR.</span>' +
              '<span class="yx-calendar-sync__step-visual yx-calendar-sync__feed-card" aria-hidden="true">' +
                '<span class="yx-calendar-sync__feed-dot"></span><span>CALENDAR.ICS</span><b>+ ADD</b>' +
              '</span>' +
            '</span>' +
          '</li>' +
          '<li class="yx-calendar-sync__step yx-calendar-sync__step--info">' +
            '<span class="yx-calendar-sync__step-num" aria-hidden="true">02</span>' +
            '<span class="yx-calendar-sync__step-body">' +
              '<span class="yx-calendar-sync__step-title">OPEN INFO</span>' +
              '<span class="yx-calendar-sync__step-copy">SELECT THE SUBSCRIBED CALENDAR, THEN OPEN ITS INFO PANEL.</span>' +
              '<span class="yx-calendar-sync__step-visual yx-calendar-sync__info-row" aria-hidden="true">' +
                infoGlyph + '<span>CALENDAR</span><b>INFO</b>' +
              '</span>' +
            '</span>' +
          '</li>' +
          '<li class="yx-calendar-sync__step yx-calendar-sync__step--refresh">' +
            '<span class="yx-calendar-sync__step-num" aria-hidden="true">03</span>' +
            '<span class="yx-calendar-sync__step-body">' +
              '<span class="yx-calendar-sync__step-title">SET AUTO-REFRESH</span>' +
              '<span class="yx-calendar-sync__step-copy">SWITCH AUTO-REFRESH FROM EVERY WEEK TO EVERY 5 MINUTES OR EVERY HOUR.</span>' +
              '<span class="yx-calendar-sync__step-visual yx-calendar-sync__refresh" aria-hidden="true">' +
                '<span class="yx-calendar-sync__refresh-old">EVERY WEEK</span>' +
                '<span class="yx-calendar-sync__refresh-arrow">→</span>' +
                '<span class="yx-calendar-sync__refresh-new"><span>EVERY 5 MINUTES</span><span>EVERY HOUR</span></span>' +
              '</span>' +
            '</span>' +
          '</li>' +
          '<li class="yx-calendar-sync__step yx-calendar-sync__step--sync">' +
            '<span class="yx-calendar-sync__step-num" aria-hidden="true">04</span>' +
            '<span class="yx-calendar-sync__step-body">' +
              '<span class="yx-calendar-sync__step-title">LIVE SYNC</span>' +
              '<span class="yx-calendar-sync__step-copy">NEW DROPS LIKE SORY, MASK, NOT A FOLLOWER AND MELTDOWN APPEAR AUTOMATICALLY.</span>' +
              '<span class="yx-calendar-sync__step-visual yx-calendar-sync__sync-row" aria-hidden="true">' +
                '<span class="yx-calendar-sync__pulse"></span>' +
                '<span class="yx-calendar-sync__drops">' +
                  '<span class="yx-calendar-sync__drop yx-calendar-sync__drop--sory">SORY</span>' +
                  '<span class="yx-calendar-sync__drop yx-calendar-sync__drop--mask">MASK</span>' +
                  '<span class="yx-calendar-sync__drop yx-calendar-sync__drop--not-a-follower">NOT A FOLLOWER.</span>' +
                  '<span class="yx-calendar-sync__drop yx-calendar-sync__drop--meltdown">MELTDOWN</span>' +
                '</span>' +
              '</span>' +
            '</span>' +
          '</li>' +
        '</ol>' +
      '</div>';
  }

  // A drop with an original hand-drawn cover declares it on the beat itself
  // (`coverArt: "assets/BEAT COVERR.PNG"`, or an image entry in its exclusive
  // deliverables). That single flag makes the artwork file part of the
  // exclusive hand-over, adds the Cover Art License + retained artist IP to the
  // gate terms and the PDF, and never touches the audio grant. BEAT 0009 is the
  // first drop expected to carry it; a plain beat (and every beat today) simply
  // omits the field.

  // The artwork register. The collection on the home route shows ONLY pieces
  // listed here: every entry is a hand-drawn original, drawn for the record in
  // `beatId`, with its own scan in `src` (`assets/artwork/…`). A record with no
  // entry keeps its beat cover in the archive and is simply absent from the
  // collection — no stand-in photo and no empty placeholder slot. A piece is one
  // of one, so `edition` is always `1 / 1` and
  // `medium` describes the physical drawing; the 2028–2029 print/drop/apparel
  // window is copy in `storefront.js`/`style.css`, not data.
  //
  // The register ships EMPTY: the artwork view stays locked and absent until the
  // first original is uploaded here, and then the gallery, its ARTWORK nav link
  // and the collector focus zoom come up by themselves. Adding a piece is one
  // entry, e.g.
  //   { id: "pink-study-01", title: "PINK STUDY 01", beatId: "white-night",
  //     year: 2026, src: "assets/artwork/pink-study-01.svg",
  //     medium: "INK & MARKER ON PAPER" }
  // (`assets/artwork/pink-study-01.svg` is that sketch, kept on disk unreferenced
  // until it is officially registered).
  window.KYROlll_ARTWORKS = [];

  // `id` is the beat's stable id (the uuid for the original releases, the short
  // store handle for newer catalog entries) and `slug` is the human handle kept
  // for links (`?beat=flesh`); the helpers resolve either. `youtube` is the
  // beat's own video, exposed through `videoFor` for any caller that wants to
  // point at it; no gate step asks for a like or a follow.
  // `loopCredit` names the original loop/sample creator on a collaboration drop
  // (a string, or an array for several). It is optional: a beat without it
  // credits kyrolll alone. The license renders the credit through
  // `KYROlll_HELPERS.creditFor(beat)`, so declaring the collaborator here is the
  // whole edit — the gate terms, the download page and the PDF follow.
  // `deliverables` maps a package to the files the download page hands over:
  // each entry is `{ file, name, label }`, a same-origin `file`, the `name` the
  // browser saves it as and the `label` shown on the download page. The `name`
  // below is the fallback; `downloads.js` re-derives every hand-over from the
  // beat's own metadata as `kyrolll - <BEAT> (<BPM> BPM - <KEY>).<ext>`, so an
  // engineer can read the tempo and key straight off the filename. Only the
  // extension is lowercase, so the file the visitor keeps is still a normal
  // `.mp3`/`.wav`. The license is not listed here — the download page always
  // generates one.

  // New release: GUNNA TYPE BEAT - VVS Motion. Stored oldest-first; the grid
  // sorts newest to front, so it lands at the lead of the catalog.
  window.KYROlll_CATALOG = [
    {
      id: "6c56eda2-df4a-45b0-b9b7-68f8efdbb1af",
      slug: "flesh",
      title: "[FREE 100%] DON TOLIVER TYPE BEAT - FLESH",
      img: "assets/flesh.webp",
      bpm: 130,
      key: "Am",
      preview: "assets/previews/flesh.mp3",
      youtube: "https://www.youtube.com/watch?v=8OhRJQn2YCU",
      deliverables: {
        exclusive: [
          { file: "assets/previews/flesh.mp3", name: "kyrolll - FLESH (130 BPM - AM).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/flesh.wav", name: "kyrolll - FLESH (130 BPM - AM).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/flesh-stems.zip", name: "kyrolll - FLESH (130 BPM - AM) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    {
      id: "5f9bbcab-e010-4efe-b459-9c9182e1d85b",
      slug: "the-flow",
      title: "[FREE 100%] FUTURE TYPE BEAT - THE FLOW",
      img: "assets/the-flow.webp",
      bpm: 124,
      key: "C#m",
      preview: "assets/previews/the-flow.mp3",
      youtube: "https://www.youtube.com/watch?v=aHMCkzw9Wuo",
      releaseAt: "2026-10-19T23:00:00+03:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/the-flow.mp3", name: "kyrolll - THE FLOW (124 BPM - C#M).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/the-flow.wav", name: "kyrolll - THE FLOW (124 BPM - C#M).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/the-flow-stems.zip", name: "kyrolll - THE FLOW (124 BPM - C#M) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    {
      id: "a4acc928-410a-4200-8463-13bd9258058d",
      slug: "green-flesh",
      aliases: ["steam"],
      title: "[FREE 100%] LIL BABY TYPE BEAT - GREEN FLESH",
      img: "assets/steam.webp",
      bpm: 138,
      key: "B",
      preview: "assets/previews/steam.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-10-22T23:00:00+03:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/steam.mp3", name: "kyrolll - GREEN FLESH (138 BPM - B).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/green-flesh.wav", name: "kyrolll - GREEN FLESH (138 BPM - B).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/green-flesh-stems.zip", name: "kyrolll - GREEN FLESH (138 BPM - B) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    {
      id: "squish",
      slug: "squish",
      title: "[FREE 100%] LIL GOTIT TYPE BEAT - SQUISH!",
      shortTitle: "SQUISH!",
      img: "assets/squish.webp",
      bpm: 124,
      key: "FM",
      preview: "assets/previews/squish.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-10-25T23:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/squish.mp3", name: "kyrolll - SQUISH! (124 BPM - FM).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/squish.wav", name: "kyrolll - SQUISH! (124 BPM - FM).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/squish-stems.zip", name: "kyrolll - SQUISH! (124 BPM - FM) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    {
      id: "just-d0-it",
      slug: "just-d0-it",
      title: "[FREE 100%] YEAT TYPE BEAT - JUST D0 IT",
      shortTitle: "JUST D0 IT",
      img: "assets/just-do-it.webp",
      bpm: 135,
      key: "Am",
      preview: "assets/previews/just-do-it.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-10-27T23:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/just-do-it.mp3", name: "kyrolll - JUST D0 IT (135 BPM - AM).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/just-do-it.wav", name: "kyrolll - JUST D0 IT (135 BPM - AM).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/just-do-it-stems.zip", name: "kyrolll - JUST D0 IT (135 BPM - AM) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    {
      id: "adll",
      slug: "adll",
      title: "[FREE 100%] YEAT TYPE BEAT - A.D.L",
      shortTitle: "A.D.L",
      img: "assets/adll.webp",
      bpm: 124,
      key: "C#",
      preview: "assets/previews/adll.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-11-02T19:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/adll.mp3", name: "kyrolll - A.D.L (124 BPM - C#).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/adll.wav", name: "kyrolll - A.D.L (124 BPM - C#).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/adll-stems.zip", name: "kyrolll - A.D.L (124 BPM - C#) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // GUNNA TYPE BEAT - VVS Motion.
    {
      id: "72f9b3e3-7d3a-490e-b8b5-5b1e9d8e3668",
      slug: "gunna-type",
      title: "[FREE 100%] GUNNA TYPE BEAT - VVS MOTION",
      img: "assets/beat-cover.webp",
      bpm: 146,
      key: "Fm",
      preview: "assets/previews/gunna-type.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      // Schedule the drop for today at exactly 22:00 (Israel time).
      releaseAt: "2026-11-07T22:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/gunna-type.mp3", name: "kyrolll - VVS MOTION (146 BPM - FM).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/gunna-type.wav", name: "kyrolll - VVS MOTION (146 BPM - FM).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/gunna-type-stems.zip", name: "kyrolll - VVS MOTION (146 BPM - FM) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // FUTURE TYPE BEAT - WHITE NIGHT.
    {
      id: "white-night",
      slug: "white-night",
      title: "[FREE 100%] FUTURE TYPE BEAT - WHITE NIGHT",
      shortTitle: "WHITE NIGHT",
      img: "assets/white-night.webp",
      bpm: 142,
      key: "A",
      preview: "assets/previews/white-night.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      // Schedule the drop for today at exactly 20:00 (Israel time).
      releaseAt: "2026-11-09T20:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/white-night.mp3", name: "kyrolll - WHITE NIGHT (142 BPM - A).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/white-night.wav", name: "kyrolll - WHITE NIGHT (142 BPM - A).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/white-night-stems.zip", name: "kyrolll - WHITE NIGHT (142 BPM - A) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // BEAT 0009 — original hand-drawn cover art drop.
    {
      id: "beat-0009",
      slug: "beat-0009",
      aliases: ["0009"],
      title: "[FREE 100%] BEAT 0009",
      shortTitle: "BEAT 0009",
      img: "assets/BEAT COVERR.webp",
      coverArt: "assets/BEAT COVERR.PNG",
      bpm: 150,
      key: "C",
      preview: "assets/previews/BEAT 0009.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      // Scheduled drop at 21:00 (Israel time).
      releaseAt: "2026-11-16T21:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/BEAT 0009.mp3", name: "kyrolll - BEAT 0009 (150 BPM - C).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/beat-0009.wav", name: "kyrolll - BEAT 0009 (150 BPM - C).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/beat-0009-stems.zip", name: "kyrolll - BEAT 0009 (150 BPM - C) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // BIGXTHAPLUG TYPE BEAT — TEXAS TAPE, built on WHITEHEAD BROS - LOVE GOES ON.
    // The sampled record is carried by `sampleCredit` only: it is never the
    // beat's title and it is not a producer collaboration (`loopCredit`). The
    // supplied cover is display art only — the beat's `img`, never a `coverArt`
    // hand-over — so the gate delivers the audio, the stems and the license,
    // not the cover image.
    {
      id: "texas-tape",
      slug: "texas-tape",
      // The drop was briefly published under its sample's name; keep that link
      // resolving without making it the title again.
      aliases: ["love-goes-on"],
      title: "[FREE 100%] BIGXTHAPLUG TYPE BEAT - TEXAS TAPE",
      shortTitle: "TEXAS TAPE",
      img: "assets/texas-tape.webp",
      bpm: 119,
      key: "D",
      preview: "assets/previews/love-goes-on.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      // The sample credit is separate from the compulsory producer credit, so
      // the license reads "PROD. kyrolll" and names the source record on its
      // own SAMPLE CREDIT line.
      sampleCredit: "WHITEHEAD BROS - LOVE GOES ON",
      // Scheduled drop tonight at 23:00 (Israel time).
      releaseAt: "2026-11-23T23:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/love-goes-on.mp3", name: "kyrolll - TEXAS TAPE (119 BPM - D).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on.wav", name: "kyrolll - TEXAS TAPE (119 BPM - D).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on-stems.zip", name: "kyrolll - TEXAS TAPE (119 BPM - D) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // NBA YOUNGBOY TYPE BEAT - NO CAP. Melody credit: nickzbeatz.
    {
      id: "no-cap",
      slug: "no-cap",
      title: "[FREE 100%] NBA YOUNGBOY TYPE BEAT - NO CAP",
      shortTitle: "NO CAP",
      img: "assets/no-cap.webp",
      bpm: 100,
      key: "Fm",
      preview: "assets/previews/no-cap.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      loopCredit: "nickzbeatz",
      // Scheduled drop today at 22:00 (Israel time).
      releaseAt: "2026-12-04T22:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "assets/previews/no-cap.mp3", name: "kyrolll - NO CAP (100 BPM - FM).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/KYROIII.-.NO.CAP.100.BPM.-.FM.wav", name: "kyrolll - NO CAP (100 BPM - FM).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/no-cap-stems.zip", name: "kyrolll - NO CAP (100 BPM - FM) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // COCHISE TYPE BEAT - SORY — scheduled drop tonight at 23:00 (Israel time).
    // Heavy WAV/stems stay on the GitHub Release; only the artwork is local.
    {
      id: "cochise-type-beat",
      slug: "cochise-type-beat",
      title: "[FREE 100%] COCHISE TYPE BEAT - SORY",
      shortTitle: "SORY",
      img: "assets/cochise-type-beat.webp",
      bpm: 120,
      key: "C",
      preview: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-12-23T23:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat.mp3", name: "kyrolll - SORY (120 BPM - C).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat.wav", name: "kyrolll - SORY (120 BPM - C).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat-stems.zip", name: "kyrolll - SORY (120 BPM - C) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // BEAT 13 - MASK — scheduled drop at 21:00 (Israel time).
    // Heavy WAV/stems stay on the GitHub Release; only the artwork is local.
    {
      id: "mask",
      slug: "mask",
      title: "[FREE 100%] BEAT 13 - MASK",
      shortTitle: "MASK",
      img: "assets/mask.webp",
      bpm: 126,
      key: "G",
      preview: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2026-12-29T21:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.mp3", name: "kyrolll - MASK (126 BPM - G).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.wav", name: "kyrolll - MASK (126 BPM - G).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask-stems.zip", name: "kyrolll - MASK (126 BPM - G) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    },
    // BEAT 14 - NOT A FOLLOWER. — scheduled drop at 21:00 (Israel time).
    // Heavy WAV/stems stay on the GitHub Release; only the artwork is local.
    {
      id: "not-a-follower",
      slug: "not-a-follower",
      title: "[FREE 100%] BEAT 14 - NOT A FOLLOWER.",
      shortTitle: "NOT A FOLLOWER.",
      img: "assets/not-a-follower.webp",
      bpm: 140,
      key: "C",
      preview: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.mp3",
      youtube: "https://www.youtube.com/@KYROlll00",
      releaseAt: "2027-01-01T21:00:00+02:00",
      deliverables: {
        exclusive: [
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.mp3", name: "kyrolll - NOT A FOLLOWER. (140 BPM - C).mp3", label: "UNTAGGED MP3" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.wav", name: "kyrolll - NOT A FOLLOWER. (140 BPM - C).wav", label: "HIGH-QUALITY WAV" },
          { file: "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower-stems.zip", name: "kyrolll - NOT A FOLLOWER. (140 BPM - C) - TRACKED STEMS.zip", label: "TRACKED STEMS" }
        ]
      }
    }
  ];

  // kyrolll MELTDOWN — MT-201 is a plug-in drop, not a beat. It lives in the
  // unified STUDIO TOOLS catalog alongside kyrolll SOUL, follows the same
  // release/gate model as kyrolll MANAGER, and stays strictly locked until
  // 2026-12-25T00:00:00 in the store's release timezone. The artwork and
  // download files are never exposed before the clock lands.
  window.KYROlll_PLUGIN_DROP = {
    id: "MT-201",
    slug: "meltdown",
    name: "kyrolll MELTDOWN",
    shortName: "MELTDOWN",
    model: "MT-201",
    version: "1.0.0",
    releaseDate: "2026-12-25",
    releaseAt: "2026-12-25T00:00:00",
    releaseTimezone: "Asia/Jerusalem",
    bundleId: "com.kyrolll.meltdown",
    manufacturer: "kyrolll",
    formats: ["AU", "VST3"],
    platforms: ["MACOS UNIVERSAL", "WINDOWS X64"],
    eyebrow: "THERMAL CIRCUIT MELTER.",
    tagline: "HEAT-DRIVEN CIRCUIT MELTER: SAG DROPS PITCH, TRANSIENTS MELT INTO A LIQUID SMEAR, THE CLOCK CORRODES AND A RESONANT CHAR STAGE COLOURS THE SOUND.",
    image: "assets/studio/kyrolll-meltdown-plugin.jpg",
    imageWidth: 1020,
    imageHeight: 1254,
    features: [
      "4X OVERSAMPLED SAG, SMEAR, CORROSION AND CHAR — WARM, LIQUID AND CRITICAL MODES.",
      "THERMAL CORE TEMP PORTHOLE, EMBER VENTS, OVERLOAD SURGE AND TRUE BYPASS.",
      "PLUG-IN STATE SURVIVES SAVE AND RELOAD; 0% MIX IS BIT-EXACT DRY."
    ],
    downloads: [
      {
        key: "meltdown-mac-au",
        platform: "macOS",
        format: "AU",
        osLabel: "MACOS",
        archLabel: "APPLE SILICON + INTEL · AU",
        fileLabel: "ZIP · 8 MB",
        file: "kyrolll-MELTDOWN-1.0.0-macOS-AU.zip",
        url: "assets/releases/meltdown/kyrolll-MELTDOWN-1.0.0-macOS-AU.zip",
        size: 7916650
      },
      {
        key: "meltdown-mac-vst3",
        platform: "macOS",
        format: "VST3",
        osLabel: "MACOS",
        archLabel: "APPLE SILICON + INTEL · VST3",
        fileLabel: "ZIP · 8 MB",
        file: "kyrolll-MELTDOWN-1.0.0-macOS-VST3.zip",
        url: "assets/releases/meltdown/kyrolll-MELTDOWN-1.0.0-macOS-VST3.zip",
        size: 8108285
      }
    ]
  };

  // ---------------------------------------------------------- release clock
  // A beat may carry `releaseAt` (an ISO timestamp with its own offset). Until
  // that instant it is a *scheduled drop*: the store paints it with a live
  // countdown pill (no clock hour — just the ticking HH:MM:SS, so the label is
  // timezone-proof) and, on its own page, an inert LOCKED control; it flips to
  // the full player the second the clock reaches zero — in page, no reload.
  // The clock accepts an override so a test (or a preview link) can stand at any
  // moment without waiting: set `window.KYROlll_NOW` to an ISO string or an epoch
  // before this file loads, or append `?now=<iso|epoch>` to the URL. The override
  // is read once, as a fixed instant, and then advances with real time — so a
  // countdown genuinely counts down instead of freezing.
  const DEFAULT_RELEASE_TIMEZONE = "Asia/Jerusalem";
  function queryParam(name) {
    if (typeof location === "undefined" || !location.search) return "";
    try {
      if (typeof URLSearchParams !== "undefined") {
        return new URLSearchParams(location.search).get(name) || "";
      }
    } catch (error) { /* fall through to the manual parse */ }
    const match = new RegExp("[?&]" + name + "=([^&]*)").exec(location.search);
    if (!match) return "";
    try { return decodeURIComponent(match[1].replace(/\+/g, " ")); } catch (error) { return match[1]; }
  }
  function releaseTimezoneFor(beat) {
    let tz = queryParam("tz").trim();
    if (!tz && typeof window !== "undefined") {
      tz = String(window.KYROlll_RELEASE_TIMEZONE || window.KYROlll_TIMEZONE || "").trim();
    }
    if (!tz && beat && typeof beat.releaseTimezone === "string") tz = beat.releaseTimezone.trim();
    return tz || DEFAULT_RELEASE_TIMEZONE;
  }
  function naiveIsoParts(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(text);
    if (!match) return null;
    return {
      year: Number(match[1]), month: Number(match[2]), day: Number(match[3]),
      hour: Number(match[4]), minute: Number(match[5]),
      second: match[6] ? Number(match[6]) : 0,
      ms: match[7] ? Number((match[7] + "00").slice(0, 3)) : 0
    };
  }
  function zonedTimeToEpoch(parts, timeZone) {
    const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, parts.ms);
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    });
    const offsetAt = (utcMs) => {
      const values = {};
      formatter.formatToParts(new Date(utcMs)).forEach((part) => {
        if (part.type !== "literal") values[part.type] = Number(part.value);
      });
      const asUtc = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second);
      return asUtc - utcMs;
    };
    let guess = target - offsetAt(target);
    const corrected = target - offsetAt(guess);
    if (corrected !== guess) guess = target - offsetAt(corrected);
    return guess;
  }
  function parseWhen(value, timeZone) {
    if (value == null || value === "") return null;
    const text = String(value).trim();
    const asNumber = typeof value === "number" ? value : (/^-?\d+$/.test(text) ? Number(text) : NaN);
    if (Number.isFinite(asNumber)) return asNumber;
    const parts = naiveIsoParts(text);
    if (parts && timeZone) {
      try {
        const zoned = zonedTimeToEpoch(parts, timeZone);
        if (Number.isFinite(zoned)) return zoned;
      } catch (error) { /* fall back to the platform parser */ }
    }
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : null;
  }
  const CLOCK_OFFSET = (function () {
    let override = null;
    if (typeof window !== "undefined") override = parseWhen(window.KYROlll_NOW, releaseTimezoneFor(null));
    if (override == null) override = parseWhen(queryParam("now"), releaseTimezoneFor(null));
    return override == null ? 0 : override - Date.now();
  })();
  function timeNow() { return Date.now() + CLOCK_OFFSET; }
  /* The release instant is the only key to a scheduled drop. There is no
     client-side preview-unlock bypass: a drop opens exactly when its clock
     lands. `?now=` / `window.KYROlll_NOW` remains the deterministic test clock. */
  function releaseAtMs(beat) {
    return parseWhen(beat && beat.releaseAt, releaseTimezoneFor(beat));
  }
  // True when the beat has no schedule or its instant has passed.
  function isReleased(beat, when) {
    const at = releaseAtMs(beat);
    if (at == null) return true;
    const now = Number.isFinite(when) ? Number(when) : timeNow();
    return now >= at;
  }
  function msUntilRelease(beat, when) {
    const at = releaseAtMs(beat);
    if (at == null) return 0;
    const now = Number.isFinite(when) ? Number(when) : timeNow();
    return Math.max(0, at - now);
  }
  // HH:MM:SS, the countdown the badge ticks every second.
  function formatCountdown(ms) {
    const total = Math.max(0, Math.floor(Number(ms) / 1000));
    const pad = (n) => ("0" + n).slice(-2);
    return pad(Math.floor(total / 3600)) + ":" + pad(Math.floor((total % 3600) / 60)) + ":" + pad(total % 60);
  }
  function releaseLabel(beat) {
    if (!beat || releaseAtMs(beat) == null) return "";
    return beat.releaseLabel || "DROPPING SOON";
  }

  // ------------------------------------------------------- exclusive rights
  // A beat has exactly one exclusive license to give. The moment that package
  // is signed for, the beat is claimed: it leaves the free market, its public
  // preview and every lease are retired, and every page of the store paints the
  // secured status instead of a button.
  //
  // The claim is GLOBAL. A browser publishes it to the store's claim bus (a
  // public ntfy topic); every open page subscribes to that bus, and a scheduled
  // GitHub Action merges the bus into `data/exclusive-claims.json`, the shared
  // seed every page fetches. localStorage is now only a cache plus an outbox
  // for claims made while offline — not the source of truth. `generation` is
  // the reset signal: bumping it retires every older claim and every older bus
  // message at once.
  //
  // The files are still public static assets, so this is a storefront record,
  // not server-side access control: it prevents duplicate claims and keeps the
  // whole store honest in the UI, but it cannot stop someone from fetching a
  // file directly.
  const EXCLUSIVE_LOCK_LABEL = "[CLAIMED / SOLD OUT]";
  const EXCLUSIVE_OWNED_LABEL = "[OWNED / YOURS]";
  const EXCLUSIVE_LOCK_NOTE = "THIS BEAT HAS BEEN SECURED WITH EXCLUSIVE RIGHTS AND ARCHIVED FROM PUBLIC RELEASE.";
  const EXCLUSIVE_OWNED_NOTE = "YOU HOLD THE EXCLUSIVE RIGHTS TO THIS BEAT. IT IS ARCHIVED FROM PUBLIC RELEASE AND CANNOT BE CLAIMED AGAIN.";
  const EXCLUSIVE_LOCK_BUTTON = "SOLD OUT";
  const EXCLUSIVE_OWNED_BUTTON = "OWNED / YOURS";
  const EXCLUSIVE_CLAIMS_KEY = "kyrolll_exclusive_claims";
  const EXCLUSIVE_CLAIMS_VERSION = 2;
  const EXCLUSIVE_CLAIMS_SEED = "data/exclusive-claims.json";
  const EXCLUSIVE_BUS_ORIGIN = "https://ntfy.sh";
  const EXCLUSIVE_BUS_FALLBACK_TOPIC = "kyroiii-claims-6f2a9d4c8b1e7f30";
  const EXCLUSIVE_POLL_MS = 20000;
  const EXCLUSIVE_SEED_MS = 300000;

  /* There is no per-beat exemption from the register. Every release — a launch
     day test beat as much as a brand-new drop — claims exactly once, is painted
     as claimed afterwards and is refused by every later gate, so the lock can
     never be skipped because of a beat's state or type. A test beat is reopened
     the same way every other beat is: the GitHub Action's `reset` input bumps
     the shared generation. */

  /* The live bus is off on a local preview by default, so the Playwright suite
     never publishes test claims into the real store. Add `?globalsync=1` (or
     set `window.KYROlll_EXCLUSIVE_SYNC = { enabled: true, topic: "..." }`)
     before catalog.js loads to exercise it locally. */
  function exclusiveSyncSettings() {
    const configured = window.KYROlll_EXCLUSIVE_SYNC || {};
    const loc = window.location || {};
    const search = typeof loc.search === "string" ? loc.search : "";
    const host = typeof loc.hostname === "string" ? loc.hostname : "";
    const protocol = typeof loc.protocol === "string" ? loc.protocol : "";
    const forced = configured.enabled === true || window.KYROlll_EXCLUSIVE_SYNC_FORCE === true ||
      /(?:^|[?&])globalsync=1(?:&|$)/.test(search);
    const local = !host || host === "localhost" || host === "127.0.0.1" || host === "::1" || protocol === "file:";
    const topicMatch = /[?&]claimstopic=([^&]+)/.exec(search);
    const explicitTopic = configured.topic || (topicMatch ? decodeURIComponent(topicMatch[1]) : "");
    return {
      enabled: configured.enabled === false ? false : (forced || !local),
      seed: configured.seed || EXCLUSIVE_CLAIMS_SEED,
      bus: String(configured.bus || EXCLUSIVE_BUS_ORIGIN).replace(/\/+$/, ""),
      topic: explicitTopic || EXCLUSIVE_BUS_FALLBACK_TOPIC,
      configuredTopic: explicitTopic || "",
      pollMs: Math.max(5000, Number(configured.pollMs) || EXCLUSIVE_POLL_MS),
      seedMs: Math.max(60000, Number(configured.seedMs) || EXCLUSIVE_SEED_MS)
    };
  }

  const exclusiveSync = exclusiveSyncSettings();
  const exclusiveBus = {
    seed: exclusiveSync.seed,
    bus: exclusiveSync.bus,
    topic: exclusiveSync.topic,
    configuredTopic: exclusiveSync.configuredTopic,
    source: null,
    cursor: 0,
    seen: {},
    seenCount: 0,
    seeded: false,
    syncing: null,
    flushing: null,
    pollTimer: 0,
    seedTimer: 0
  };

  /* A claim check must never hold a gate open on a slow or unreachable bus, so
     every network call is bounded. The caller always falls back to the last
     known state. */
  function exclusiveFetch(url, options, ms) {
    if (typeof window.fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
    if (typeof window.AbortController !== "function" || typeof window.setTimeout !== "function") {
      return window.fetch(url, options);
    }
    const controller = new window.AbortController();
    const timer = window.setTimeout(() => {
      try { controller.abort(); } catch (err) { /* ignore */ }
    }, Math.max(500, Number(ms) || 5000));
    const request = Object.assign({}, options, { signal: controller.signal });
    const done = () => {
      try { window.clearTimeout(timer); } catch (err) { /* ignore */ }
    };
    return window.fetch(url, request).then((response) => { done(); return response; }, (err) => { done(); throw err; });
  }

  /* localStorage can be unavailable (private mode, a locked-down browser, a
     file:// page), so every read and write is defensive: if it fails the store
     still works from the in-memory catalog and the live bus. */
  function exclusiveStorage() {
    try {
      return window.localStorage || null;
    } catch (err) {
      return null;
    }
  }
  function mintToken(prefix, bytes) {
    const buffer = new Uint8Array(bytes);
    try {
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buffer);
    } catch (err) { /* fall through to the non-crypto seed */ }
    let token = "";
    for (let i = 0; i < buffer.length; i += 1) {
      // Math.random is enough for an ownership marker; this is never a
      // security boundary, only a way to recognise the same browser.
      const byte = buffer[i] || Math.floor(Math.random() * 256);
      token += ("0" + byte.toString(16)).slice(-2);
    }
    return prefix + token;
  }
  function mintBuyerId() { return mintToken("buyer-", 16); }
  function mintClaimNonce() { return mintToken("claim-", 8); }

  function parseClaimRecord(record) {
    if (!record || typeof record !== "object") return null;
    if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;
    return {
      at: record.at,
      ownerId: typeof record.ownerId === "string" ? record.ownerId : "",
      msgId: typeof record.msgId === "string" ? record.msgId : "",
      nonce: typeof record.nonce === "string" ? record.nonce : ""
    };
  }
  function parseExclusiveClaims(raw) {
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object" || data.version !== EXCLUSIVE_CLAIMS_VERSION) return null;
      if (!data.claims || typeof data.claims !== "object" || Array.isArray(data.claims)) return null;
      const claims = {};
      Object.keys(data.claims).forEach((id) => {
        const record = parseClaimRecord(data.claims[id]);
        if (record) claims[id] = record;
      });
      const outbox = Array.isArray(data.outbox) ? data.outbox.map((item) => {
        if (!item || typeof item.beatId !== "string") return null;
        const record = parseClaimRecord(item);
        return record ? {
          beatId: item.beatId,
          at: record.at,
          ownerId: record.ownerId,
          nonce: record.nonce,
          generation: typeof item.generation === "string" ? item.generation : ""
        } : null;
      }).filter(Boolean) : [];
      return {
        version: EXCLUSIVE_CLAIMS_VERSION,
        generation: typeof data.generation === "string" ? data.generation : "",
        buyerId: typeof data.buyerId === "string" ? data.buyerId : "",
        claims: claims,
        outbox: outbox
      };
    } catch (err) {
      return null;
    }
  }
  function readExclusiveClaims() {
    const storage = exclusiveStorage();
    if (!storage) return null;
    let raw = null;
    try {
      raw = storage.getItem(EXCLUSIVE_CLAIMS_KEY);
    } catch (err) {
      return null;
    }
    if (!raw) return null;
    const parsed = parseExclusiveClaims(raw);
    /* A version-1 register is the old local-only test state. It is retired so
       the freshly opened global register starts clean. */
    if (!parsed) {
      try { storage.removeItem(EXCLUSIVE_CLAIMS_KEY); } catch (err) { /* ignore */ }
    }
    return parsed;
  }
  let exclusiveClaims = readExclusiveClaims() || {
    version: EXCLUSIVE_CLAIMS_VERSION,
    generation: "",
    buyerId: "",
    claims: {},
    outbox: []
  };
  if (!exclusiveClaims.buyerId) exclusiveClaims.buyerId = mintBuyerId();
  function saveExclusiveClaims() {
    const storage = exclusiveStorage();
    if (!storage) return false;
    try {
      storage.setItem(EXCLUSIVE_CLAIMS_KEY, JSON.stringify(exclusiveClaims));
      return true;
    } catch (err) {
      return false;
    }
  }

  /* A claim shipped in `catalog.js` (rights sold outside the store) is honoured
     as a public sale — never as this browser's purchase. */
  const shippedExclusiveClaims = {};
  window.KYROlll_CATALOG.forEach((beat) => {
    if (beat && beat.exclusiveLocked) shippedExclusiveClaims[beat.id] = true;
  });
  function projectExclusiveClaims() {
    window.KYROlll_CATALOG.forEach((beat) => {
      if (!beat) return;
      const record = exclusiveClaims.claims[beat.id];
      if (record) {
        beat.exclusiveLocked = true;
        beat.exclusiveLockedAt = record.at;
        beat.exclusiveOwned = !!record.ownerId && record.ownerId === exclusiveClaims.buyerId;
        return;
      }
      if (shippedExclusiveClaims[beat.id]) {
        beat.exclusiveLocked = true;
        beat.exclusiveOwned = false;
        return;
      }
      delete beat.exclusiveLocked;
      delete beat.exclusiveLockedAt;
      delete beat.exclusiveOwned;
    });
  }
  projectExclusiveClaims();

  function announceExclusiveClaims() {
    if (typeof window.dispatchEvent !== "function" || typeof window.CustomEvent !== "function") return;
    window.dispatchEvent(new window.CustomEvent("kyrolll:exclusive-claims", {
      detail: { claims: Object.keys(exclusiveClaims.claims) }
    }));
  }
  function announceExclusiveClaim(beat) {
    if (typeof window.dispatchEvent !== "function" || typeof window.CustomEvent !== "function") return;
    window.dispatchEvent(new window.CustomEvent("kyrolll:exclusive-locked", {
      detail: { beatId: beat.id, slug: beat.slug, owned: !!beat.exclusiveOwned }
    }));
  }

  /* Earliest claim wins. `at` is the bus server time for a synced claim and the
     client's clock only while it is still in the outbox; the message id breaks
     a same-second tie deterministically. */
  function earlierClaim(candidate, current) {
    if (!current) return true;
    const a = Date.parse(candidate.at) || 0;
    const b = Date.parse(current.at) || 0;
    if (a !== b) return a < b;
    return String(candidate.msgId || candidate.nonce || "") < String(current.msgId || current.nonce || "");
  }
  function mergeExclusiveClaims(records, opts) {
    let changed = false;
    Object.keys(records || {}).forEach((id) => {
      const record = parseClaimRecord(records[id]);
      if (!record) return;
      const beat = window.KYROlll_HELPERS && window.KYROlll_HELPERS.beatById ? window.KYROlll_HELPERS.beatById(id) : null;
      if (!beat) return;
      const current = exclusiveClaims.claims[beat.id];
      if (earlierClaim(record, current)) {
        exclusiveClaims.claims[beat.id] = record;
        changed = true;
      }
    });
    if (changed) {
      saveExclusiveClaims();
      projectExclusiveClaims();
      if (!(opts && opts.silent)) announceExclusiveClaims();
    }
    return changed;
  }
  function applyExclusiveSeed(data) {
    if (!data || data.version !== EXCLUSIVE_CLAIMS_VERSION) return false;
    if (data.topic && !exclusiveBus.configuredTopic && String(data.topic) !== exclusiveBus.topic) {
      exclusiveBus.topic = String(data.topic);
      if (exclusiveBus.source) connectExclusiveBus();
    }
    /* The seed's cursor is the last bus message it has already folded in. Adopt
       it so a fresh client only polls for newer claims and can never replay an
       older message that the seed — or a store-wide reset — has retired. */
    const seedCursor = Number(data.cursor);
    if (Number.isFinite(seedCursor) && seedCursor > exclusiveBus.cursor) {
      exclusiveBus.cursor = seedCursor;
    }
    const generation = typeof data.generation === "string" ? data.generation : "";
    let reset = false;
    if (generation && generation !== exclusiveClaims.generation) {
      exclusiveClaims.generation = generation;
      exclusiveClaims.claims = {};
      exclusiveClaims.outbox = [];
      reset = true;
    }
    const merged = mergeExclusiveClaims(data.claims, { silent: true });
    if (reset || merged) {
      saveExclusiveClaims();
      projectExclusiveClaims();
      announceExclusiveClaims();
      return true;
    }
    return false;
  }
  function handleBusEvent(event) {
    if (!event || event.event !== "message" || typeof event.message !== "string") return false;
    const id = typeof event.id === "string" ? event.id : "";
    if (id && exclusiveBus.seen[id]) return false;
    if (id) {
      exclusiveBus.seen[id] = true;
      exclusiveBus.seenCount += 1;
      if (exclusiveBus.seenCount > 4000) {
        exclusiveBus.seen = {};
        exclusiveBus.seenCount = 0;
      }
    }
    if (Number.isFinite(event.time) && event.time > exclusiveBus.cursor) exclusiveBus.cursor = event.time;
    let body;
    try { body = JSON.parse(event.message); } catch (err) { return false; }
    if (!body || body.type !== "claim") return false;
    /* Generation is compared strictly: a claim from before the last store-wide
       reset can never reopen a retired beat, and a client that has not loaded
       the seed yet cannot publish a generation-less claim into the register. */
    if (String(body.generation || "") !== String(exclusiveClaims.generation || "")) return false;
    if (typeof body.beatId !== "string") return false;
    const beat = window.KYROlll_HELPERS && window.KYROlll_HELPERS.beatById ? window.KYROlll_HELPERS.beatById(body.beatId) : null;
    if (!beat) return false;
    return mergeExclusiveClaims({
      [beat.id]: {
        at: new Date((Number.isFinite(event.time) ? event.time : Date.now() / 1000) * 1000).toISOString(),
        ownerId: typeof body.ownerId === "string" ? body.ownerId : "",
        msgId: id,
        nonce: typeof body.nonce === "string" ? body.nonce : ""
      }
    });
  }
  function applyBusLines(text) {
    let changed = false;
    String(text || "").split("\n").forEach((line) => {
      if (!line.trim()) return;
      let event;
      try { event = JSON.parse(line); } catch (err) { return; }
      if (handleBusEvent(event)) changed = true;
    });
    return changed;
  }
  /* A claim made offline waits here and is published on the next connection.
     The bus normalises the timestamp to its own clock, so a client with a
     skewed clock cannot jump ahead of an earlier claim. */
  function flushExclusiveOutbox() {
    if (!exclusiveSync.enabled || !exclusiveBus.topic || !exclusiveClaims.outbox.length ||
        typeof window.fetch !== "function") return Promise.resolve();
    if (exclusiveBus.flushing) return exclusiveBus.flushing;
    const pending = exclusiveClaims.outbox.slice();
    const completed = {};
    const run = pending.reduce((chain, item) => chain.then(() => {
      const current = exclusiveClaims.claims[item.beatId];
      if (!current || current.nonce !== item.nonce) {
        completed[item.nonce] = true;
        return null;
      }
      return exclusiveFetch(exclusiveBus.bus + "/" + encodeURIComponent(exclusiveBus.topic), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          type: "claim",
          beatId: item.beatId,
          at: item.at,
          ownerId: item.ownerId,
          nonce: item.nonce,
          generation: item.generation || exclusiveClaims.generation
        })
      }, 6000).then((response) => {
        if (!response.ok) throw new Error("claim publish failed");
        return response.json().catch(() => null).then((info) => {
          completed[item.nonce] = true;
          if (info && info.id) {
            const live = exclusiveClaims.claims[item.beatId];
            if (live && live.nonce === item.nonce) {
              live.msgId = String(info.id);
              if (info.time) live.at = new Date(info.time * 1000).toISOString();
              saveExclusiveClaims();
              projectExclusiveClaims();
            }
          }
        });
      });
    }).catch(() => null), Promise.resolve());
    exclusiveBus.flushing = run.then(() => {
      exclusiveClaims.outbox = exclusiveClaims.outbox.filter((item) => !completed[item.nonce]);
      saveExclusiveClaims();
    }).finally(() => { exclusiveBus.flushing = null; });
    return exclusiveBus.flushing;
  }
  function syncExclusiveClaims(options) {
    if (!exclusiveSync.enabled || typeof window.fetch !== "function") {
      return Promise.resolve({ ok: false, disabled: true });
    }
    if (exclusiveBus.syncing && !(options && options.force)) return exclusiveBus.syncing;
    /* The seed is applied FIRST: it carries the current generation, and the bus
       messages are filtered against that generation. Reading both in parallel
       let a first-time visitor drop a live claim because their generation was
       still empty when the message arrived. */
    /* A `bus`-only pass is the claim's post-publish confirmation: the seed was
       already applied by the pass that opened the gate, and the point is to see
       a competing claim on the topic as soon as it exists. */
    const seedRun = options && options.bus ? Promise.resolve(true) :
      exclusiveFetch(exclusiveSync.seed + "?v=" + Date.now(), {
        cache: "no-store",
        headers: { Accept: "application/json" }
      }, 5000).then((response) => response.ok ? response.json() : null).then((data) => {
        if (data) {
          applyExclusiveSeed(data);
          exclusiveBus.seeded = true;
        }
        return !!data;
      }).catch(() => false);
    const run = seedRun.then((seedOk) => {
      const busRun = exclusiveBus.topic ? exclusiveFetch(
        exclusiveBus.bus + "/" + encodeURIComponent(exclusiveBus.topic) + "/json?poll=1&since=" +
          (exclusiveBus.cursor > 0 ? String(exclusiveBus.cursor) : "all"),
        { cache: "no-store", headers: { Accept: "application/json" } },
        5000
      ).then((response) => response.ok ? response.text() : "").then((text) => {
        applyBusLines(text);
        return !!text;
      }).catch(() => false) : Promise.resolve(false);
      return busRun.then((busOk) => {
        flushExclusiveOutbox();
        return { ok: seedOk || busOk, seed: seedOk, bus: busOk };
      });
    });
    exclusiveBus.syncing = run.finally(() => { exclusiveBus.syncing = null; });
    return exclusiveBus.syncing;
  }
  function connectExclusiveBus() {
    if (!exclusiveBus.topic || typeof window.EventSource !== "function") return;
    if (exclusiveBus.source) {
      try { exclusiveBus.source.close(); } catch (err) { /* ignore */ }
    }
    const since = exclusiveBus.cursor > 0 ? String(exclusiveBus.cursor) : "1h";
    const source = new window.EventSource(
      exclusiveBus.bus + "/" + encodeURIComponent(exclusiveBus.topic) + "/sse?since=" + since
    );
    exclusiveBus.source = source;
    source.addEventListener("message", (event) => {
      try { handleBusEvent(JSON.parse(event.data)); } catch (err) { /* ignore */ }
    });
  }
  function startExclusiveSync() {
    if (!exclusiveSync.enabled) return;
    exclusiveBus.topic = exclusiveSync.topic || EXCLUSIVE_BUS_FALLBACK_TOPIC;
    syncExclusiveClaims({ force: true }).then(() => connectExclusiveBus());
    if (typeof window.setInterval === "function") {
      exclusiveBus.pollTimer = window.setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState !== "hidden") syncExclusiveClaims();
      }, exclusiveSync.pollMs);
      exclusiveBus.seedTimer = window.setInterval(() => syncExclusiveClaims({ force: true }), exclusiveSync.seedMs);
    }
    if (typeof window.addEventListener === "function") {
      window.addEventListener("visibilitychange", () => {
        if (typeof document !== "undefined" && document.visibilityState === "visible") {
          syncExclusiveClaims({ force: true }).then(() => {
            if (!exclusiveBus.source || exclusiveBus.source.readyState === 2) connectExclusiveBus();
          });
        }
      });
    }
  }

  function isExclusiveLocked(beatId) {
    const beat = window.KYROlll_HELPERS.beatById(beatId);
    return !!(beat && beat.exclusiveLocked);
  }
  function isExclusiveOwned(beatId) {
    const beat = window.KYROlll_HELPERS.beatById(beatId);
    return !!(beat && beat.exclusiveLocked && beat.exclusiveOwned);
  }
  function exclusiveClaim(beatId) {
    const beat = window.KYROlll_HELPERS.beatById(beatId);
    if (!beat) return null;
    const record = exclusiveClaims.claims[beat.id];
    if (record) {
      return {
        at: record.at,
        owned: !!record.ownerId && record.ownerId === exclusiveClaims.buyerId,
        msgId: record.msgId || ""
      };
    }
    return beat.exclusiveLocked ? { at: beat.exclusiveLockedAt || "", owned: false } : null;
  }
  function lockExclusive(beatId, meta) {
    const beat = window.KYROlll_HELPERS.beatById(beatId);
    if (!beat) return false;
    if (beat.exclusiveLocked || exclusiveClaims.claims[beat.id]) return false;
    const ownerId = (meta && meta.ownerId) || exclusiveClaims.buyerId;
    const at = new Date(timeNow()).toISOString();
    const nonce = mintClaimNonce();
    const record = { at: at, ownerId: ownerId, msgId: "", nonce: nonce };
    exclusiveClaims.claims[beat.id] = record;
    exclusiveClaims.outbox.push({
      beatId: beat.id,
      at: at,
      ownerId: ownerId,
      nonce: nonce,
      generation: exclusiveClaims.generation
    });
    beat.exclusiveLocked = true;
    beat.exclusiveLockedAt = at;
    beat.exclusiveOwned = ownerId === exclusiveClaims.buyerId;
    saveExclusiveClaims();
    announceExclusiveClaim(beat);
    flushExclusiveOutbox();
    return true;
  }
  /* The claim a gate actually makes. `lockExclusive` is the local, synchronous
     write — two tabs of one browser can never both pass it — and this wrapper is
     the cross-device hand-off: it applies the shared register first, publishes
     the claim to the bus, then reads the bus once more to confirm no earlier
     claim for the beat landed meanwhile. The server's clock decides, so the
     later claimant is refused before a second exclusive license is issued, and
     the register's projection repaints their record as CLAIMED / SOLD OUT.

     Every network step is bounded, and a bus that cannot be reached never
     blocks a claim: it stays recorded locally (and in the outbox) and is
     published on the next successful sync. */
  const CLAIM_CONFIRM_MS = 260;
  function claimExclusive(beatId) {
    const beat = window.KYROlll_HELPERS.beatById(beatId);
    if (!beat) return Promise.resolve(false);
    const online = exclusiveSync.enabled && typeof window.fetch === "function";
    const preflight = online && !exclusiveBus.seeded
      ? syncExclusiveClaims({ force: true })
      : Promise.resolve(null);
    const settle = () => new Promise((resolve) => {
      if (typeof window.setTimeout !== "function") { resolve(); return; }
      window.setTimeout(resolve, CLAIM_CONFIRM_MS);
    });
    return Promise.resolve(preflight).catch(() => null).then(() => {
      if (isExclusiveLocked(beat.id)) return false;
      if (!lockExclusive(beat.id)) return false;
      if (!online) return true;
      return Promise.resolve(flushExclusiveOutbox())
        .then(settle)
        .then(() => syncExclusiveClaims({ force: true, bus: true }))
        .then(() => isExclusiveOwned(beat.id), () => isExclusiveOwned(beat.id));
    });
  }
  /* There is deliberately no client-side unlock path: a claim can only be
     released store-wide by the GitHub Action's `reset` input, which bumps the
     shared generation. No browser-callable helper reopens or unclaims a beat. */
  /* Another tab is the source of truth when it writes the claims record. The
     live catalog is re-projected and the store repaints, so a claim made in one
     tab retires the beat in every other tab without a reload. */
  if (typeof window.addEventListener === "function") {
    window.addEventListener("storage", (event) => {
      if (!event || event.key !== EXCLUSIVE_CLAIMS_KEY) return;
      const next = event.newValue ? parseExclusiveClaims(event.newValue) : {
        version: EXCLUSIVE_CLAIMS_VERSION,
        generation: exclusiveClaims.generation,
        buyerId: exclusiveClaims.buyerId,
        claims: {},
        outbox: []
      };
      if (!next) return;
      if (!next.buyerId) next.buyerId = exclusiveClaims.buyerId;
      exclusiveClaims = next;
      projectExclusiveClaims();
      announceExclusiveClaims();
    });
  }
  window.KYROlll_EXCLUSIVE_LOCK = {
    label: EXCLUSIVE_LOCK_LABEL,
    ownedLabel: EXCLUSIVE_OWNED_LABEL,
    note: EXCLUSIVE_LOCK_NOTE,
    ownedNote: EXCLUSIVE_OWNED_NOTE,
    button: EXCLUSIVE_LOCK_BUTTON,
    ownedButton: EXCLUSIVE_OWNED_BUTTON,
    storageKey: EXCLUSIVE_CLAIMS_KEY,
    seed: EXCLUSIVE_CLAIMS_SEED,
    topic: EXCLUSIVE_BUS_FALLBACK_TOPIC
  };

  const COVER_ART_FIELDS = ["coverArt", "cover_art", "originalArtwork", "original_artwork",
    "coverArtFile", "cover_art_file", "artworkFile", "coverArtwork", "originalCoverArt",
    "cover", "art", "coverArtPath", "cover_art_path"];
  function coverArtName(file) {
    const path = String(file == null ? "" : file).trim();
    if (!path) return "";
    const parts = path.split(/[\\/]/);
    return parts[parts.length - 1] || path;
  }
  function isCoverArtItem(item) {
    if (!item || typeof item !== "object") return false;
    const file = String(item.file || "").trim();
    const label = String(item.label || "").trim();
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(file)) return true;
    return /cover\s*art/i.test(label);
  }
  function coverArtFor(beat) {
    if (!beat || typeof beat !== "object") return null;
    for (let i = 0; i < COVER_ART_FIELDS.length; i += 1) {
      const value = beat[COVER_ART_FIELDS[i]];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (value && typeof value === "object" && typeof value.file === "string" && value.file.trim()) {
        return value.file.trim();
      }
      if (value === true) return beat.img || null;
    }
    const deliverables = beat.deliverables || {};
    const keys = Object.keys(deliverables);
    for (let i = 0; i < keys.length; i += 1) {
      const list = deliverables[keys[i]];
      if (!Array.isArray(list)) continue;
      for (let j = 0; j < list.length; j += 1) {
        if (isCoverArtItem(list[j]) && list[j].file) return String(list[j].file).trim();
      }
    }
    return null;
  }

  /* The one producer-credit renderer. A listed beat has no `loopCredit`, so it
     reads `PROD. kyrolll`; a collaboration drop carries the original loop or
     sample creator (a string or an array) and reads `PROD. kyrolll X NAME`. */
  function producerCredit(beat) {
    const config = window.KYROlll_CREDIT || {};
    const producer = config.producer || "kyrolll";
    const raw = beat && beat.loopCredit;
    const creators = (Array.isArray(raw) ? raw : [raw])
      .map((name) => (typeof name === "string" ? name.trim() : ""))
      .filter(Boolean);
    return (config.prefix || "PROD. ") + producer +
      (creators.length ? (config.join || " X ") + creators.join(config.join || " X ") : "");
  }

  /* ------------------------------------------- calendar reminders (.ics)
     One generator for every dated item: beats and the MT-201 plug-in drop.
     It is pure string building (no DOM), uses the same release clock and
     timezone helpers as the storefront lock, and never includes download
     paths, artwork, formats or any asset URL — only the public store page. */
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
  function icsFold(line) {
    const text = String(line == null ? "" : line);
    if (text.length <= 74) return text;
    const parts = [];
    let rest = text;
    while (rest.length > 74) {
      parts.push(rest.slice(0, 74));
      rest = " " + rest.slice(74);
    }
    if (rest) parts.push(rest);
    return parts.join("\r\n");
  }
  function cleanCalendarTitle(value) {
    return String(value == null ? "" : value)
      .replace(/^\s*(?:\[[^\]]*\]\s*)+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
  }
  function calendarWhenLabel(item, timeZone) {
    const raw = String(item && item.releaseAt || "").trim();
    const at = releaseAtMs(item);
    if (at == null) return "";
    try {
      const parts = {};
      new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(new Date(at)).forEach((part) => {
        if (part.type !== "literal") parts[part.type] = part.value;
      });
      if (parts.year && parts.month && parts.day) {
        return parts.year + "-" + parts.month + "-" + parts.day + " " +
          (parts.hour || "00") + ":" + (parts.minute || "00") + " " + timeZone;
      }
    } catch (error) { /* fall back to the raw release string */ }
    return raw ? raw + " " + timeZone : timeZone;
  }
  function calendarFor(item, options) {
    if (!item || typeof item !== "object") return null;
    const opts = options || {};
    const drop = window.KYROlll_PLUGIN_DROP && item === window.KYROlll_PLUGIN_DROP;
    const isDrop = opts.kind === "drop" || drop || !!item.bundleId || !!item.model;
    const start = opts.startMs != null ? Number(opts.startMs) : releaseAtMs(item);
    if (!Number.isFinite(start)) return null;
    const timeZone = opts.timezone || releaseTimezoneFor(item);
    const id = String(isDrop ? (item.id || item.model || "MT-201") : (item.id || item.slug || "beat")).trim();
    const slug = String(item.slug || item.id || id).trim().toLowerCase();
    const end = start + (Number(opts.durationMinutes) > 0 ? Number(opts.durationMinutes) : 30) * 60 * 1000;
    const url = isDrop
      ? "https://www.kyrolll.store/?view=tools"
      : "https://www.kyrolll.store/?focus=" + encodeURIComponent(String(item.slug || item.id || id));
    let title;
    if (isDrop) {
      const rawName = cleanCalendarTitle(item.shortName || item.name || "MELTDOWN").replace(/^KYROLLL\s+/, "");
      title = rawName + " (" + id + ") — RELEASE REMINDER";
    } else {
      title = cleanCalendarTitle(item.title || item.slug || item.id || "BEAT") + " — RELEASE REMINDER";
    }
    const when = calendarWhenLabel(item, timeZone);
    const filesafe = isDrop ? id : slug;
    const filename = isDrop
      ? "kyrolll-" + filesafe + "-release-pass.ics"
      : "kyrolll-" + filesafe + "-reminder.ics";
    const description = "RELEASE REMINDER // " + id + (when ? " // " + when : "") +
      " // OPEN THE STORE: " + url;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//kyrolll//STORE REMINDERS//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-TIMEZONE:" + timeZone,
      "BEGIN:VEVENT",
      "UID:" + slug + "-" + id.toLowerCase() + ".reminder@kyrolll.store",
      "DTSTAMP:" + icsStamp(Date.now()),
      "DTSTART:" + icsStamp(start),
      "DTEND:" + icsStamp(end),
      "SUMMARY:" + icsText(title),
      "DESCRIPTION:" + icsText(description),
      "LOCATION:" + icsText(url),
      "URL:" + url,
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT",
      "END:VCALENDAR",
      ""
    ];
    const text = lines.map((line) => icsFold(line)).join("\r\n");
    return {
      kind: isDrop ? "drop" : "beat",
      id: id,
      slug: slug,
      title: title,
      summary: title,
      url: url,
      timezone: timeZone,
      startsAt: start,
      endsAt: end,
      filename: filename,
      mime: "text/calendar;charset=utf-8",
      text: text
    };
  }

  /* Media that lives on the GitHub Release is served through the relay Worker,
     which adds CORS headers and a playable content type. GitHub's own asset
     response is `application/octet-stream` with `nosniff` and an attachment
     disposition, which a browser media element refuses. */
  function mediaRelayBase() {
    const candidates = [window.KYROlll_MEDIA_RELAY];
    try {
      if (typeof location !== "undefined" && location.search) {
        candidates.push(new URLSearchParams(location.search).get("relay"));
      }
    } catch (error) { /* ignore */ }
    for (let i = 0; i < candidates.length; i += 1) {
      const base = String(candidates[i] || "").trim().replace(/\/+$/, "");
      if (base) return base;
    }
    return "";
  }
  function previewUrlFor(beat) {
    const raw = String((beat && beat.preview) || "").trim();
    if (!raw || !/^https?:\/\//i.test(raw)) return raw;
    const base = mediaRelayBase();
    if (!base) return raw;
    const fileName = raw.split("?")[0].split("/").pop() || "preview.mp3";
    return base + "?url=" + encodeURIComponent(raw) +
      "&name=" + encodeURIComponent(fileName) + "&inline=1";
  }

  window.KYROlll_HELPERS = {
    escapeHTML(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char]));
    },
    beatById(id) {
      const key = String(id == null ? "" : id);
      return window.KYROlll_CATALOG.find((beat) =>
        beat.id === key || beat.slug === key ||
        (Array.isArray(beat.aliases) && beat.aliases.includes(key))) || null;
    },
    packageById(id) {
      return window.KYROlll_PACKAGES.find((pack) => pack.id === id) || null;
    },
    // The files a package hands over (never the license — the download page
    // always generates that). Returns [] for an unknown beat or package.
    // A drop that ships an original hand-drawn cover (see `coverArtFor` below)
    // also hands over that artwork file, so the claimant receives it.
    deliverablesFor(beatId, packageId) {
      const beat = window.KYROlll_HELPERS.beatById(beatId);
      const list = beat && beat.deliverables && beat.deliverables[packageId];
      const base = Array.isArray(list) ? list.slice() : [];
      if (packageId === "exclusive" && beat) {
        const file = window.KYROlll_HELPERS.coverArtFor(beat);
        if (file && !base.some((item) => item && item.file === file)) {
          base.push({ file: file, name: coverArtName(file), label: "ORIGINAL COVER ART" });
        }
      }
      return base;
    },
    // True when a beat ships an original hand-drawn cover that needs its own
    // Cover Art License alongside the audio rights.
    hasCoverArt(beat) {
      return !!coverArtFor(beat);
    },
    coverArtFor(beat) {
      return coverArtFor(beat);
    },
    // The compulsory producer credit for a beat: `PROD. kyrolll` for the
    // listed catalog, `PROD. kyrolll X <CREATOR>` for a drop that credits the
    // original loop/sample creator through its `loopCredit` field.
    creditFor(beat) {
      return producerCredit(beat);
    },
    // The source record a sample-based drop is built on. It is deliberately
    // separate from the compulsory producer credit: a sample is metadata, not
    // a co-production, and it is never used as the beat's title.
    sampleCreditFor(beat) {
      const raw = beat && beat.sampleCredit;
      const list = Array.isArray(raw) ? raw : [raw];
      return list.map((name) => (typeof name === "string" ? name.trim() : ""))
        .filter(Boolean).join(" / ");
    },
    // The beat's own video, or the channel as a last resort, for any caller
    // that wants to point at it. A scheduled drop's own video is
    // withheld from every caller until its clock lands: the beat page renders a
    // locked, non-clickable icon and the gate cannot open anyway, but the helper
    // never hands out the unreleased URL ahead of time either.
    videoFor(beatId) {
      const beat = window.KYROlll_HELPERS.beatById(beatId);
      if (beat && isReleased(beat)) return beat.youtube || window.KYROlll_YOUTUBE_CHANNEL;
      return window.KYROlll_YOUTUBE_CHANNEL;
    },
    // A beat's playable preview URL: local previews stay as authored, and a
    // remote release asset is routed through the CORS media relay.
    previewUrl(beatId) {
      const beat = typeof beatId === "string"
        ? window.KYROlll_HELPERS.beatById(beatId)
        : beatId;
      return previewUrlFor(beat);
    },
    // Where the email gate posts a new subscriber, or "" when no provider is
    // configured yet (the gate then stays local-only).
    newsletterEndpoint() {
      const config = window.KYROlll_NEWSLETTER || {};
      if (config.endpoint) return String(config.endpoint);
      if (config.provider === "buttondown" && config.username) {
        return "https://buttondown.com/api/emails/embed-subscribe/" + encodeURIComponent(String(config.username));
      }
      return "";
    },
    // The scheduled-release clock: `now()` is the store's time (a fixed override
    // plus real time), and the four helpers below answer whether a beat is live
    // yet and how long the countdown has left.
    now: timeNow,
    releaseAt(beat) { return releaseAtMs(beat); },
    isReleased: isReleased,
    msUntilRelease: msUntilRelease,
    formatCountdown: formatCountdown,
    releaseLabel: releaseLabel,
    // Shared .ics reminder generator for beats and plugin drops (no DOM).
    calendarFor: calendarFor,
    // Calendar subscription URLs for a channel (`beats`, `plugins` or `all`).
    calendarFeedUrl: calendarFeedUrl,
    webcalFeedUrl(channel) {
      const url = calendarFeedUrl(channel);
      return url ? url.replace(/^https:\/\//i, "webcal://") : "";
    },
    calendarSubscription: calendarSubscription,
    calendarRefreshNote: CALENDAR_REFRESH_NOTE,
    calendarRefreshTip: CALENDAR_REFRESH_TIP,
    calendarSyncMarkup: calendarSyncMarkup,
    // The exclusive-rights register: `isExclusiveLocked` answers whether the
    // beat has been claimed, `isExclusiveOwned` answers whether this browser is
    // the buyer, and `exclusiveClaim` returns the recorded claim. `lockExclusive`
    // marks the beat (persists it) the moment its exclusive package is signed.
    isExclusiveLocked(beatId) { return isExclusiveLocked(beatId); },
    isExclusiveOwned(beatId) { return isExclusiveOwned(beatId); },
    exclusiveClaim(beatId) { return exclusiveClaim(beatId); },
    lockExclusive(beatId, meta) { return lockExclusive(beatId, meta); },
    claimExclusive(beatId) { return claimExclusive(beatId); },
    syncExclusiveClaims(options) { return syncExclusiveClaims(options); }
  };

  /* The bus starts after the helpers exist, so the seed and any cached bus
     events can be projected through the same resolvers every render uses. */
  startExclusiveSync();
})();
