import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL("./preview-player.js", import.meta.url), "utf8"), context);
const BeatPreviewPlayer = vm.runInContext("BeatPreviewPlayer", context);

const catalogContextFor = (sharedStorage) => {
  const events = [];
  const store = sharedStorage || new Map();
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };
  const window = {
    localStorage,
    CustomEvent: class {
      constructor(type, init) { this.type = type; this.detail = init && init.detail; }
    },
    dispatchEvent(event) { events.push(event); return true; },
  };
  vm.runInContext(readFileSync(new URL("./catalog.js", import.meta.url), "utf8"), vm.createContext({ window }));
  return { window, events, storage: store };
};

/* A register context with a stubbed claim bus, so the claim path's seed fetch,
   publish and post-publish confirmation can be exercised without a network. The
   bus answers empty until the page has published a claim; from then on it
   answers with whatever competing messages the case supplies. */
const networkedCatalogContextFor = ({ seed, busLines = [], postTime, postId = "ours-1" }) => {
  const events = [];
  const store = new Map();
  const calls = [];
  let publishedAt = 0;
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };
  const response = (payload, text) => ({
    ok: true,
    status: 200,
    json: () => Promise.resolve(payload),
    text: () => Promise.resolve(text == null ? JSON.stringify(payload) : text),
  });
  const fetch = (url, options) => {
    const method = (options && options.method) || "GET";
    calls.push({ url: String(url), method });
    if (String(url).includes("exclusive-claims.json")) return Promise.resolve(response(seed));
    if (method === "POST") {
      publishedAt = Date.now();
      return Promise.resolve(response({ id: postId, time: postTime }));
    }
    /* Competing messages only appear a moment after this page has published,
       which is exactly the window the confirmation pass exists to catch. */
    const deliver = publishedAt > 0 && Date.now() - publishedAt > 120;
    return Promise.resolve(response(null, deliver ? busLines.join("\n") : ""));
  };
  const window = {
    localStorage,
    fetch,
    AbortController,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => 0,
    addEventListener() {},
    CustomEvent: class {
      constructor(type, init) { this.type = type; this.detail = init && init.detail; }
    },
    dispatchEvent(event) { events.push(event); return true; },
    KYROlll_EXCLUSIVE_SYNC: {
      enabled: true, topic: "test-topic", bus: "https://bus.test", pollMs: 999999, seedMs: 999999,
    },
  };
  vm.runInContext(readFileSync(new URL("./catalog.js", import.meta.url), "utf8"), vm.createContext({ window }));
  return { window, events, storage: store, calls };
};
const busClaimLine = ({ beatId, at, ownerId, id, generation }) => JSON.stringify({
  event: "message",
  id,
  time: Math.floor(Date.parse(at) / 1000),
  message: JSON.stringify({ type: "claim", beatId, at, ownerId, nonce: id, generation }),
});

test("the fifth release is scheduled, packaged and pointed at the free-download form", () => {
  const { window } = catalogContextFor();
  const catalog = window.KYROlll_CATALOG;
  assert.equal(catalog.length, 14, "the catalog carries fourteen beat releases");
  const beat = window.KYROlll_HELPERS.beatById("just-d0-it");
  assert.equal(beat.title, "[FREE 100%] YEAT TYPE BEAT - JUST D0 IT");
  assert.equal(beat.shortTitle, "JUST D0 IT");
  assert.equal(beat.bpm, 135);
  assert.equal(beat.key, "Am");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.releaseAt, "2026-10-27T23:00:00+02:00");
  const releaseAt = Date.parse("2026-10-27T23:00:00+02:00");
  assert.equal(window.KYROlll_HELPERS.releaseAt(beat), releaseAt);
  assert.equal(window.KYROlll_HELPERS.isReleased(beat, releaseAt - 1), false);
  assert.equal(window.KYROlll_HELPERS.isReleased(beat, releaseAt), true);
  assert.equal(window.KYROlll_SITE.formspreeEndpoint, "https://formspree.io/f/mvkkkoew");
  assert.equal(window.KYROlll_NEWSLETTER.endpoint, "https://formspree.io/f/mvkkkoew");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "assets/previews/just-do-it.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/just-do-it.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/just-do-it-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - JUST D0 IT (135 BPM - AM).mp3",
    "kyrolll - JUST D0 IT (135 BPM - AM).wav",
    "kyrolll - JUST D0 IT (135 BPM - AM) - TRACKED STEMS.zip",
  ]);
});

test("the COCHISE preview plays through the CORS media relay while local previews stay local", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const cochise = helpers.beatById("cochise-type-beat");
  assert.equal(cochise.preview, "https://github.com/KYROllll/KYROlll/releases/download/media-v1/cochise-type-beat.mp3",
    "the catalog keeps the stable release URL");
  const relayed = helpers.previewUrl(cochise);
  assert.match(relayed, /^https:\/\/kyrolll-relay\.matan-mamadov-5567\.workers\.dev\?url=/, "a remote preview resolves through the relay");
  assert.match(relayed, /cochise-type-beat\.mp3/, "the release asset is encoded into the relay URL");
  assert.match(relayed, /[&?]inline=1$/, "the preview asks for inline media, not a download");
  assert.equal(helpers.previewUrl(helpers.beatById("adll")), "assets/previews/adll.mp3",
    "a local preview needs no relay");
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  const storefront = readFileSync(new URL("./storefront.js", import.meta.url), "utf8");
  assert.match(script, /helpers\.previewUrl \?\s*helpers\.previewUrl\(beat\)\s*:\s*beat\.preview/, "the beat card resolves the preview helper");
  assert.match(storefront, /HELPERS\.previewUrl \?\s*HELPERS\.previewUrl\(beat\)\s*:\s*beat\.preview/, "the focus player resolves the preview helper");
});

test("the MASK drop is scheduled for 2026-12-29 21:00 in Asia/Jerusalem with its cover, MP3, WAV and tracked stems", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("mask");
  assert(beat, "the MASK drop resolves from its id and slug");
  assert.equal(beat.title, "[FREE 100%] BEAT 13 - MASK");
  assert.equal(beat.shortTitle, "MASK");
  assert.equal(beat.img, "assets/mask.webp");
  assert.equal(beat.bpm, 126);
  assert.equal(beat.key, "G");
  assert.equal(beat.preview, "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.mp3");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.releaseAt, "2026-12-29T21:00:00+02:00", "MASK drops at 21:00 Israel time");
  const releaseAt = Date.parse("2026-12-29T21:00:00+02:00");
  assert.equal(helpers.releaseAt(beat), releaseAt);
  assert.equal(helpers.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 21:00");
  assert.equal(helpers.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.equal(beat.exclusiveLocked, undefined, "MASK ships free, not pre-claimed");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/mask-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - MASK (126 BPM - G).mp3",
    "kyrolll - MASK (126 BPM - G).wav",
    "kyrolll - MASK (126 BPM - G) - TRACKED STEMS.zip",
  ]);
  assert(readFileSync(new URL("./assets/mask.webp", import.meta.url)).length > 0, "assets/mask.webp is ingested");
});

test("the NOT A FOLLOWER. drop is scheduled for 2027-01-01 21:00 in Asia/Jerusalem with its cover, MP3, WAV and tracked stems", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("not-a-follower");
  assert(beat, "the NOT A FOLLOWER. drop resolves from its id and slug");
  assert.equal(beat.title, "[FREE 100%] BEAT 14 - NOT A FOLLOWER.");
  assert.equal(beat.shortTitle, "NOT A FOLLOWER.");
  assert.equal(beat.img, "assets/not-a-follower.webp");
  assert.equal(beat.bpm, 140);
  assert.equal(beat.key, "C");
  assert.equal(beat.preview, "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.mp3");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.releaseAt, "2027-01-01T21:00:00+02:00", "NOT A FOLLOWER. drops at 21:00 Israel time");
  const releaseAt = Date.parse("2027-01-01T21:00:00+02:00");
  assert.equal(helpers.releaseAt(beat), releaseAt);
  assert.equal(helpers.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 21:00");
  assert.equal(helpers.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.equal(beat.exclusiveLocked, undefined, "NOT A FOLLOWER. ships free, not pre-claimed");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/not-a-follower-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - NOT A FOLLOWER. (140 BPM - C).mp3",
    "kyrolll - NOT A FOLLOWER. (140 BPM - C).wav",
    "kyrolll - NOT A FOLLOWER. (140 BPM - C) - TRACKED STEMS.zip",
  ]);
  assert(readFileSync(new URL("./assets/not-a-follower.webp", import.meta.url)).length > 0, "assets/not-a-follower.webp is ingested");
});

test("the re-ingested ADLL beat is scheduled for today at 19:00 with its graffiti-splatter pressing", () => {
  const { window } = catalogContextFor();
  const catalog = window.KYROlll_CATALOG;
  assert.equal(catalog.length, 14, "the catalog carries fourteen beat releases");
  assert.deepEqual(Array.from(catalog, (beat) => beat.slug),
    ["flesh", "the-flow", "green-flesh", "squish", "just-d0-it", "adll", "gunna-type", "white-night", "beat-0009", "texas-tape", "no-cap", "cochise-type-beat", "mask", "not-a-follower"],
    "the fourteen beats are intact, in order, with MELTDOWN moved out of FREE BEATS");
  const beat = window.KYROlll_HELPERS.beatById("adll");
  assert(beat, "ADLL resolves from its id and slug");
  assert.equal(beat.title, "[FREE 100%] YEAT TYPE BEAT - A.D.L");
  assert.equal(beat.shortTitle, "A.D.L");
  assert.equal(beat.img, "assets/adll.webp");
  assert.equal(beat.bpm, 124);
  assert.equal(beat.key, "C#");
  assert.equal(beat.preview, "assets/previews/adll.mp3");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.releaseAt, "2026-11-02T19:00:00+02:00", "ADLL drops today at 19:00 Israel time");
  const releaseAt = Date.parse("2026-11-02T19:00:00+02:00");
  assert.equal(window.KYROlll_HELPERS.releaseAt(beat), releaseAt);
  assert.equal(window.KYROlll_HELPERS.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 19:00");
  assert.equal(window.KYROlll_HELPERS.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.equal(beat.exclusiveLocked, undefined, "ADLL ships free, not pre-claimed");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "assets/previews/adll.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/adll.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/adll-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - A.D.L (124 BPM - C#).mp3",
    "kyrolll - A.D.L (124 BPM - C#).wav",
    "kyrolll - A.D.L (124 BPM - C#) - TRACKED STEMS.zip",
  ]);
  const marquee = readFileSync(new URL("./marquee-items.js", import.meta.url), "utf8");
  assert.match(marquee, /YEAT TYPE BEAT - A\.D\.L/, "the ticker announces the ADLL drop");
  [
    "assets/previews/adll.mp3",
    "assets/adll.webp",
  ]
    .forEach((asset) => assert(readFileSync(new URL(`./${asset}`, import.meta.url)).length > 0, `${asset} is ingested`));
});

test("the GUNNA drop is scheduled for 22:00 today and every record keeps the original flower logo label", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("gunna-type");
  assert(beat, "the GUNNA drop resolves from its id and slug");
  assert.equal(beat.title, "[FREE 100%] GUNNA TYPE BEAT - VVS MOTION");
  assert.equal(beat.img, "assets/beat-cover.webp");
  assert.equal(beat.bpm, 146);
  assert.equal(beat.key, "Fm");
  assert.equal(beat.preview, "assets/previews/gunna-type.mp3");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.vinylLabel, undefined, "no beat replaces the signature flower logo with cover art");
  assert.equal(beat.releaseAt, "2026-11-07T22:00:00+02:00", "the drop lands today at exactly 22:00 Israel time");
  const releaseAt = Date.parse("2026-11-07T22:00:00+02:00");
  assert.equal(helpers.releaseAt(beat), releaseAt);
  assert.equal(helpers.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 22:00");
  assert.equal(helpers.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.equal(helpers.formatCountdown(59 * 60 * 1000 + 36 * 1000), "00:59:36", "the countdown reads a real HH:MM:SS");
  assert.equal(helpers.formatCountdown(3661 * 1000), "01:01:01", "the countdown rolls over hours, minutes and seconds separately");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "assets/previews/gunna-type.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/gunna-type.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/gunna-type-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - VVS MOTION (146 BPM - FM).mp3",
    "kyrolll - VVS MOTION (146 BPM - FM).wav",
    "kyrolll - VVS MOTION (146 BPM - FM) - TRACKED STEMS.zip",
  ]);
  [
    "assets/beat-cover.webp",
    "assets/previews/gunna-type.mp3",
  ]
    .forEach((asset) => assert(readFileSync(new URL(`./${asset}`, import.meta.url)).length > 0, `${asset} is ingested`));

  // Every centre label is the original kyrolll logo art — the white flower on
  // its own black plate. The 3D WebGL stage is gone from the record, the mark
  // is a static PNG, and the old cover-label path is gone.
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  assert.match(script, /const VINYL_LABEL_ART = "assets\/kyrolll-flower-label\.png"/, "the original flower logo is the one label art");
  assert.doesNotMatch(script, /vinylLabel|vinyl-record--cover/, "no record opts into a cover label");
  assert.doesNotMatch(script, /data-vinyl-flower="true"/, "the vinyl record no longer mounts the live 3D flower stage");
  assert.doesNotMatch(script, /<div class="logo-stage vinyl-flower-stage"/, "the 3D flower stage is not rendered on the record");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\.vinyl-record--cover/, "the stylesheet carries no cover-label pressing");
  assert.doesNotMatch(css, /url\(assets\/beat-cover\.png\)/, "the stylesheet hard-codes no beat artwork path");
});

test("the TEXAS TAPE drop is scheduled for tonight at 23:00 and never hands over its cover art", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("texas-tape");
  assert(beat, "the TEXAS TAPE drop resolves from its id and slug");
  assert.equal(helpers.beatById("love-goes-on"), beat, "the old preview link still resolves to the same drop");
  assert.equal(beat.title, "[FREE 100%] BIGXTHAPLUG TYPE BEAT - TEXAS TAPE");
  assert.equal(beat.shortTitle, "TEXAS TAPE");
  assert.equal(beat.img, "assets/texas-tape.webp", "the supplied artwork is the record cover only");
  assert.equal(beat.bpm, 119);
  assert.equal(beat.key, "D");
  assert.equal(beat.preview, "assets/previews/love-goes-on.mp3");
  assert.equal(beat.releaseAt, "2026-11-23T23:00:00+02:00", "the drop lands tonight at exactly 23:00 Israel time");
  const releaseAt = Date.parse("2026-11-23T23:00:00+02:00");
  assert.equal(helpers.releaseAt(beat), releaseAt);
  assert.equal(helpers.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 23:00");
  assert.equal(helpers.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.equal(helpers.creditFor(beat), "PROD. kyrolll",
    "the sampled artist is not presented as a co-producer");
  assert.equal(helpers.sampleCreditFor(beat), "WHITEHEAD BROS - LOVE GOES ON",
    "the source record stays in the sample credit field");
  assert.doesNotMatch(beat.title, /LOVE GOES ON/, "the sample is not the beat's title");
  assert.equal(beat.loopCredit, undefined, "a sample credit is not a collaboration credit");
  assert.equal(helpers.hasCoverArt(beat), false, "the display cover is not a cover-art hand-over");
  assert.equal(helpers.coverArtFor(beat), null);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "assets/previews/love-goes-on.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - TEXAS TAPE (119 BPM - D).mp3",
    "kyrolll - TEXAS TAPE (119 BPM - D).wav",
    "kyrolll - TEXAS TAPE (119 BPM - D) - TRACKED STEMS.zip",
  ]);
  const handover = helpers.deliverablesFor(beat.id, "exclusive");
  assert.equal(handover.length, 3, "the gate hands over the audio and stems only");
  handover.forEach((item) => {
    assert.doesNotMatch(item.file, /\.(png|jpe?g|webp|gif|svg)$/i, `${item.file} is not the cover image`);
    assert.doesNotMatch(item.label, /cover\s*art/i, `${item.label} is not a cover-art hand-over`);
  });
  [
    "assets/texas-tape.webp",
    "assets/previews/love-goes-on.mp3",
  ]
    .forEach((asset) => assert(readFileSync(new URL(`./${asset}`, import.meta.url)).length > 0, `${asset} is ingested`));
});

test("the WHITE NIGHT drop is scheduled for 20:00 today with its cover, MP3, WAV and tracked stems", () => {
  const { window } = catalogContextFor();
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("white-night");
  assert(beat, "the WHITE NIGHT drop resolves from its id and slug");
  assert.equal(beat.title, "[FREE 100%] FUTURE TYPE BEAT - WHITE NIGHT");
  assert.equal(beat.shortTitle, "WHITE NIGHT");
  assert.equal(beat.img, "assets/white-night.webp");
  assert.equal(beat.bpm, 142);
  assert.equal(beat.key, "A");
  assert.equal(beat.preview, "assets/previews/white-night.mp3");
  assert.equal(beat.vinylVariant, undefined, "every record is the same pressing, not hand-assigned");
  assert.equal(beat.releaseAt, "2026-11-09T20:00:00+02:00", "the drop lands today at exactly 20:00 Israel time");
  const releaseAt = Date.parse("2026-11-09T20:00:00+02:00");
  assert.equal(helpers.releaseAt(beat), releaseAt);
  assert.equal(helpers.isReleased(beat, releaseAt - 1), false, "the beat stays scheduled until 20:00");
  assert.equal(helpers.isReleased(beat, releaseAt), true, "the beat unlocks on the clock");
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.file), [
    "assets/previews/white-night.mp3",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/white-night.wav",
    "https://github.com/KYROllll/KYROlll/releases/download/media-v1/white-night-stems.zip",
  ]);
  assert.deepEqual(Array.from(beat.deliverables.exclusive, (item) => item.name), [
    "kyrolll - WHITE NIGHT (142 BPM - A).mp3",
    "kyrolll - WHITE NIGHT (142 BPM - A).wav",
    "kyrolll - WHITE NIGHT (142 BPM - A) - TRACKED STEMS.zip",
  ]);
  [
    "assets/white-night.webp",
    "assets/previews/white-night.mp3",
  ]
    .forEach((asset) => assert(readFileSync(new URL(`./${asset}`, import.meta.url)).length > 0, `${asset} is ingested`));
});

test("GREEN FLESH claims and locks exactly like every other beat", async () => {
  /* A launch-day test beat has no exemption from the register: signing for its
     exclusive license claims it once, paints it as owned, and every later gate
     is refused. No beat can skip the lock because of its state or type. */
  const storage = new Map();
  const greenFlesh = "a4acc928-410a-4200-8463-13bd9258058d";
  storage.set("kyrolll_exclusive_claims", JSON.stringify({
    version: 2,
    generation: "stale-generation",
    buyerId: "buyer-here",
    claims: {
      squish: { at: "2026-11-17T09:56:34.000Z", ownerId: "buyer-other", msgId: "kept-1", nonce: "kept-1" },
    },
    outbox: [],
  }));
  const { window } = catalogContextFor(storage);
  const helpers = window.KYROlll_HELPERS;
  const beat = helpers.beatById("green-flesh");
  assert(beat, "the test beat is still in the catalog");
  assert.equal(helpers.isExclusiveLocked("green-flesh"), false, "the test beat starts unclaimed");
  assert.equal(helpers.lockExclusive("green-flesh"), true, "SIGN & UNLOCK claims the test beat");
  assert.equal(helpers.isExclusiveLocked(greenFlesh), true, "the id answers the same lock");
  assert.equal(helpers.isExclusiveOwned(greenFlesh), true, "the claim belongs to this browser");
  assert.equal(beat.exclusiveLocked, true, "the live catalog entry records the lock");
  assert.match(beat.exclusiveLockedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(helpers.lockExclusive("green-flesh"), false, "a second claim of the same beat is refused");
  assert.equal(await helpers.claimExclusive("green-flesh"), false, "the claim path refuses it too");
  const saved = JSON.parse(storage.get("kyrolll_exclusive_claims"));
  assert.equal(saved.claims[greenFlesh].ownerId, saved.buyerId, "the claim is recorded to this buyer");
  assert.equal(saved.claims.squish.at, "2026-11-17T09:56:34.000Z", "no other beat's claim is disturbed");
  const revisit = catalogContextFor(storage).window.KYROlll_HELPERS;
  assert.equal(revisit.isExclusiveLocked("green-flesh"), true, "the lock survives a reload");
  assert.equal(revisit.isExclusiveOwned("green-flesh"), true, "the buyer keeps ownership across sessions");
});

test("the exclusive license claims the beat globally and retires its public leases", () => {
  const storage = new Map();
  const { window, events } = catalogContextFor(storage);
  const helpers = window.KYROlll_HELPERS;
  assert.equal(window.KYROlll_EXCLUSIVE_LOCK.label, "[CLAIMED / SOLD OUT]");
  assert.equal(window.KYROlll_EXCLUSIVE_LOCK.ownedLabel, "[OWNED / YOURS]");
  assert.match(window.KYROlll_EXCLUSIVE_LOCK.note, /SECURED WITH EXCLUSIVE RIGHTS AND ARCHIVED FROM PUBLIC RELEASE/);
  assert.match(window.KYROlll_EXCLUSIVE_LOCK.ownedNote, /YOU HOLD THE EXCLUSIVE RIGHTS/);
  assert.equal(helpers.isExclusiveLocked("adll"), false, "a published beat starts unclaimed");
  assert.equal(helpers.isExclusiveOwned("adll"), false, "no buyer is recorded yet");
  assert.equal(helpers.lockExclusive("adll"), true, "the exclusive tier claims the beat");
  assert.equal(helpers.isExclusiveLocked("adll"), true);
  assert.equal(helpers.isExclusiveOwned("adll"), true, "the claim is recorded to this browser's buyer");
  assert.equal(window.KYROlll_HELPERS.beatById("adll").exclusiveLocked, true, "the live catalog entry records the claim");
  assert.match(window.KYROlll_HELPERS.beatById("adll").exclusiveLockedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(helpers.lockExclusive("adll"), false, "the exclusive license is issued only once");
  assert.equal(events.length, 1, "the claim is announced once");
  assert.equal(events[0].type, "kyrolll:exclusive-locked");
  assert.equal(events[0].detail.slug, "adll");
  assert.equal(events[0].detail.owned, true);
  // The claim is durable: a new page on the same browser reads the same record
  // and recognises the same buyer. A fresh browser (fresh storage) starts clean.
  assert.equal(storage.has(window.KYROlll_EXCLUSIVE_LOCK.storageKey), true, "the claim is written to localStorage");
  const revisit = catalogContextFor(storage).window.KYROlll_HELPERS;
  assert.equal(revisit.isExclusiveLocked("adll"), true, "the claim survives a new page");
  assert.equal(revisit.isExclusiveOwned("adll"), true, "the buyer keeps ownership across sessions");
  const stranger = catalogContextFor().window.KYROlll_HELPERS;
  assert.equal(stranger.isExclusiveLocked("adll"), false, "a browser with no claim starts unclaimed");
  const downloads = readFileSync(new URL("./downloads.js", import.meta.url), "utf8");
  assert.match(downloads, /claimExclusive\(beat\.id\)/, "SIGN & UNLOCK issues the claim through the register's claim path");
  assert.match(downloads, /pack\.id === "exclusive"[\s\S]*?claimExclusive\(beat\.id\)/, "the exclusive tier is the one that claims the beat");
  assert.match(downloads, /CLAIMED \/ SOLD OUT — THIS BEAT IS SECURED/, "a refused claim hands over nothing and says so");
  assert.match(downloads, /holdExclusiveClaim\(beat\)/, "the download layer refuses a claimed beat");
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  assert.match(script, /data-exclusive-lock/, "the storefront renders the signature badge");
  assert.match(script, /PRIVATE MASTER \/\/ YOURS/, "the buyer's badge names the private master");
  assert.match(script, /CLAIMED \/ SOLD OUT/, "the beat page names the sold-out state");
  assert.match(script, /const label = owned \? "OWNED" :/, "the buyer gets an ownership line");
  assert.doesNotMatch(script, /exclusive-art/, "the cover art is never veiled by an archive overlay");
  assert.doesNotMatch(script, /exclusive-locked-button/, "a claimed beat renders no inert control");
  assert.match(script, /kyrolll:exclusive-locked/, "the grid repaints when a claim lands");
  assert.match(script, /kyrolll:exclusive-claims/, "the grid repaints when the shared register changes");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\.exclusive-art\s*\{/, "the claimed cover carries no archive veil");
  assert.match(css, /\.exclusive-badge \{[\s\S]*?display: flex[\s\S]*?exclusive-badge__seal/, "the badge is a flower-and-copy signature plate");
  assert.match(css, /\.exclusive-badge__seal \{[\s\S]*?object-fit: contain/, "the signature plate carries the small flower mark");
  assert.match(css, /\.download-actions--secured \.exclusive-badge \{[\s\S]*?justify-content: center/, "the beat page centers its signature badge");
  assert.match(css, /\.exclusive-locked-button \{[\s\S]*?cursor: not-allowed/, "the download page's secured control is visibly inert");
  const page = readFileSync(new URL("./download-page.js", import.meta.url), "utf8");
  assert.match(page, /showExclusiveLocked/, "a cold link to a claimed beat shows the secured archive");
  assert.match(page, /isExclusiveOwned/, "a returning buyer sees the ownership marker");
  assert.match(page, /exclusive-lock__stamp/, "the download page's secured archive carries the same flower seal");
});

test("a claim that loses to an earlier bus claim is refused and repainted as sold out", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const competitorAt = new Date((nowSec - 2) * 1000).toISOString();
  const seed = { version: 2, generation: "gen-1", topic: "test-topic", cursor: 0, claims: {} };
  const { window, storage, calls } = networkedCatalogContextFor({
    seed,
    postTime: nowSec,
    busLines: [busClaimLine({
      beatId: "adll", at: competitorAt, ownerId: "buyer-other", id: "comp-1", generation: "gen-1",
    })],
  });
  const helpers = window.KYROlll_HELPERS;
  assert.equal(await helpers.claimExclusive("adll"), false, "the later claim loses to the earlier bus claim");
  assert.equal(helpers.isExclusiveLocked("adll"), true, "the beat is still locked — one license, first come");
  assert.equal(helpers.isExclusiveOwned("adll"), false, "the loser never paints the beat as theirs");
  assert.equal(helpers.beatById("adll").exclusiveOwned, false, "the live catalog entry belongs to the earlier claimant");
  const post = calls.findIndex((call) => call.method === "POST");
  assert(post >= 0, "the claim is published to the shared bus");
  assert(calls.slice(post + 1).some((call) => /\/json\?poll=1/.test(call.url)),
    "the bus is read again after the publish, before anything is handed over");
  const saved = JSON.parse(storage.get("kyrolll_exclusive_claims"));
  assert.equal(saved.claims.adll.ownerId, "buyer-other", "the register keeps the earlier claim");
});

test("a claim with no earlier bus claim confirms its own lock", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const seed = { version: 2, generation: "gen-1", topic: "test-topic", cursor: 0, claims: {} };
  const { window, calls } = networkedCatalogContextFor({ seed, postTime: nowSec, busLines: [] });
  const helpers = window.KYROlll_HELPERS;
  assert.equal(await helpers.claimExclusive("adll"), true, "the first claim is granted");
  assert.equal(helpers.isExclusiveLocked("adll"), true, "the beat is locked at once");
  assert.equal(helpers.isExclusiveOwned("adll"), true, "the claimant owns the private master");
  assert(calls.some((call) => call.method === "POST"), "the claim reached the bus");
});

test("the old local-only register is retired and no client-side unlock helper is exposed", () => {
  const stale = new Map();
  stale.set("kyrolll_exclusive_claims", JSON.stringify({
    version: 1,
    buyerId: "buyer-old",
    claims: { adll: { at: "2026-11-02T19:00:00.000Z", ownerId: "buyer-old" } },
  }));
  const retiredContext = catalogContextFor(stale);
  const retired = retiredContext.window.KYROlll_HELPERS;
  assert.equal(retired.isExclusiveLocked("adll"), false, "the version-1 test claim is retired");
  assert.equal(retired.isExclusiveOwned("adll"), false, "the old buyer marker is retired too");
  assert.equal(stale.has("kyrolll_exclusive_claims"), false, "the stale local register is removed");

  const storage = new Map();
  const context = catalogContextFor(storage);
  const helpers = context.window.KYROlll_HELPERS;
  assert.equal(helpers.lockExclusive("adll"), true);
  assert.equal(helpers.isExclusiveLocked("adll"), true);
  // A claim can only be released store-wide through the GitHub Action's
  // `reset` input. Nothing in the browser can reopen or unclaim a beat.
  for (const name of [
    "releaseExclusiveClaim", "resetExclusiveClaim", "reopenBeat",
    "releaseBeat", "unlockBeat", "clearExclusiveClaim", "resetExclusiveClaims",
  ]) {
    assert.equal(helpers[name], undefined, `${name} is not exposed to visitors`);
  }
  assert.equal(context.window.KYROlll_DEV, undefined, "no developer unlock shortcuts are exposed");
  assert.equal(helpers.isExclusiveLocked("adll"), true, "the beat stays claimed in the browser");
});

test("every beat is audited for one uniform license, package set and secured lock state", () => {
  const { window } = catalogContextFor();
  const catalog = window.KYROlll_CATALOG;
  const helpers = window.KYROlll_HELPERS;
  const packages = window.KYROlll_PACKAGES;

  // The store's package set is the licensing contract: one tier, identical for
  // every beat, and it is always the exclusive first-come license.
  assert.deepEqual(Array.from(packages, (pack) => pack.id), ["exclusive"],
    "the store offers one license only");
  assert.deepEqual(Array.from(packages, (pack) => pack.grant), ["exclusive"],
    "the single tier grants exclusive rights");
  assert.deepEqual(Array.from(packages, (pack) => pack.gate), ["email"],
    "the license uses the email + license gate; no social step exists");
  assert(packages.every((pack) => pack.name && pack.blurb && pack.includes.length > 0), "the package carries its own copy and includes");
  assert.equal(packages[0].name, "100% EXCLUSIVE OWNERSHIP");
  assert.match(packages[0].tag, /FIRST COME, FIRST SERVED/);
  assert.match(packages[0].includes.join(" "), /100% EXCLUSIVE OWNERSHIP — FULL RIGHTS/);
  assert.match(packages[0].includes.join(" "), /MANDATORY PRODUCER CREDIT \/ ZERO ROYALTIES/);

  // The producer credit is compulsory and derives from the beat: every listed
  // beat credits kyrolll alone, and a collaboration/sample drop adds the
  // original creator through its `loopCredit` field.
  assert.equal(typeof helpers.creditFor, "function", "the shared credit renderer is exposed");
  assert.equal(helpers.creditFor(helpers.beatById("flesh")), "PROD. kyrolll");
  assert.equal(helpers.creditFor({ loopCredit: "JANE DOE" }), "PROD. kyrolll X JANE DOE");
  assert.equal(helpers.creditFor({ loopCredit: ["JANE DOE", "SAM ROE"] }), "PROD. kyrolll X JANE DOE X SAM ROE");
  assert.equal(helpers.creditFor({ loopCredit: "  " }), "PROD. kyrolll", "a blank collaborator credits the producer alone");
  assert.equal(helpers.creditFor(null), "PROD. kyrolll");
  catalog.forEach((beat) => {
    const creators = [].concat(beat.loopCredit || []).filter((name) => String(name).trim());
    const expected = creators.length ? "PROD. kyrolll X " + creators.join(" X ") : "PROD. kyrolll";
    assert.equal(helpers.creditFor(beat), expected, `${beat.slug}: the credit derives from the beat`);
  });

  const ids = new Set();
  const slugs = new Set();
  catalog.forEach((beat) => {
    assert.match(beat.title, /^\[FREE 100%\] /, `${beat.slug}: every release is free`);
    assert(beat.id && beat.slug && beat.img && beat.preview, `${beat.slug}: a beat carries its identity and media`);
    assert(beat.bpm > 0 && beat.key, `${beat.slug}: a beat carries tempo and key`);
    assert(!ids.has(beat.id) && !slugs.has(beat.slug), `${beat.slug}: ids and slugs are unique`);
    ids.add(beat.id);
    slugs.add(beat.slug);
    assert.equal(beat.exclusiveLocked, undefined, `${beat.slug}: no beat ships pre-claimed`);
    const files = helpers.deliverablesFor(beat.id, "exclusive");
    assert(files.length > 0, `${beat.slug}: the exclusive license hands over at least one file`);
    files.forEach((item) => {
      assert.match(item.file, /^(assets\/|https:\/\/github\.com\/)/, `${beat.slug}: the exclusive license hands over a file`);
      if (!/^https?:/.test(item.file)) {
        const fpath = decodeURIComponent(new URL(`./${item.file}`, import.meta.url).pathname);
        assert(readFileSync(fpath).length > 0, `${beat.slug}: ${item.file} is present`);
      }
    });
    assert.equal(helpers.deliverablesFor(beat.id, "mp3").length, 0, `${beat.slug}: the MP3 lease is retired`);
    assert.equal(helpers.deliverablesFor(beat.id, "wav").length, 0, `${beat.slug}: the WAV lease is retired`);
    assert.match(helpers.deliverablesFor(beat.id, "exclusive").map((item) => item.file).join(" "), /stems\.zip/,
      `${beat.slug}: the exclusive license hands over its tracked stems`);
    /* The gate's final step is uniform across the catalogue: the claim call
       succeeds for this beat, which is what lets SIGN & UNLOCK hand over the
       files instead of closing as "claimed". A future drop inherits this audit
       by being added to the catalog — nothing is special-cased per beat. */
    assert.equal(helpers.lockExclusive(beat.id), true,
      `${beat.slug}: SIGN & UNLOCK grants the exclusive claim and opens the files`);
  });

  // The certificate's terms are shared: one exclusive first-come grant with
  // full ownership, a mandatory producer credit and zero royalties.
  const pdf = readFileSync(new URL("./license-pdf.js", import.meta.url), "utf8");
  assert.match(pdf, /MANDATORY PRODUCER CREDIT/, "the certificate requires the producer credit");
  assert.match(pdf, /data\.credit/, "the certificate prints the beat's own derived credit");
  assert.match(pdf, /a condition of this grant/, "the certificate makes the credit a condition");
  assert.equal(/NO CREDIT REQUIRED/.test(pdf), false, "the credit waiver is gone");
  assert.match(pdf, /FIRST COME, FIRST SERVED: 100% EXCLUSIVE FULL OWNERSHIP/,
    "the certificate grants the one exclusive license");
  assert.match(pdf, /FULL OWNERSHIP/, "the certificate grants full ownership");
  assert.match(pdf, /Once claimed,[\s\S]*?may use, license or claim it/, "the certificate retires the beat for everyone else");
  assert.match(pdf, /ZERO ROYALTIES to the licensor/, "the certificate waives royalties");
  assert.match(pdf, /const SERIAL_PREFIX = "kyrolll"/, "every serial starts with the kyrolll wordmark");
  assert.match(pdf, /Spotify and Apple Music/, "the credit names the streaming credits section");
  assert.match(pdf, /title format is not required/, "the credit does not mandate a title format");
  assert.match(pdf, /loop contributor\(s\)/, "a loop collaboration credits its contributor(s)");
  assert.match(pdf, /source record named in SAMPLE CREDIT/, "a sample-based drop credits its source record");
  assert.match(pdf, /only attribution required/, "an original beat credits the producer alone");
  assert.match(pdf, /Unlimited COMMERCIAL \+ NON-COMMERCIAL use/, "the certificate grants unlimited use");
  assert.match(pdf, /"EXCLUSIVE - WORLDWIDE - PERPETUAL - ROYALTY-FREE"/, "the masthead names the exclusive grant");
  assert.equal(/NON-EXCLUSIVE - WORLDWIDE/.test(pdf), false, "no lease branch survives in the certificate");
  assert.match(pdf, /exclusive: pack\.grant/, "the certificate reads the package's grant, so no beat can carry its own terms");
  assert.match(pdf, /COVER ART LICENSE/, "the certificate names the cover-art usage license");
  assert.match(pdf, /ARTIST IP RETAINED/, "the certificate states the artist retains the artwork IP");
  assert.match(pdf, /retains 100% ownership,[\s\S]*?copyright and all[\s\S]*?intellectual[\s\S]*?property rights/, "the certificate spells out retained ownership");
  assert.match(pdf, /Spotify, Apple Music, YouTube and other digital streaming platforms/, "the certificate names where the cover may be used");

  // A drop with an original hand-drawn cover hands the artwork over with its
  // audio and gains the two cover-art clauses; a drop without one does not.
  const artBeat = {
    id: "cover-art-sample",
    slug: "cover-art-sample",
    title: "[FREE 100%] BEAT 0009",
    img: "assets/BEAT COVERR.webp",
    coverArt: "assets/BEAT COVERR.PNG",
    bpm: 150,
    key: "Cm",
    deliverables: {
      exclusive: [
        { file: "assets/previews/white-night.mp3", name: "AUDIO.mp3", label: "UNTAGGED MP3" }
      ]
    }
  };
  catalog.push(artBeat);
  assert.equal(helpers.hasCoverArt(artBeat), true, "an original cover is detected on the beat");
  assert.equal(helpers.coverArtFor(artBeat), "assets/BEAT COVERR.PNG");
  assert.deepEqual(Array.from(helpers.deliverablesFor("cover-art-sample", "exclusive"), (item) => item.file), [
    "assets/previews/white-night.mp3",
    "assets/BEAT COVERR.PNG"
  ], "the exclusive hand-over includes the original cover art file");
  assert.equal(helpers.hasCoverArt(helpers.beatById("white-night")), false, "a plain beat carries no cover-art license");
  assert.equal(helpers.deliverablesFor("white-night", "exclusive").some((item) => /\.png$/i.test(item.file)), false,
    "a plain beat hands over no artwork file");
  catalog.pop();

  const downloadsSource = readFileSync(new URL("./downloads.js", import.meta.url), "utf8");
  assert.match(downloadsSource, /ORIGINAL COVER ART LICENSE/, "the agreement contains the cover-art usage license");
  assert.match(downloadsSource, /ARTIST IP RETAINED/, "the agreement states the artist retains the artwork IP");
  assert.match(downloadsSource, /THE LICENSOR RETAINS 100% OWNERSHIP/, "the agreement spells out retained ownership");
  assert.match(downloadsSource, /EXHIBITIONS, PRINTS, ART BOOKS AND MERCHANDISE/, "the retained rights cover future art uses");
  assert.match(downloadsSource, /MANDATORY PRODUCER CREDIT/, "the agreement requires the producer credit");
  assert.match(downloadsSource, /creditFor/, "the agreement renders the beat's own derived credit");
  assert.equal(/NO PRODUCER CREDIT IS REQUIRED/.test(downloadsSource), false,
    "the agreement no longer waives the credit");

  // The secured state is painted from one place on both surfaces.
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  assert.match(script, /function exclusiveBadgeHTML\(compact, owned\)[\s\S]*?exclusive-badge--compact/, "the compact tile badge is one renderer");
  assert.match(script, /if \(exclusiveLocked\(beat\)\) \{[\s\S]*?exclusiveBadgeHTML/, "the action slot paints the signature badge for every locked beat");
  assert.match(script, /const pending = !locked && releasePending\(beat\);[\s\S]*?\$\{pending \? dropLockedHTML\(\) : previewHTML\(beat\)\}/, "a claimed beat keeps its player");
  assert.match(script, /<div class="vinyl-record" aria-hidden="true">/, "a claimed beat keeps its vinyl record");
  assert.match(script, /detailCard\.querySelector\('\.vinyl-record'\)/, "the record reveal runs on every beat page");
  assert.match(script, /catalog-tile--exclusive-locked/, "the catalog tile carries its own secured modifier");
});

test("the catalog remembers the visitor's scroll position for the trip back", () => {
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  assert.match(script, /CATALOG_SCROLL_KEY = "kyrolll_catalog_scroll"/);
  assert.match(script, /sessionStorage\.setItem\(CATALOG_SCROLL_KEY/);
  assert.match(script, /sessionStorage\.getItem\(CATALOG_SCROLL_KEY/);
  assert.match(script, /window\.scrollTo\(\{ top, behavior: "instant" \}\)/);
  assert.match(script, /history\.scrollRestoration = "manual"/);
});

test("every beat is pressed from its own cover, and the beat page keeps a sticky way back", () => {
  const window = {};
  const catalogContext = vm.createContext({ window });
  vm.runInContext(readFileSync(new URL("./catalog.js", import.meta.url), "utf8"), catalogContext);
  const beats = window.KYROlll_CATALOG;
  assert.equal(beats.length, 14, "the fourteen pressings come from the fourteen beats");
  beats.forEach((beat) => {
    assert.equal(beat.vinylVariant, undefined, `${beat.slug}: no hand-assigned variant — the cover is the pressing`);
    assert.match(beat.img, /^assets\/.+\.(?:png|jpe?g|webp)$/i, `${beat.slug}: the beat carries the cover the palette is read from`);
  });
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.vinyl-record \{[^}]*url\("assets\/vinyl-classic\.png"\)/, "every record paints the photographed pressing");
  assert.match(css, /\.vinyl-record \{[^}]*center \/ contain no-repeat/, "the photographed disc fills its square box");
  assert.match(css, /\.vinyl-record__logo-frame \{[^}]*left: 50%/, "the logo frame is centred on the label");
  assert.match(css, /\.vinyl-record__logo-frame \{[^}]*transform: translate\(-50%, -50%\)/, "the logo frame is centred on the label");
  assert.match(css, /\.vinyl-record__logo-frame \{[^}]*width: 30%/, "the label plate covers the photographed label");
  assert.doesNotMatch(css, /animation: vinylCenterSpin|@keyframes vinylCenterSpin/, "the centre label is a static print, never a spinning logo");
  assert.doesNotMatch(css, /\.vinyl-record__rim|--vinyl-rim-|conic-gradient\(\s*from 215deg/, "no synthetic rim or rim palette remains");
  assert.doesNotMatch(css, /--vinyl-(body|label|marble|vein|flake|groove)-/, "the record takes no cover-derived colour");
  assert.doesNotMatch(css, /\.vinyl-record--(white|gold-rim|sage-white-rim|ice-silver-rim|rage-fire-rim|graffiti-splatter)/,
    "the retired per-beat modifier classes are gone");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /id="all-beats-link"[^>]*aria-label="Back to all beats"/, "the beat page carries a labelled ALL BEATS control");
  assert.doesNotMatch(html, /vinyl-palette/, "the retired palette module is no longer loaded");
  assert.match(html, /class="site-header__flower"[^>]*>[\s\S]{0,160}?kyrolll-logo\.png/, "the site header carries the brand logo");
  assert.doesNotMatch(html, /class="yx-focus__flower/, "the focused record adds no second flower");
  assert.doesNotMatch(html, /petals\.js|yx-petals/, "the ambient petal canvas is gone");
  assert.doesNotMatch(html, /class="logo-stage"/, "the archive no longer mounts a second WebGL flower");
  assert.doesNotMatch(html, /<div class="logo-stage[^>]*data-vinyl-flower="true"/, "the centre label no longer mounts the live 3D flower");
  assert.match(html, /<img class="vinyl-record__logo"[^>]*src="assets\/kyrolll-flower-label\.png"/, "the beat card's record shows the original flower logo as a plain image");
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  // The label is the beat page's own artwork, so it is fetched on the spot and
  // decoded synchronously: lazy + async decoding left the plate blank until the
  // flower's decode landed, which is the "logo disappears" the store shipped.
  for (const [name, markup] of [["index.html", html], ["script.js", script]]) {
    assert.match(markup, /class="vinyl-record__logo"[^>]*fetchpriority="high"[^>]*decoding="sync"/,
      `${name}: the label is high priority and decoded synchronously`);
    assert.doesNotMatch(markup, /class="vinyl-record__logo"[^>]*loading="lazy"/,
      `${name}: the label is never lazy-loaded`);
  }
  // The reveal moves the record and nothing else — a disc that faded in left the
  // print arriving semi-transparent, so the tuck suppresses paint instead.
  assert.doesNotMatch(css, /\.vinyl-record \{[^}]*transition:[^}]*opacity/,
    "the disc's reveal never transitions its opacity");
  assert.match(css, /\.js \.beat-detail:not\(\.vinyl-open\) \.vinyl-record \{[^}]*visibility: hidden/,
    "a tucked disc suppresses its paint, gated on the script that will release it");
  assert.doesNotMatch(css, /\.beat-detail:not\(\.vinyl-open\) \.vinyl-record \{[^}]*opacity: 0/,
    "the label print is never faded in");
  assert.match(css, /\.vinyl-record__logo \{[^}]*opacity: 1/,
    "the label print is pinned opaque whatever the disc is doing");
  assert.match(script, /allBeatsLink\.setAttribute\("data-beat-back", ""\)/, "the return control is wired in script.js");
  assert.match(script, /if \(!restoreCatalogScroll\(\)\)/, "the return control restores the saved catalog offset");
});

test("the built-in support desk is wired on every page and posts only the three core fields", () => {
  const support = readFileSync(new URL("./support.js", import.meta.url), "utf8");
  const pages = ["index.html", "download.html", "support.html"]
    .map(name => [name, readFileSync(new URL(`./${name}`, import.meta.url), "utf8")]);
  pages.forEach(([name, html]) => {
    assert.match(html, /class="(?:footer__support|site-footer__support)"[^>]*data-support-open/, `${name}: SUPPORT opens the in-page desk`);
    assert.doesNotMatch(html, /href="mailto:/, `${name}: the footer never hands over a mail app`);
    assert.match(html, /<script src="support\.js\?v=\d+"><\/script>/, `${name}: the desk script is loaded`);
  });
  assert.match(pages[2][1], /data-support-inline/, "support.html mounts the desk inline");
  assert.match(support, /var SUPPORT_ENDPOINT = "https:\/\/formspree\.io\/f\/mrpplrlg"/, "the desk posts to the kyrolll — SUPPORT TICKETS form");
  assert.doesNotMatch(support, /mvkkkoew/, "the desk never contacts the free-download form");
  const catalog = readFileSync(new URL("./catalog.js", import.meta.url), "utf8");
  const downloads = readFileSync(new URL("./downloads.js", import.meta.url), "utf8");
  assert.match(catalog, /https:\/\/formspree\.io\/f\/mvkkkoew/, "free downloads stay on the FREE DOWNLOADS form");
  assert.doesNotMatch(catalog, /mrpplrlg/, "the download config never reaches the support form");
  assert.doesNotMatch(downloads, /mrpplrlg/, "the download layer never reaches the support form");
  assert.match(support, /"Accept": "application\/json", "Content-Type": "application\/json"/, "the desk posts JSON");
  ["email", "subject", "message"]
    .forEach(field => assert.match(support, new RegExp(`\\b${field}:`), `the payload carries ${field}`));
  /* The desk's fallback payload is the three fields and nothing else. Its
     Supabase ticket may carry a small context record instead, and that record
     lives in its own object, never in `payloadFor`. */
  const fallbackPayload = (support.match(/function payloadFor\(data\) \{[\s\S]*?\n  \}/) || [""])[0];
  assert.ok(fallbackPayload, "the desk still has one fallback payload builder");
  ["form", "submittedAt", "page", "referrer", "device", "viewport", "language"]
    .forEach(field => assert.doesNotMatch(fallbackPayload, new RegExp(`\\b${field}:`), `the payload drops the ${field} metadata`));
  assert.match(support, /MESSAGE SENT SUCCESSFULLY \/\/ WE WILL GET BACK TO YOU SOON/, "the desk confirms the send professionally");
  assert.doesNotMatch(support, /support-categor|<select/i, "the desk offers no category dropdown");
  ["support-email", "support-subject", "support-message"]
    .forEach(field => assert(support.includes(field), `the desk renders the ${field} field`));
});

test("the footer carries the five official profiles as quiet text links", () => {
  ["index.html", "download.html", "support.html"].forEach((name) => {
    const html = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const footer = (html.match(/<footer[\s\S]*?<\/footer>/) || [""])[0];
    const anchors = footer.match(/<a href="https:\/\/[^"]+"[^>]*target="_blank"[^>]*>[^<]+<\/a>/g) || [];
    assert.equal(anchors.length, 5, `${name}: five official profiles are linked`);
    ["youtube", "instagram", "facebook", "tiktok", "x"].forEach((network) => {
      assert(anchors.some(anchor => anchor.includes(`${network}.com`)), `${name}: the ${network} link is present`);
    });
    anchors.forEach(anchor => {
      assert.match(anchor, /rel="noopener noreferrer"/, `${name}: every profile opens safely`);
      assert.doesNotMatch(anchor, /#ff0033|#25f4ee|#fe2c55|kyro-ig-gradient/, `${name}: no brand colour survives in the footer`);
    });
    assert.match(html, /href="https:\/\/www\.instagram\.com\/kyrolll00\/"[^>]*>INSTAGRAM<\/a>/, `${name}: Instagram opens @kyrolll00`);
    assert.match(html, /href="https:\/\/www\.facebook\.com\/profile\.php\?id=61596994847075"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>FACEBOOK<\/a>/,
      `${name}: Facebook opens the official profile and reads FACEBOOK`);
    assert.match(html, /href="https:\/\/www\.tiktok\.com\/@kyrolll00"[^>]*>TIKTOK<\/a>/, `${name}: TikTok opens @kyrolll00`);
    assert.match(html, /href="https:\/\/x\.com\/KYROlll00"[^>]*>X<\/a>/, `${name}: X opens @KYROlll00`);
  });
});

test("every record is the same photographed pressing with the original flower logo dead centre", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.vinyl-record \{[^}]*url\("assets\/vinyl-classic\.png"\) center \/ contain no-repeat/,
    "the disc is the supplied photograph, cut to the disc");
  assert.doesNotMatch(css, /transparent 0 96\.2%|linear-gradient\(118deg/,
    "no synthetic lead-in band or room-light sheen is painted over the photograph");
  const frame = css.slice(css.indexOf('.vinyl-record__logo-frame {'), css.indexOf('.vinyl-record__logo-frame .logo-stage {'));
  assert.match(frame, /top: 50%/, "the flower frame is centred vertically on the label");
  assert.match(frame, /left: 50%/, "the flower frame is centred horizontally on the label");
  assert.match(frame, /transform: translate\(-50%, -50%\)/, "the flower frame is centred on the label");
  assert.match(frame, /width: 30%/, "the label plate covers the photographed label");
  assert.match(frame, /background: #000000/, "the plate is the logo's own solid black");
  assert.match(frame, /border-radius: 50%/, "the plate is the label's circle");
  assert.match(frame, /overflow: hidden/, "the frame crops the artwork to the circle");
  assert.doesNotMatch(css, /vinylCenterSpin|filter: drop-shadow\(0 0 4px rgba\(122/, "the label takes no spin and no colour filter");
  assert.doesNotMatch(css, /\.vinyl-record__rim|--vinyl-rim-|conic-gradient/, "no synthetic rim palette survives");
});

test("a beat link lands with the return rail already pinned at the top", () => {
  const script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  assert.match(script, /const target = Math\.max\(0, top\);[\s\S]*?window\.scrollTo\(\{ top: target, behavior: "instant" \}\)/, "the beat page landing is an instant window.scrollTo");
  assert.match(script, /const navHeight = nav && !nav\.hidden \? nav\.getBoundingClientRect\(\)\.height : 0/, "the landing offsets by the pinned rail");
  assert.doesNotMatch(script, /card\.scrollIntoView/, "the landing no longer defers to scrollIntoView");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.beat-navigation \{[^}]*position:\s*sticky/, "the rail is sticky");
  assert.match(css, /\.beat-navigation \{[^}]*top:\s*0/, "the rail pins to the very top");
});

function setup() {
  const listeners = new Map();
  const root = {
    addEventListener: (type, callback) => listeners.set(type, callback),
    emit: (type, target) => listeners.get(type)?.({ target })
  };
  const controller = new BeatPreviewPlayer(root);
  function track(title) {
    const element = () => ({
      attributes: {}, style: { setProperty() {} },
      setAttribute(name, value) { this.attributes[name] = value; }
    });
    const button = element(), seek = element(), time = element(), status = element();
    const player = {
      dataset: { title, state: "idle" },
      querySelector: (selector) => ({
        audio, ".beat-preview__toggle": button, ".beat-preview__seek": seek,
        ".beat-preview__time": time, ".beat-preview__status": status
      })[selector]
    };
    const audio = {
      paused: true, ended: false, duration: NaN, currentTime: 0, dataset: {},
      matches: (selector) => selector === ".beat-preview__audio",
      closest: () => player,
      pause() { this.paused = true; root.emit("pause", this); },
      load() { this.error = null; },
      play() {
        this.paused = false;
        root.emit("play", this);
        return new Promise((resolve, reject) => {
          this.resolve = () => { root.emit("playing", this); resolve(); };
          this.reject = reject;
        });
      }
    };
    button.closest = () => player;
    seek.closest = () => player;
    seek.matches = (selector) => selector === ".beat-preview__seek";
    return { audio, button, seek, time, status, player };
  }
  return { root, controller, track };
}

test("switching previews pauses pending playback and ignores its late rejection", async () => {
  const { controller, track } = setup();
  const first = track("First"), second = track("Second");
  const pendingFirst = controller.toggle(first.audio);
  assert.equal(first.button.attributes["aria-pressed"], "true");
  const pendingSecond = controller.toggle(second.audio);
  assert.equal(first.audio.paused, true);
  assert.equal(first.button.attributes["aria-pressed"], "false");
  first.audio.reject(new Error("Interrupted"));
  second.audio.resolve();
  await Promise.all([pendingFirst, pendingSecond]);
  assert.equal(controller.active, second.audio);
  assert.equal(second.player.dataset.state, "playing");
  assert.equal(first.player.dataset.state, "idle");
  await controller.toggle(second.audio);
  assert.equal(second.audio.paused, true);
  assert.equal(controller.active, null);
});

test("progress, seeking, completion and replay follow the actual audio timeline", async () => {
  const { root, controller, track } = setup();
  const item = track("Timeline");
  const pending = controller.toggle(item.audio);
  item.audio.resolve();
  await pending;
  item.audio.duration = 80;
  item.audio.currentTime = 20;
  root.emit("loadedmetadata", item.audio);
  assert.equal(item.seek.disabled, false);
  assert.equal(item.seek.value, 25);
  assert.equal(item.time.textContent, "0:20 / 1:20");
  item.seek.value = 75;
  root.emit("input", item.seek);
  assert.equal(item.audio.currentTime, 60);
  item.audio.currentTime = 80;
  item.audio.ended = true;
  item.audio.paused = true;
  root.emit("ended", item.audio);
  assert.equal(controller.active, null);
  assert.equal(item.button.attributes["aria-pressed"], "false");
  const replay = controller.toggle(item.audio);
  assert.equal(item.audio.currentTime, 0);
  item.audio.resolve();
  await replay;
});

test("failed files remain retryable, and stopping cancels a late playback event", async () => {
  const { root, controller, track } = setup();
  const item = track("Missing file");
  const pending = controller.toggle(item.audio);
  item.audio.reject(new Error("Unsupported file"));
  await pending;
  assert.equal(controller.active, null);
  assert.match(item.status.textContent, /UNAVAILABLE/);
  item.audio.error = { code: 4 };
  const retry = controller.toggle(item.audio);
  assert.equal(item.audio.error, null);
  controller.stop();
  item.audio.resolve();
  await retry;
  assert.equal(item.audio.paused, true);
  assert.equal(item.button.attributes["aria-pressed"], "false");
  root.emit("error", item.audio);
  assert.equal(item.player.dataset.state, "error");
});

test("every beat saves its WAV and tracked stems under the full studio filename", () => {
  const { window } = catalogContextFor();
  const catalog = window.KYROlll_CATALOG;
  // The same studio-name rule `downloads.js` applies on the way out.
  const callName = (beat) => {
    const short = String((beat && beat.shortTitle) || "").trim();
    if (short) return short.toUpperCase();
    const tail = String((beat && beat.title) || "").trim().split(/\s+-\s+/).pop() || "";
    return String(tail || (beat && beat.slug) || "BEAT").toUpperCase();
  };
  catalog.forEach((beat) => {
    const stem = "kyrolll - " + callName(beat) + " (" + beat.bpm + " BPM - " + String(beat.key).toUpperCase() + ")";
    const items = window.KYROlll_HELPERS.deliverablesFor(beat.id, "exclusive");
    const wav = items.find((item) => /\.wav$/i.test(item.file));
    const zip = items.find((item) => /\.zip$/i.test(item.file));
    assert(wav, `${beat.slug}: the exclusive license hands over a WAV`);
    assert(zip, `${beat.slug}: the exclusive license hands over tracked stems`);
    assert.equal(wav.name, stem + ".wav", `${beat.slug}: the WAV saves under the full studio name`);
    assert.equal(zip.name, stem + " - TRACKED STEMS.zip", `${beat.slug}: the stems save under the full studio name`);
    // The asset slug may differ from the save name, but it still has to point at
    // a real WAV / stems archive in the store's release.
    assert.match(wav.file, /^https:\/\/github\.com\/KYROllll\/KYROlll\/releases\/download\/media-v1\/[A-Za-z0-9._-]+\.wav$/,
      `${beat.slug}: the WAV points at a release asset`);
    assert.match(zip.file, /^https:\/\/github\.com\/KYROllll\/KYROlll\/releases\/download\/media-v1\/[a-z0-9-]+-stems\.zip$/,
      `${beat.slug}: the stems point at a release asset`);
  });
});

test("the media relay is what lets a cross-origin WAV keep the studio name", () => {
  const downloads = readFileSync(new URL("./downloads.js", import.meta.url), "utf8");
  assert.match(downloads, /window\.KYROlll_MEDIA_RELAY/, "the store reads the deployed relay URL");
  assert.match(downloads, /RELAY_BASE \+ "\?url="/, "remote assets are relayed for an exact Content-Disposition name");
  assert.match(downloads, /relayBase\(\)/, "the relay can be overridden for testing");
  const worker = readFileSync(new URL("./worker/media-relay.js", import.meta.url), "utf8");
  assert.match(worker, /content-disposition.*filename/, "the Worker sets the exact filename");
  assert.match(worker, /KYROllll\/KYROlll\/releases\/download\//, "the Worker only relays the store's own release");
  assert.match(worker, /probe/, "the Worker answers the store's probe");
});
