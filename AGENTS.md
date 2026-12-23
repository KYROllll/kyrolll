# AGENTS.md — running the kyrolll store in the Base44 sandbox

Repo-local notes that are not obvious from the manifests. Everything here is
about *running* the app in this sandbox, not about the app's own behaviour.

## Shape of the app

- **Storefront** — plain static files (`index.html`, `download.html`, `support.html`,
  `style.css`, `storefront.js`, `script.js`, `catalog.js`, `downloads.js`,
  `download-page.js`, `preview-player.js`, `header-offset.js`, `assets/*.min.js`) served by
  `server.mjs` on port 8080. The home is the archive grid; beat links keep the detailed card. No bundler,
  no runtime dependencies: `server.mjs` is pure Node `http`, so edits to HTML/CSS/JS show
  up on a browser reload with no rebuild.
- **No backend and no secrets.** Every beat is 100% free: there is no cart, no
  checkout, no payment gateway, no worker and no server-side state. Supabase is used only
  as a service — Auth for the 6-digit gate codes and the `drop_subscribers` table for the
  drop opt-ins (see the subscriber section below) — and only its public URL and publishable
  key ever reach the browser.
  `catalog.js` holds the shared data (beats plus the single exclusive license package) and
  `downloads.js` — with `download-page.js` for the landing page — is the whole
  "commerce" layer: the "DOWNLOAD FREE" trigger opens the single exclusive license option, and every
  package then sits behind the same two-step gate — an email address, then acceptance of the
  license — with no social like, follow or subscribe step. **Gate input is never written down** —
  no address, no unlock set, no signature and nothing prefilled. The storefront's two durable
  records are the catalog scroll offset in `sessionStorage` (`kyrolll_catalog_scroll`, tab-only
  and gone when the tab closes) and the `localStorage` cache of the global exclusive-claims
  register (`kyrolll_exclusive_claims`, below — the authoritative copy lives in
  `data/exclusive-claims.json` and on the claim bus): the first lands the trip back from a beat
  where the visitor left, the second retires a claimed beat on every device and remembers its
  anonymous buyer. The only other memory is a
  plain in-page `Map` in `downloads.js` (`grants`): a package passed in *this* page view is
  not asked for twice, and the map dies with the page, so a reload, a new tab or a shared
  link always asks again from scratch. The one thing that can leave the browser is the
  address the visitor submits, which is posted to the newsletter provider (below).
- **Brand casing.** The wordmark is `kyrolll`, lowercase throughout, and it is **not** subject
  to the page-wide uppercase. Every other visible
  string — headlines, buttons, labels, gate copy, form fields and their placeholders, catalog
  blurbs and package names, file names, the support page — is authored in ALL CAPS, and `html
  { text-transform: uppercase }` is the backstop for every text node
  (`input`/`textarea`/`select`/`button` and `::placeholder` are set explicitly too, because
  Safari does not reliably inherit the casing into form controls). `.brand-name` is the casing
  opt-out for live text: it declares `text-transform: none` so the transform can never shout the
  lowercase wordmark into uppercase. The wordmark itself is the supplied graphic, not typeset
  text — the entry screen, `.site-brand__mark` (header) and `.site-footer__brand img` all print
  `assets/kyrolll-wordmark.png` (see below), so no transform can reach them. Only the *value* a visitor types keeps its
  own casing — it is what travels to the provider and into the flow URL — while everything
  rendered is shouted in the brand voice. In the PDF most strings go through `toAscii`
  (`license-pdf.js`), which uppercases before it sanitises; the brand wordmark, license serial,
  producer credit, footer support address and store domain use `toAsciiExact` (or literal
  drawing) and keep their authored lowercase `kyrolll` case. The page and the
  certificate therefore share the same `kyrolll` wordmark, and `.license-cert__serial` /
  `.gate-serial__id` carry `text-transform: none` for the id.
- **One typeface: the storefront is set in a code monospace.** `--font-mono`
  (`JetBrains Mono` → `Space Mono` → `Fira Code` → `IBM Plex Mono` → `ui-monospace` → the
  platform mono) on `:root` is the only family in `style.css`; `body` sets it and every
  other rule reads the token or inherits, so headings, buttons, track titles, card
  metadata, numbers, navigation and the focus sheet cannot drift back to a sans stack.
  No font file is shipped and no font is fetched: the platform mono is the guaranteed
  floor. Because mono carries its own sidebearings the display tracking is only
  `-0.02em` (a deeper sans-style tracking collides glyphs), the 7 px metadata labels sit
  at 8 px for legibility, and display weights stop at 700 — a synthetic 800/900 smears a
  monospace face. **The wordmark is the one exception, and it covers every instance of the
  name.** Every standalone mark — the entry screen's wordmark, the header `.site-brand__mark`
  and the footer signature `.site-footer__brand img` — is the official wordmark graphic
  (`assets/kyrolll-wordmark.png`), so it is the brand's own lettering by construction and never
  a typeset stand-in. The inline `.brand-name` spans (the archive eyebrows, the `PRODUCED BY
  kyrolll` foot, the `© 2026 kyrolll` line and the download page's `← kyrolll STORE`) stay live
  text in the brand's bespoke cut — `"Helvetica Neue", Helvetica, Arial, sans-serif`, weight
  800, `.3em` tracking — because an image inside an 8 px sentence would not read. The legacy
  `.brand-wordmark` display face is no longer loaded by any page. Do not point live brand text
  at `var(--font-mono)`, and wrap a new inline mention in `<span class="brand-name">` rather
  than styling the sentence around it.
- **The wordmark is one supplied graphic, used everywhere it appears.**
  `assets/kyrolll-wordmark.png` is the official `kyrolll` cut from `kyrolll 0001.tiff` on the
  designer's Desktop, converted with its pixels untouched: the white ink became alpha, the
  near-black plate was dropped and the lowercase mark was tight-cropped (429 × 100 px) so it
  floats on any black field with no rectangle around it. The entry screen, the header and the
  footer all print that one file. The PDF embeds the same lowercase artwork as
  `assets/kyrolll-0001.jpg` (719 × 196 px, `/Im2`, keyed to the certificate's `#0B0B0B` field
  and cropped to its ink at load), so the page and the certificate wear the same mark. Use the graphic for a new standalone wordmark;
  do not re-type `kyrolll` in CSS type.
- **The category headers glitch on a slow clock.** `.yx-title` (the view heading, e.g.
  `FREE BEATS`) and the active `.site-nav__link` run `yxGlitchTitle` / `yxGlitchNav`:
  one shared 7 s `steps(1, end)` cycle that is clean for six seconds, tears for ~120 ms
  around 72 % (two offset text-shadows, red left / cyan right, plus a 1–3 px horizontal
  jitter) and blinks once more at 79 %. It is painted on the glyphs — no extra markup,
  no `data-text` copy and no pseudo-element — so a title whose text changes with the
  view (`FREE BEATS` → `ORIGINAL ARTWORK`) always glitches the current word. The
  colours live in their own marked palette block (below), reduced motion sets
  `animation: none`, and `.motion-paused` drops the animation rather than freezing a
  half-torn frame. Do not lengthen the burst or widen the split: it is meant to read as
  the terminal re-syncing, not as decoration.
- **One palette for the store's own paint — with two isolated colour exceptions.** The
  storefront is pitch black `#000000` / `#040404`, pure white `#FFFFFF` and silver `#888888`, with the
  original neon-green / vivid-pink glitch palette isolated to the hero tagline and heart. Every
  colour literal outside the deliberately marked palette sections is an equal-channel grey, and
  the `theme-color` metas are `#000000`. The **second** marked section is the category headers'
  cyber glitch (`yxGlitchTitle` / `yxGlitchNav`, `=== THE BRAND CYBER-GLITCH PALETTE ===`); its
  red / cyan text-shadow split is the only hue the archive itself paints, it exists only for the
  brief burst frames of the 7 s cycle, and both the stylesheet audit and the computed-style
  `noHue` sweep skip its two surfaces the same way they skip `.brand-tagline`. The beat cover art is **not** filtered: the catalog tiles and the beat detail show
  the supplied covers in their original colour. The same is true of the brand marks:
  `body > canvas` (the falling brush X), `.footer__logo`, `.brand-wordmark__mark`,
  `.vinyl-record__logo` and both watermark images paint in the colour they were drawn in — the
  warm brown of the brush marks included — so no `grayscale()`/`saturate()` belongs in any of
  their chains. The footer's social marks are **pure black-and-white**: each anchor is a
  transparent tap target whose inline SVG is painted entirely in `currentColor` (white), with
  no tile, border, fill or glow behind it, so the icon sits directly in the footer's black
  field and the computed-style hue audit needs no `.footer__social` exemption. The vinyl disc is the one other coloured
  surface, and it keeps the stylesheet neutral too: `.vinyl-record` paints the supplied studio
  photograph (`assets/vinyl-classic.png`), so the tan centre label and the disc's real
  speculars are image pixels, never colour literals in `style.css`. One asset serves every
  beat — there is no palette module, no `--vinyl-*` colour property and no generated rim — and
  the only thing painted over the disc is the spinning flower. `npm run build:brand` (which needs `sharp`) still owns the raster brand
  files and is still the only thing that may re-cut them. The generated PDF is equal-channel by
  construction (`license-pdf.js`), and the brand-design test asserts both halves: it reads
  every colour out of the PDF bytes and every colour literal outside the tagline's marked
  stylesheet section, and it asserts the covers keep their colour, that every record paints
  the same photographed disc with the flower dead centre on its label, and that no synthetic
  rim, splash or label pseudo-element is painted. Keep any new CSS accents scoped to those marked exceptions;
  all other storefront styling stays neutral.
- **The gate is inline, never a dialog.** There is no `.gate-modal`, no backdrop, no overlay
  and no page lock: a package expands a `.gate-panel` inside its own `[data-gate-host]` slot
  (the focus sheet's `.yx-focus__gate`, the beat card's `.beat-detail__gate`, the download
  page's `.download-gate`), and the page keeps scrolling around it. `downloads.js` measures
  the panel, pins the slot to `height: 0` and eases it open to that height before releasing it
  to the content's own height, so the form unfolds out of the package row; CANCEL collapses it
  again and the slot is left exactly as it was. The chosen `.yx-pack` row stays lit with its
  arrow turned down while its gate is open. The gate is a phone citizen still: inputs render
  at 16px, every control on the path carries `touch-action: manipulation` (no 300 ms
  double-tap-zoom wait) while the signature pad keeps `touch-action: none` (it owns the
  gesture), and the sheet's own scroll container carries the taller REVIEW & SIGN stage. The
  gate has exactly **one exit — its CANCEL button**: there is no outside field to tap and no
  Escape handler (`html.gate-open` only records that a gate is open, it locks nothing), so a
  stray tap or key can never close a gate or wipe a step in progress. The support desk keeps
  its own `.support-modal` dialog; that is the only remaining overlay in the store.
- `hero-intro.js` drives the hero scroll storytelling: it publishes a 0 → 1
  scroll progress onto `.brand-hero` as the `--hero-p` custom property (all hero
  movement is `calc()`-ed from it in CSS) and reveals the sections below the fold.
  It honours reduced motion and the shared `motion-toggle` event, so pausing
  motion freezes the parallax as well.

## How it is wired here

- `docker-compose.base44.yml` runs a single service, `web` (`node server.mjs`,
  host port 3000 → container 8080). It bind-mounts the checkout and runs live
  from source. There is no worker service any more — the storefront's only cross-origin
  call is the newsletter POST, which the provider answers with CORS headers, so nothing
  needs a second port or a proxy.

## Built assets (`assets/*.min.js`)

`assets/brand-logo.min.js` and `assets/background-x.min.js` are esbuild bundles of
`brand-logo.js` / `background-x.js`. `esbuild` is a root devDependency
(`package.json`), so after `npm install` a single bundle rebuilds with `npx`:

```bash
npx esbuild background-x.js --bundle --minify \
  --format=esm --target=es2020 --legal-comments=eof --outfile=assets/background-x.min.js
```

Bump the `?v=N` query on the matching `<script>` tag in `index.html` afterwards.

The same rule covers the storefront's own `style.css` and hand-written scripts
(`downloads.js`, `script.js`, …): the `?v=N` query is the **only** cache-buster, so an
edit that ships without bumping it is invisible to every browser that already holds the
old URL. Bump the matching tag on **all** pages that link it — `index.html`,
`download.html` and `support.html` each carry their own copy, and the three drifting
apart is how `style.css?v=128` outlived the drawer fix that shipped in `style.css` after
it. A version only ever needs to move forwards.

`server.mjs` also answers `.html`, `.js`, `.mjs` and `.css` with
`Cache-Control: no-cache`, so the preview server revalidates the page and its scripts on every
load; the `?v=N` query remains the cache-buster that travels to a static host (GitHub Pages has
no `server.mjs`). Never add a Service Worker for this: the store's only durable records are the
tiny, explicit scroll offset and the exclusive-claims cache, and it should not start caching its
own assets.

`assets/brand-logo.min.js` bundles `three` (r186) plus one `three/addons` helper
(`BufferGeometryUtils`'s `mergeVertices`). It **can** be rebuilt here — install the
matching three in a throwaway directory, build there so `three` resolves, and let the same
esbuild write the repo's asset:

```bash
mkdir -p /tmp/rebuild && cd /tmp/rebuild && cp /app/brand-logo.js . \
  && npm install three@0.186.1 esbuild@0.28.2 --no-audit --no-fund \
  && ./node_modules/.bin/esbuild brand-logo.js --bundle --minify \
     --format=esm --target=es2020 --legal-comments=eof --outfile=/app/assets/brand-logo.min.js
```

Run on the **unmodified** `brand-logo.js` that command reproduces the committed bundle
byte-for-byte as long as `three` matches the pin (`cmp` is the check), so the toolchain is
reproducible and a source edit can be shipped with confidence. Bump the `?v=N` query on the
matching `<script>` tag in `index.html` afterwards — and remember `brand-logo.js` without a
rebuild changes nothing. `npm run build:brand` regenerates the *images* and both bundles,
and it needs `sharp`, which this sandbox does not install. `background-x.js` has no
dependencies and rebuilds with the esbuild line above.

## Logo hand-off (still image → live 3D)

The hero shows `assets/kyrolll-flower-rest.png` until the WebGL flower has painted its
first frame, then cross-fades (`style.css`, `.logo-stage.is-ready`). That still is not a
separate artwork: it is a frame the 3D flower itself rendered at its resting pose,
captured at 2x from a 1040px stage with the transparent background kept, so it lands 1:1
on the 520px hero stage. Because the image already sits exactly where the renderer draws
the flower, `.logo-fallback` carries **no padding and no transform** — adding either
would offset the still against the 3D at the hand-off — and the .4s cross-fade is long
enough that the change reads as the material settling, not one image replacing another.
`.logo-stage` also carries a base `drop-shadow` equal to `logoBreathe`'s 0% frame so the
1.6s-delayed loop cannot pop a halo on. Keep those details in step if the logo changes.

The flower is never shown assembling itself: every petal is visible from the renderer's
very first frame, so the still → canvas hand-off swaps two resting flowers.
`brand-logo.js` still exposes a proportional `window.KYROlll_FLOWER_PROGRESS(p)` reveal for
callers that want it, but nothing drives it during a load.

**Every flower on the page turns on one shared clock.** All stages — the preloader's flower and
the hero's — are painted by a single rAF loop (`flowerLoop`) from one `elapsed` value, so they are
always at exactly the same angle: the pose the veil lifts off is the pose the hero carries on
with, with no jump, no half-turn and no drift between two independent render loops. The clock only
starts once every stage has reported its first paint (`stagePainted()`, also called when a stage
fails so one dead flower can never hold it back) plus a 450 ms hold; before that `elapsed` is 0,
which is exactly the pose the still image shows. `paused` / `document.hidden` freeze the shared
clock for every flower at once, and the drifting rim light only starts with the rotation, so the
hand-off pixels do not move either. That shared clock belongs to the hero and the preloader
only: a vinyl centre label is not a WebGL stage at all (see the vinyl section — it is the
original flower logo image, printed flat and static), so nothing on the record joins
`flowerLoop`.
A stage that shipped with the page joins the initial pass, which is why
`stagePainted()` is gated on `initialHosts`. The
veil's `logoBreathe` glow stays cancelled (`.preloader .logo-stage { animation: none }`)
and the still → canvas cross-fade stays cancelled for the veil flower
(`.preloader .logo-stage canvas, .preloader .logo-fallback { transition: none }`) — the canvas
joins at the resting pose, so that swap is invisible.

The opening of that turn is eased. `paintFlower` reads its three angles through `easedRotation`
instead of straight off the clock, so the flower leaves the resting pose from a standstill and
eases up to full speed (rate `1 - e^(-t/1.2s)`, `START_RAMP_S`) — at full speed out of a still
frame the flower lurched. `SPIN_SIGN = 1` sends the flower's near side to the right, the
left-to-right direction the storefront's type reads in; the preloader's flower and the hero's
share this one clock, so both open the same way. The resting pose is already angled a little to
the left of face-on (`object.rotation.y = -.22`), so the opening sweeps that lean back through
face-on (about 2s in) before turning past it; the flower therefore reads as near face-on for
the first seconds and reaches edge-on around 8s. The pose at `elapsed` 0 is still exactly the
resting pose, so this leaves the still → canvas hand-off and the captured
`kyrolll-flower-rest.png` valid. Reversing `SPIN_SIGN` is the whole of the direction: if it is
ever flipped back, re-check those two properties, since the mirrored turn reaches edge-on
sooner.

The preloader only lets its bar reach 100% once `complete()` holds: the page has finished loading
AND the hero flower has reported ready and built (a failed or timed-out flower is written off, and
`HARD_CAP_MS` remains the last-resort escape). Keep that in step with `.preloader__progress-bar`
carrying no CSS transition — the bar is eased from the same `preloader.js` rAF loop.

To re-capture the frame after the flower changes, serve a throwaway page from the repo
root that mounts a wide `.logo-stage` plus a `.motion-toggle` button, loads
`assets/brand-logo.min.js`, and then: wait for `is-ready`, hold ~480ms (the pose is still
the resting one), and grab `canvas` inside a `requestAnimationFrame` (the WebGL buffer is
only readable in the frame that drew it, which is why the loop must already be running),
then POST `toDataURL('image/png')` somewhere it can be saved. From the preview browser a
receiver on host port 9099 is only reachable through the proxy: take `location.origin`
and swap its `3000-` prefix for `9099-`. Delete the throwaway page afterwards.

## Every media wait wears the flower

`flower-spinner.js` turns the storefront's blank loading states into the brand. A cover
that is still fetching — the archive grid's `.yx-card__media`, the focused/zoom view's
`.yx-focus__art`, and the legacy `.catalog-tile__art` / `.beat-detail__artwork` —
gets a `.flower-spinner`: the **original flat logo mark**, `assets/kyrolll-logo-original.png`,
centred on a pure `#000000` plate with the cover itself held at `opacity: 0` until it is
decoded. That asset is the supplied `~/Desktop/KYROlll-LOGO.JPG` artwork itself (the white
flower and `<<` on black), extracted with its pixels untouched: luminance becomes alpha and
the mark is tight-cropped onto a 512 px square. It is a flat print — no glass, frost, blur
or drop-shadow; the header keeps its own `assets/kyrolll-logo.png` cut. The audio player
answers the same wait through CSS alone: `.beat-preview[data-state="loading"]` hides the
play glyph and paints the same mark inside `.beat-preview__toggle::after`. The Studio Tools
plug-in faceplate does the same: `.studio-media-load` holds the mark on the black frame
until `studio.js` marks `[data-studio-media]` `is-loaded`.

The helper is deliberately not a second WebGL scene: a cover can be held for
milliseconds, and building a renderer per image would cost far more than the wait it
covers. It also never fetches or stores anything — `load`/`error` are captured at the
document (they do not bubble, and capture also catches images a later grid render
inserts), `script.js` hands each freshly built legacy grid to `watch()`, and
`storefront.js` does the same for every archive/artwork render. The focused cover is
re-tracked with `refresh(focusArt)` because its `src` is rewritten on each open, so a
cold `?focus=` deep link still starts behind the flower while a cache hit is marked
settled without a flash. A settled container drops the node entirely, so a card at rest
carries no idle animation. An image the browser already holds (a cache hit, or one that
finished before the script ran) never shows a spinner at all; an image that fails clears
the wait and leaves the broken cover visible. The `brand-design.test.mjs` audit is
unaffected because the indicator is only painted while a fetch is genuinely pending. A
decorative image that lives inside a watched slot carries `data-flower-skip` (the claimed
card's seal does): otherwise its lazy arrival would mark the whole cover `is-loading` and
hide an already-painted cover behind a spinner.

The cover's frame is already a reserved square (`aspect-ratio: 1`) and the plate is
absolutely positioned, so the reveal moves nothing: the cover and the indicator cross-fade
over `.42s` on the same curve, on desktop and phone alike. The turn is
`flowerSpinnerTurn` (3s linear): a clean in-plane rotation of the flat mark — no
perspective, no 3D flip and no glow, so the logo stays sharp and whole at every frame. The
page's `motion-toggle` pauses it (`animation-play-state`), and
`prefers-reduced-motion: reduce` drops the animation to `none` so the mark simply holds
still. `flower-spinner.test.mjs` holds a cover and an audio file mid-fetch to
assert the indicator, its clock, its background image, the reduced-motion freeze and the
clean hand-off; `storefront.test.mjs` additionally holds the first archive cover and a
cold focused cover mid-fetch to assert the pure-black plate, the centred mark, the
unchanged square and the settled fade.

## The falling-X canvas is clamped by CSS, not re-measured in JS

`background-x.js` sizes its canvas from the page's measured height, so its value can be
left over from a taller transient state (the pre-rendered beat card before `script.js`
swaps it for a catalog tile, the 28px scroll-reveal transform). A canvas taller than the
page left a band of empty background open below the footer.
`body > canvas { height: 100% !important }` in `style.css` caps the canvas element to the
body's box, so it can never paint below the page; the bitmap keeps the JS measurement, so
a stale measurement only rescales the marks slightly.

Re-measuring with `document.body.offsetHeight` inside `resize()` was tried and reverted:
the clamp does not need it, and it did not make the sandbox smoke check any more reliable.

The renderer itself is deliberately cheap: the backing store is pinned to `dpr = 1` (the brush
marks are soft and translucent, so a retina canvas bought nothing), the sprite count is capped
at 32 and scales at one per 100 000 px², and the paint loop is capped at ~30 fps — the marks
drift slowly enough that the cadence is invisible. A `resize` that changes neither the width
nor the height by more than 48 px returns without touching the bitmap or reseeding: a phone's
address bar collapsing fires that event on almost every scroll frame, and reallocating a
page-tall canvas (or reshuffling every mark) there was the visible stutter.

## `will-change` is handed back when a reveal settles

`.reveal` is pre-promoted with `will-change: opacity, transform` while its slide-in is still
to come, and `.reveal.is-revealed` (and `.beat-page .reveal`) takes it back with
`will-change: auto`. That is compositor hygiene: **`will-change` makes an element a stacking
context**, and a layer held for the life of the page is a cost with no benefit once the slide
is over. (This used to be load-bearing — the drawer lived inside the card, so a `.reveal`
stacking context could trap its `z-index` and the footer painted over it. The drawer is now
mounted on `<body>` at `z-index: 999999`, in the root stacking context, so no ancestor's
stacking context can contain it. Keep the `will-change: auto` regardless: a bare
`.reveal.is-revealed` still promotes every settled section for the life of the page.)

## The marquee is the one surface that keeps its compositor layer

The ticker is a permanently animating strip, so it is the deliberate exception to the rule
above: both `.marquee-banner` and `.marquee-track` carry `will-change: transform` and a
`translate3d`/`translateZ(0)` promotion for the life of the page, and the banner adds
`contain: layout paint` so a scroll-time reflow elsewhere can never invalidate it. The
animation itself is a Web Animations `translate3d` keyframe at a constant px/s speed with
`easing: "linear"` and `iterations: Infinity`, so it runs on the compositor thread and never
touches layout. Nothing in `marquee.js` listens for `scroll`, and nothing syncs the strip to
scroll position — it runs on its own timeline, independent of the page.

The headline set is curated from the catalog, not hand-maintained: `marquee.js` walks the
catalog newest-first, gives each live beat a voice from a small `DROP_VOICE` bank (lead line,
studio note, tempo and key), announces a scheduled drop as `DROPPING SOON`, and derives the
live release count and `THE SELECTION` line from the same data. `marquee-items.js` holds only
the evergreen studio notes; adding a beat to `catalog.js` is the whole edit.

Two scroll-time hitches have been fixed and must not come back:

- **The banner is exempt from the section reveal** (`.marquee-banner.reveal` is forced
  `opacity: 1; transform: translateZ(0)`). An ancestor held at `opacity < 1` forces the whole
  strip into one render surface, which drops the ticker's own compositor animation for the
  length of the fade — and that fade is triggered by the very scroll that brings the strip into
  view. The marquee arrives settled instead.
- **`marquee.js` ignores a resize that does not change `innerWidth`.** A phone's address bar
  collapsing as you scroll fires `resize` with only the height changing, hundreds of times per
  scroll; rebuilding the track on each one (a synchronous re-layout plus a fresh animation) is
  what made the ticker stutter as the page scrolled. Only a real width change rebuilds.
- **The track carries no containment.** `.marquee-banner` owns `contain: layout paint`; a
  `contain: strict` on `.marquee-track` was tried and is a trap — `strict` includes *size*
  containment, so the track sized as if it had no contents and the whole ticker measured
  0 × 0 (an invisible strip under a 40px white banner) while every child still reported its
  text. If containment is ever added to the track, `layout paint` is the most it may take.
  `brand-design.test.mjs` asserts both: the banner's computed opacity is `1` and a
  height-only resize leaves the track's children untouched (a width change replaces them).

## The audio player is inert while it plays

`preview-player.js` writes to the scrub bar on every media event (`timeupdate` fires several
times a second): `seek.value`, the `--preview-progress` custom property behind the track's
gradient, and the time readout's text. `.beat-preview` and `.beat-preview__seek` therefore carry
`contain: layout style`, and the player is locked onto one permanent hardware layer with
`transform: translateZ(0)` + `backface-visibility: hidden` + `perspective: 1000px` +
`will-change: transform`. Those writes therefore never reflow the card or the sections around it
and no repaint can nudge the mobile player mid-playback. It is `layout` containment, **not
`paint`**, so the static playing glow is never clipped.

The frame itself never animates: there is **no sheen pseudo-element, no rotating border and no
animated shadow on the box**. The old masked conic ring rotated its whole (wide) rectangle, so its
long edges swept diagonally across the player's face and out past the box — the "spinning
indicator" breach — and the old `playerPulse` / `togglePulse` keyframes repainted a `box-shadow`
inside a `backdrop-filter`ed surface every frame (the documented cause of shimmer/jitter). The
playing state keeps a static border colour and a static box glow.

The luxe glow that remains is **the one beat-reactive layer, and it is not the frame**. A single
out-of-flow `.beat-preview::after` — an equal-channel white hairline ring, `inset: -1px` so its
border box lands exactly on the player's outer border box, `border-radius: inherit` so it stays
concentric at every breakpoint, with a static outer shadow for the ambient spill — carries the
light. While a preview plays,
`preview-player.js` reads the track through one shared `AudioContext` + `AnalyserNode` (cached per
element, because `createMediaElementSource` may only be called once) and writes the smoothed
**spectral flux** of the first 24 bins — the positive frame-to-frame rise, which spikes on kicks
and snares, rather than a loudness average that sat at ~0.85 and never moved — into the player's
`--beat-level` custom property; the ring's `opacity` is `calc()`-ed from it, so the pulse is the
music, not a CSS clock. The same level also lights the progress line itself:
`.beat-preview__seek-glow` is a sibling of the range, sized from the one
`--preview-progress` value `writeProgress` puts on `.beat-preview__details` (so the light ends
exactly where the range's painted fill ends), and its opacity and the head dot's `transform`
are `calc()`-ed from `--beat-level`. Only `opacity` and a compositor `transform` change, there
are no shadow keyframes, both layers are out of flow (so the 60-frame drift sample cannot see
them), and `will-change` is claimed only while the player actually plays. Under `prefers-reduced-motion` the rAF loop never starts and the ring holds
`0.5`; with Web Audio unavailable it rests at `0.34`; the `.motion-paused` class freezes the loop.
Nothing is required for playback — the audio element is never gated on the analyser. The time
readout is fixed-width: `13ch`
(`width` + `min-width`), `white-space: nowrap`, `tabular-nums` + `font-feature-settings: "tnum"`,
and `update()` only writes it when the string actually changed — so a ticking second or a duration
arriving can never change its measured width and move the player. Nothing here listens to `scroll`
— playback is driven entirely by the media element's own events.

The player's first tap is warmed ahead of the gesture: the beat page ships
`preload="auto"` (the home route's pre-rendered card stays on `metadata` and is removed
before it can fetch), and `preview-player.js` also starts the fetch on hover, focus or touch
(skipped on save-data and 2G), so `play()` opens from a buffered track rather than a cold
range request. Scrubbing writes `currentTime` synchronously — deferring it made the handle
feel detached — while the readout update is coalesced to one write per frame and
`__kyrolllScrubbing` stops `timeupdate` from snapping the thumb back under the finger until
`change` settles the frame.

The scrub handle is 8px inside a `border-radius: 999px` + `overflow: hidden` track, and
`.beat-preview__details` insets that track 4px from the player's chrome, so at 0 % and 100 % the dot
keeps clear air on every side instead of grazing the edge. `brand-design.test.mjs` asserts the
containment/transform/backface/perspective/will-change, the fixed 13ch readout, the absence of any
sheen or shadow keyframes, the handle/track contract, samples the player and its neighbours for 60
frames of playback and requires zero drift, and then scrolls the open drawer to prove its seam
never moves and its direction never flips.

## The vinyl record is one photographed pressing — the original flower logo printed on its label

Every beat plays the same record, and that record is a photograph. `.vinyl-record` paints
`assets/vinyl-classic.png` as `background: url(...) center / contain no-repeat`. The asset is
the supplied studio shot (`Unknown.jpeg`) cut to the disc's measured edge, re-centred on its
label and alpha-masked to a clean circle, so the surface is real rather than painted: the
dense concentric grooves, both soft speculars, the unrecorded lead-in band, the thin bright
perimeter edge and the photographic centre label with its spindle hole are pixels of that photograph.
`style.css` generates no rim, no marbling plume, no flake field, no per-beat tint and no
per-beat pressing modifier, so every beat is identical and nothing can drift over time. There is no
palette module any more: `vinyl-palette.js` is deleted, no `--vinyl-*` colour property is
written or read, and `data-vinyl` / `.vinyl-record--pressing` / `.vinyl-record__rim` are gone
from both the markup and the stylesheet. The geometry vars (`--vinyl-art`,
`--vinyl-record`, `--vinyl-top`, `--vinyl-slide`) are unrelated and still in use.

**The centre label is the original logo artwork, printed flat.** There is no painted colour on
the record at all: the label is `assets/kyrolll-flower-label.png`, the white kyrolll flower on
its own solid black plate. That PNG is not a redraw and not a re-render — it is the raster
`assets/kyrolll-flower.svg` (byte-identical to `LOGO KYROlll.svg`) embeds, extracted with its
pixels untouched: 1024 × 1024, no alpha, black field, white flower. The record therefore stays
inside the monochrome rule by construction (the plate is `#000000`, the mark is `#FFFFFF`), and
the old brown-gold `radial-gradient` label, its `THE BRAND LABEL PALETTE` marker block and the
warm drop shadow on the mark are all gone — the monochrome audit now needs no exception on the
record whatsoever.

**The artwork sits dead centre of the disc — a plain image, not a 3D stage, and it never moves.**
The photographed label is a circle `28.06%` of the disc across (measured off
`assets/vinyl-classic.png`) and the cut is centred on it, so the record's own centre *is* the
label's centre. `.vinyl-record__logo-frame` is a **30%** circle at `top: 50%; left: 50%;
transform: translate(-50%, -50%)`, carrying `background: #000000`, `border-radius: 50%` and
`overflow: hidden`: the plate clears the printed circle by ~1% all round, which is what keeps a
tan sliver from ever showing through at phone sizes (the rendered record was sampled: zero tan
pixels anywhere on the disc), and 30% is close to a real 12" label's third of the disc. The
record's DOM holds only that frame, and the mark inside it is
`<img class="vinyl-record__logo" src="assets/kyrolll-flower-label.png" width="1024" height="1024"
loading="lazy" decoding="async">` at `width/height: 100%; object-fit: cover`, so the frame's own
radius crops the artwork to the label's circle. `script.js` holds that one path in
`VINYL_LABEL_ART`, and the record never mounts `<div class="logo-stage
vinyl-flower-stage">` / `brand-logo.js` — the live 3D flower belongs to the hero and the
preloader only. There is no `.logo-stage` in the record's DOM, no canvas, no `is-ready`
cross-fade and no SVG fallback.

**The label is a print, so nothing on it animates.** `.vinyl-record__logo` declares no
`animation`, no `transform`, no `filter`, no `will-change` and no `image-rendering` override:
`@keyframes vinylCenterSpin` and its reduced-motion override were removed with the brown X mark,
so the flower holds one pose for the life of the page on every renderer and under either motion
preference (asserted as `animationName: "none"` and an unchanged computed `transform` across
frames). The disc's only motion is the sleeve pull-out. Because the mark is a raster image it is
exempt from CSS `text-transform`, exactly like the brush-X brand marks and the watermarks in the
hero and footer.

**The reveal.** `script.js` adds `vinyl-open` **1.35 s** after the visitor can actually see
the card: after the `kyrolll:preloader-done` event on a cold load (the veil waits on the
hero's flower, and the reveal used to play behind it), or immediately on an in-page route
change. That also puts the timer after the flower's compile block instead of inside it.
`style.css` transitions the record out
over **1 s** on `cubic-bezier(.16, 1, .3, 1)`. The record
starts **tucked inside the sleeve** and rides out under the label frame, so the cover reads as a
physical sleeve the record is pulled out of — the disc and its label move together and the
label plate clears the sleeve at the end. The tuck is the element's **first** computed
state — `.js .beat-detail:not(.vinyl-open) .vinyl-record` sets `translateX(0)` and
`visibility: hidden` in the stylesheet — so the record is never briefly painted in the exposed
position: no pre-render flash, no pop. **The reveal moves the transform and nothing else.** It
used to fade the disc in as well, and that fade is why the print arrived half-there: measured
mid-slide the disc sat at opacity **0.52–0.75**, and in the first frames after `vinyl-open` the
plate carried **zero** flower pixels before the mark popped in later. A tucked disc is already
fully hidden by the opaque sleeve (it spans 2.4–57.6 % of the stage inside a sleeve spanning
0–60 %, at a lower `z-index`), so no opacity is needed to conceal it — `visibility` takes away
its paint (and the shadow spill that would otherwise halo the sleeve) while the disc's own
opacity stays `1` for its whole life. The tuck is gated on the `.js` class set in `index.html`'s
head, so a visitor whose script never runs gets the exposed, static record rather than one that
suppresses itself forever. A 360° rotation is never reintroduced, because a rotating square's
*axis-aligned* box grows by √2 and breached the stage. Both the reveal and its transition live
inside `@media (prefers-reduced-motion: no-preference)`: under reduced motion the record simply
rests in the exposed position and adding `vinyl-open` is a no-op.

**The label never waits on the network.** Its `<img>` (`script.js` and the pre-rendered card in
`index.html`) carries `fetchpriority="high"` and `decoding="sync"` and **no `loading="lazy"`**: a
lazy label is fetched on the browser's schedule, so a phone could pull the disc out onto a bare
black plate, and `decoding="async"` let the flower land a frame or more after the plate did.
`.vinyl-record__logo` also pins `opacity: 1` / `visibility: visible`, so nothing on the print's
own box can be faded, hidden or un-rendered while the disc moves. `brand-design.test.mjs` samples
both paint states (tucked and open: disc opacity `1`, the label's paint never suppressed, the
artwork already decoded at 1024²) and `preview-player.test.mjs` asserts the markup and the
absence of any opacity fade in the reveal.
`.beat-detail__artwork-wrap` keeps `contain: layout` (not `paint`, which would clip the
record's shadow) so a child box can never nudge a surrounding box.

**Geometry: the label has to clear the sleeve.** The stage is 100% wide (capped at 620px), the
sleeve is **60%** of it and the record **92%** of the sleeve, inset 4% of the sleeve on every
side (`top: 4%`, `height: 92%`, `width: 92%` relative to it) so its circular top and bottom can
never poke past the cover frame. The record rides out **74%** of its own width, landing its far
edge at ~98.5% of the stage — far enough that the whole centre label clears the jacket. It also paints **behind** the sleeve now — the DOM order inside `.beat-detail__artwork-wrap` is the
sleeve `<figure>` first, then `.vinyl-record`, so the cover is the front face and the disc
emerges from behind it: exactly the pull-out from a record jacket. The sleeve's own `z-index: 2`
still wins over the record's `z-index: 3` only where they overlap, so the label stays
uncut and fully visible once the disc has slid clear of the jacket. The record overlaps the
cover's right edge like a record pulled out of its jacket, and an occluded label
would cut the flower in half. `brand-design.test.mjs` asserts the frame's centre against the
disc's centre to within 1px, the 30% plate, the 92% inset diameter, the 60% sleeve, vertical
containment, the large cover and zero horizontal overflow at 375, 390, 768 and 1440 px, the
label is the original flower artwork (a plain `<img>` from `assets/kyrolll-flower-label.png`)
on a solid black plate with no spin, no filter and no animation, no vinyl
`logo-stage`/`data-vinyl-flower` host survives in the markup, no synthetic rim/conic-gradient
survives, no per-beat modifier class is emitted, and the sleeve and stage never move while the
record rides out.

**The record can be carried onto the player (`vinyl-deck.js`).** Once the sleeve is open the
exposed disc is a grab target (`cursor: grab`, `touch-action: none`); a pointer drag past 6px
lifts a fixed-position `.vinyl-ghost` — the same photographed pressing and flower plate, cut to
the record's measured box — while the sleeve's own disc is dimmed, and the ghost follows the
pointer on a small damped spring with a velocity tilt. Dropping it on `.beat-preview` (or letting
go elsewhere) settles it on the brand's `cubic-bezier(.16, 1, .3, 1)` curve; a drop on the player
docks the deck: the toggle keeps its black field and wears a `.beat-preview__platter` (the same
record, spinning while `data-state="playing"`, with the flower print static on top), a silver
tonearm lowers from its top-right pivot, and the drop itself is the play gesture (`toggle.click()`
inside pointerup, so the browser still counts it as user-initiated). The play/pause glyph becomes
a white chip on the platter's lower rim so it stays legible over the dark disc; pausing lifts the
arm and stops the spin. The control remains the button, so keyboard and non-drag visitors lose
nothing, and nothing about the sleeve's layout, the reveal geometry or the label print changes.
The ghost is pointer-only and disappears completely after the drop; `prefers-reduced-motion`
drops the spring and settles instantly.

## The entry screen is a veil, never an interaction gate

`index.html` opens with a static `.entry-screen` (`#entry-screen`) over the first
paint, and it holds exactly three things: the supplied flat flower emblem
(`assets/kyrolll-logo.png`, unfiltered), the official wordmark graphic
(`assets/kyrolll-wordmark.png`) and `WORLD IS JUST FOR YOU` in the storefront's
tracked mono. There is no helper line, no spelling note, no hairline rule and no
second mark — the screen is the emblem, the wordmark and the club line, centred
on the brand's deep-dark radial field. It sits at `z-index: 900` — above the
fixed header, below the package drawer and the support dialog.

It is a cover, not a dialog:

- `pointer-events: none` for its whole life, so it can never take a click, a
  wheel, a focus sheet or a claim flow, and it adds no scroll lock (it does not
  use `html.preloader-armed`). The page underneath is fully live while it fades.
- `entry-screen.js` queues its dismissal on `window.load` (the first paint's
  stylesheets, scripts and non-lazy images are in hand), holds a short minimum
  display (`900 ms`, `260 ms` under reduced motion) so a fast connection never
  flickers, and hard-caps the wait at `3000 ms` so one slow secondary asset can
  never strand the veil. Dismissal adds `.is-done` (an unhurried 1.5 s dissolve on
  `cubic-bezier(.22, .61, .36, 1)` — opacity plus a barely perceptible 1.02 scale
  — so the loaded page settles in from black rather than the cover blinking off)
  and then removes the node outright, dispatching `kyrolll:entry-done`.
  `entry-screen.js`'s `FADE_MS` must stay in step with that stylesheet duration.
- Two independent escapes exist for a load path that never reaches `load`: the
  script's own hard cap, and a CSS `entryScreenFailsafe` fade at `9s` that is
  cancelled the moment `.is-done` lands. A script-less visitor never sees the
  veil at all (`html:not(.js) .entry-screen { display: none }`).
- Nothing behind it waits on it: the archive is already rendered when the veil
  lifts, and `storefront.test.mjs` proves the page scrolls under the veil, that
  the node is gone afterwards, and that a record still opens its exclusive row.

Do not give the veil a dismiss button, an outside-click handler, a Canvas/WebGL
flower or a scroll lock — the retired `preloader.js` flow (progress bar, WebGL
stage, frozen page) belongs to the old hero and is not wired into this screen.

## The archive home (`storefront.js`)

The home route is the storefront, not a document below it. `index.html` renders a
Yeezy-minimal archive on a solid pitch-black field: a sticky category bar
(`FREE BEATS` active; `ARTWORK` locked with a 2028 badge while its register is
empty; `APPAREL` locked with a 2030 badge), one compact grid, and a focused
record. There is no paid/`COMMERCIAL` category. `ARTWORK` is a second view of the
same page, not a route: see the collection note below. There is no vinyl room, hero, marquee,
preloader, live 3D flower or ambient canvas on this route — `storefront.js` loads
as a plain hand-written script, so a change is a reload and a `?v=N` bump, not an
esbuild step. The page carries no decorative canvas at all: the only animated
mark is the spinning flower in the header.

- **Grid.** `storefront.js` sorts `KYROlll_CATALOG` newest-first and renders one
  `<button class="yx-card">` per beat: cover, index, beat name, type line and
  BPM/key. Four compact columns at desktop, three under 1100 px, two under
  760 px and two on a phone; spacing comes from the grid gap, and the cover is
  never filtered or recoloured. Scheduled drops show `DROPPING SOON` + a live
  `HH:MM:SS`; a claimed beat dims its cover and reads `CLAIMED / SOLD OUT`
  (or `OWNED / YOURS` for the buyer).
- **Focus.** Choosing a card opens a sheet that is `position: fixed` under the
  fixed header, so the record is focused in place rather than on a new page. A
  scheduled drop's sheet withholds the player and never attaches the preview file
  until `releaseAt`; a locked line stands in the player's place, and the countdown
  watch restores the player the second the clock lands (the `?beat=` card does the
  same through `dropLockedHTML`).
  The cover is a FLIP layer: `storefront.js` measures the chosen tile's media box,
  pins `.yx-focus__art` onto it with a `transform`, then releases it to the sheet's
  own frame on the CSS curve (`.62s cubic-bezier(.16,1,.3,1)`); the body fades in
  once the cover lands (`is-zooming`).  The sheet already holds the preview player and the exclusive license row; **each row now
  owns its own gate slot** (`.yx-pack__gate`), so choosing a package grows the email form,
  the license and the unlocked files inside that exact row. The flow can stay entirely in the
  record: `start(..., { inline: true })` turns the panel into a files shelf after SIGN &
  UNLOCK instead of navigating to `download.html`. A claimed record is never dimmed: its cover
  keeps full colour and contrast and wears a static, hairline `.yx-stamp` (corner ticks,
  `PRIVATE MASTER // OWNED // YOURS` for the buyer, `EXCLUSIVE RIGHTS // CLAIMED // SOLD OUT`
  otherwise) over the art, and the same stamp is inlined into `.yx-focus__status`. Its player,
  vinyl and cover are otherwise untouched. The archive
  stays laid out and is only hidden visually (`.yx-home.is-behind`, `inert`), so
  the page never re-scrolls behind the sheet. Closing does not run that cover
  back inside the sheet: `storefront.js` clones it into a fixed `.yx-ghost` at the
  sheet-cover box, hands the archive back in the same frame (no card is rebuilt
  and no item reflows, so every tile is already in its final slot), fades the sheet
  with `is-leaving`, and glides the ghost onto the chosen tile's `.yx-card__media`
  with the same `transform-origin: 0 0` FLIP maths — it lands exactly on the tile
  before it is removed, so there is no cut and no flash of the grid. The flight
  re-measures the tile on **every frame** (the fixed sheet does not lock the
  archive, so the page can still scroll under it) and drives its own ease-out;
  `.yx-ghost` carries no CSS transition, because a clock-driven curve aimed at a
  stale box is exactly what drifted off the slot and snapped in at the end. The
  focused cover keeps the tile's 1:1 aspect on a phone too — its square frame is
  capped from the viewport height with `object-fit: cover`, never a wide letterbox
  the grid never showed — so open and close are one uniform scale. The archive's
  scroll offset is untouched by open or close. `ALL BEATS`, Escape and Back close
  it and return focus to the card. The focused record is addressable as
  `?focus=<id-or-slug>`; a direct
  `?beat=` link still renders the full beat card through `script.js`, so old
  links and the download hand-off keep working.
- **Locked header.** `.site-header` is `position: fixed; top: 0; left: 0;
  width: 100%; z-index: 60` and must stay that way: it is out of the document's
  flow entirely, so no scroll, no focus sheet and no `overflow-x: clip` guard can
  make it drift, and the brand, the category links and the flower stay welded to
  the viewport top through every scroll. Because it takes no room in the flow,
  every page carries its height as `--yx-header-h` (below); the focus sheet's
  `top` reads the same property, so the sheet docks directly under the bar. It
  also owns **one permanent compositor layer** (`transform: translateZ(0)`,
  `will-change: transform`, `backface-visibility: hidden`): the spinning flower
  renders on its own frames, and without the promotion each of those repainted
  the bar's background/border mid-scroll — the pixel shake. Measured across a
  0→1200 px scroll the pinned box is identical every frame (top `0`, left `0`,
  width unchanged). This is the deliberate `will-change` exception the reveal
  rule does not cover: the bar never stops being pinned. (The beat route keeps
  its own `position: relative` header because there the sticky
  `#beat-navigation` rail owns the top edge.)
- **The archive docks flush under the bar — no gap, no dead band.**
  `header-offset.js` measures the fixed bar (`getBoundingClientRect().height`,
  re-measured on load, resize, rotation, a font swap and any `ResizeObserver`
  change) and writes the exact number onto `:root` as `--yx-header-h`; the
  stylesheet's own fallbacks are `64px` and, under 640 px, `67px` — the real
  one-row and two-row heights — so the first paint is already correct.
  `.yx-home` (`#catalog` and the artwork view) uses that value as its whole
  `padding-top`, so the first line of the archive meets the bar's bottom edge at
  every width; do not add a `margin-top` to `#catalog`, an extra wrapper or a
  smaller phone override — the section is the dock. `.page-body .page-main`
  (`download.html`, `support.html`) adds the same value on top of its own inset,
  because those are glass-card views rather than the flush archive. The
  `brand-design`/`storefront` tests measure both halves (the bar's position and
  the zero gap between its bottom edge and the first line of the catalog).
- **Header logo.** `.site-header__end` carries the supplied flat brand mark
  (`assets/kyrolll-logo.png`, a 2D print: the solid white flower with the `<<`
  centre, transparent, tight-cropped) at the top-right on every page — home, beat
  route, download and support — turning on `yxFlowerSpin` (16s linear), frozen under
  `prefers-reduced-motion`. The tab icon (`assets/favicon-32.png`) and iOS icon
  (`assets/apple-touch-icon.png`) are the same artwork on its own black plate. It is
  the site's only header mark; the focus view adds none.
- **The artwork collection.** `ARTWORK` swaps the beats grid for `#yx-artwork`
  in place (`?view=artwork`, `history.pushState`; `FREE BEATS` swaps back). The
  register ships **empty**, so the gallery is hidden, its section absent and the
  `ARTWORK` nav link locked with a `2028` badge: `setView` refuses the art view
  while `KYROlll_ARTWORKS` is empty and `?view=artwork` falls back to the archive.
  Registering the first piece brings the view, the live nav link and the collector
  zoom back automatically — no other edit. The collection shows **only original
  hand-drawn artwork**: `window.KYROlll_ARTWORKS`
  in `catalog.js` is the register (`{ id, title, beatId, year, src, medium }`, the
  `src` an `assets/artwork/…` scan), and `storefront.js` renders one
  `<button class="yx-card yx-art-card" data-yx-art="<id>">` per entry — the work
  itself, never the record's photograph. A catalog beat with no registered piece
  is simply absent: there are no coming-soon or reserved slots, no empty frames
  and no placeholder copy anywhere in the view. The foot prints only
  `<span data-yx-art-count>` ORIGINAL ARTWORK; there is no slot counter. Adding a
  drawing is one entry in `KYROlll_ARTWORKS`; nothing reads a beat `img` for the
  gallery. Three columns on desktop, one on a phone, and a single registered
  piece gets `is-single` on the grid — one centred 420px column, so a 1-of-1 is
  shown as a piece rather than the first cell of an empty grid. The whole section
  is `hidden` in the markup until a piece exists (no flash of an empty view on a
  cold load). Every card is a locked collector item: a
  hairline `COLLECTOR — LOCKED` badge with a `currentColor` padlock SVG and a
  `PRINTS · DROPS · APPAREL 2028–2029` line, and the gallery keeps the art at
  full contrast (`.yx-art-card.is-locked` opts out of the beats grid's dimming).
  Choosing a piece opens the **same** focus sheet, FLIP zoom and flying-cover
  close, with `.yx-focus.is-art`: the player, package rows and license note are
  hidden and `[data-yx-collector]` replaces them with `COLLECTOR PIECE — LOCKED`,
  the 2028–2029 window copy, and the EDITION / MEDIUM / ACCESS rows (MEDIUM is
  `data-yx-collector-medium`, printed from the piece), while the kicker reads
  `COLLECTOR PIECE` and the return control `ALL ARTWORK`. The sheet title is the
  piece's own (`PINK STUDY 01`), the type line `ORIGINAL HAND-DRAWN COVER —
  <RECORD>`, the specs `ORIGINAL 1 / 1`. A focused piece is
  `?view=artwork&artwork=<piece.id>` (the artwork id, not a beat slug); closing
  returns to the gallery (not the beats grid) and never rebuilds or rescrolls it.
  `.yx-focus.is-art` is the only switch — there is one sheet, one zoom and one
  ghost, so the two views cannot drift apart. `assets/artwork/pink-study-01.svg`
  (inked flower, pink marker washes, cream paper, `INK & MARKER ON PAPER`, drawn
  for `white-night`) stays on disk **unreferenced**: it is the proof-of-concept
  sketch for the first drop, not a published piece. Register it — or a real scan
  at any `assets/artwork/…` path — with one `KYROlll_ARTWORKS` entry and the
  gallery populates itself. `download.html` and `support.html` carry the same
  nav as static markup (no `storefront.js`), so their `ARTWORK` link stays a
  plain navigation link — it lands on the archive while the register is empty.
- **Packages.** Every package row calls `KYROlll_DOWNLOADS.start(beat.id,
  pack.id)`. The email gate, REVIEW & SIGN, PDF and exclusive-claim register are
  never re-implemented in the archive; a locked or not-yet-released record renders
  its status note instead of package rows. `downloads.js`'s footer floor reads
  `.footer, .site-footer`, so the drawer still knows where the minimal footer is.
- **Shared chrome.** `download.html` and `support.html` mount the same
  `.site-header` and `.site-footer`; the footer can no longer be `.footer`, and
  `.site-footer__support` is still a `data-support-open` button. The old
  `.footer`/`.header` markup is gone from those pages, so any code that needs the
  footer must query both classes (see `downloads.js`).
- **Retired room.** `vinyl-room.js` / `assets/vinyl-room.min.js`, `hero-intro.js`,
  `marquee.js`, `marquee-items.js`, `preloader.js` and the falling-X bundle are no
  longer loaded by `index.html`. The files may remain for reference, but no page
  should start depending on them again without a deliberate re-introduction.

## The studio tools view (`studio.js`)

`TOOLS` is the third top-level category (`?view=tools`, a view of the home page like
`ARTWORK`, not a new route). It is laid out as the studio's **product catalog**, not a
single centred showcase: a hub bar, then a grid of compact product cards, then the macOS
first-launch unblock panel. Today the grid holds **one** 3D tilt card — the `kyrolll SOUL`
plug-in, a 380 px column with its own tighter body, title and artwork inset — and the
`.yx-tools__grid` tracks are `repeat(auto-fill, minmax(280px, 380px))`, so a second or
third plug-in joins that row without a layout rewrite (three across at 1440, two at 1024,
one at tablet/phone). The `.studio-hub` hairline bar above the grid names the catalog and
carries the MANAGER's live version and release date, so the number a visitor checks lives
in one place above every card; its catalog count is rendered from the product cards by
`studio.js` (`[data-studio-count]`), so adding a card raises it too. There is no separate
MANAGER control-room section: the plug-in's CTA hangs the interactive `#studio-builds`
plaque from the header, which is the **only** MANAGER surface and gathers every build and
the working download rows; it is hidden at rest. It is **fixed to the viewport**, never a
grid item, so it exists entirely outside the catalog's layout flow — adding another
product card cannot move it or be moved by it. It is deliberately compact (380 px cap,
tighter body, title, row padding and foot) and hangs on a cord with a hook, dropping
slowly into place on open and retracting before it is hidden. `storefront.js` only gained the
third view branch (`normalizeView` / `setView` / `syncFromUrl` / startup); the markup is
static in `index.html` and `studio.js` adds only the behaviour markup cannot.

- **The store-root `catalog.json` is the offline seed, and GitHub is the live source.**
  The file mirrors the `KYROllll/KYROlll-MANAGER` catalog (`app.latestVersion`,
  `app.releasedAt`, `app.downloads.{macArm64,macIntel,win}`, the plug-in version and its
  `repository` block). `studio.js` fetches it first (`catalog.json?v=2`) so the versions,
  sizes, release date and asset URLs paint with no network at all, holding the three asset
  URLs in a closure map (`downloadUrls`, seeded with the same last-known URLs as
  `DOWNLOAD_FALLBACKS`). When the tools view is first shown it also reads two public,
  CORS-enabled GitHub endpoints — the repo's raw `catalog.json` (plug-in version) and
  `releases/latest` (desktop app, assets and sizes, matched by asset name: `arm64`/
  `aarch64` → Apple chip, `x64`/`intel` → Intel chip, `.exe` → Windows). Versions only move
  forwards: a stale local file or an older release can never pull a newer page back down,
  and any failed or rate-limited request leaves the committed values in place. Publishing a
  release is therefore the whole update; the local catalog and markup fallbacks only need
  touching when the seed should match a release for offline visitors.
- **The three download rows are buttons, and nothing links out.** Apple chip `.dmg`, Intel
  chip `.dmg` and the Windows `.exe` are pulled from the MANAGER release assets by a
  detached, invisible `.studio-dl-frame` iframe that starts the transfer while the visible
  tab stays on the store. No `href`, `target` or GitHub link is emitted anywhere in the tools
  view, and the old `RELEASE NOTES ↗` redirect is gone. The plug-in has no standalone
  installer — the card's CTA hangs the MANAGER plaque, where the app delivers and updates it.
  **A row opens the app download gate before any file moves.** `studio.js` builds one
  `.app-gate` sheet (fixed, `z-index: 1000000`, the gate's own `.gate-input`, `.gate-optin`,
  `.gate-error` and `.kyrolll-btn` components) and asks for an address plus an explicitly
  ticked consent box. Until the address is well formed **and** the box is ticked, the
  SEND CODE control is `disabled` and painted dark/silver (`.app-gate__sheet
  .kyrolll-btn:disabled`), and a press on its action row or Enter in the field answers with
  `TICK THE BOX FIRST TO ENABLE SEND CODE`; ticking the box and a valid address turn it
  white and live. Supabase Auth configured sends the same 6-digit code the beat gates
  use (`.otp-box` tiles, VERIFY/RESEND, plus a small white PASTE pill that reads
  `navigator.clipboard.readText()`, keeps only the digits and fills the tiles; a missing
  API, a refused permission or an empty clipboard reports it inline); a cold `isVerified` session for the same address
  skips the code; with Supabase off the flow still ends in the download, so a preview or a
  local run cannot dead-end. Only after the code verifies (or the unconfigured path passes)
  does `studio.js` write the verified address to the shared Supabase subscriber register
  (`drop_subscribers`, `source` `app` — or `plugin` for a row whose key names the plug-in)
  through `window.KYROlll_SUBSCRIBERS.save`, and then start the `.studio-dl-frame` hand-off.
  The app gate no longer posts to Formspree at all. The record is best-effort: a failed or
  slow write is swallowed and the download proceeds.
- **`GET IT IN kyrolll MANAGER` hangs the all-builds plaque.** `.studio-builds`
  (`hidden` at rest) lists macOS Apple Silicon, macOS Intel and Windows with the release
  version, sizes and working download buttons, in its own 1500 px perspective. It is
  `position: fixed` under the site header, centred, `min(380px, 100vw - 32px)` wide, so it
  never joins the grid, never widens the page and never shifts a product card; its
  `<header>` repeats the release version while the release date lives in the hub bar. A
  The cord (`.studio-builds__cord`), hook and `.studio-builds__hang` card are **one rigid
  rig**: the animation lives on the `.studio-builds` wrapper (`studioRigDrop`, 1.48 s), so
  the tether can never lag behind the plaque or be left hanging alone. The drop keyframes
  encode a gentle acceleration into contact, a small impact overshoot and a decaying 3D
  swing (≤ 7deg on X, ≤ .85deg on Z) instead of a floaty ease-out or a snap, and all three
  elements share that single timeline by construction; the
  inner card keeps the pointer tilt. The CTA toggles it (`aria-expanded` / `aria-controls`),
  focus moves to the plaque's `CLOSE` control, and `CLOSE`, a second CTA press or Escape
  retract the same rig (`studioRigRetract`, 0.56 s) and return focus to the CTA; leaving the
  tools view closes it. `studio.js` hides the plaque on that animation's `animationend` (with
  a duration-derived fallback), never on a fixed guess, so `hidden` waits for the combined
  cord + plaque retraction to finish. Reduced motion adds no animation at all and toggles
  `hidden` instantly. The plaque scrolls inside itself on a
  short viewport and caps its height against `--yx-header-h`. There is no `.is-swept`
  sweep any more.
- **A clicked download row wears the turning logo.** While the transfer is handed to the
  browser the row swaps its platform glyph for `assets/kyrolll-logo-original.png`, turning on
  `studioFlowerSpin` (`.9s` linear) on a lit row, with `aria-busy` set; it settles back about
  1.1 s after the trigger (420 ms under reduced motion, where the mark is shown still). A
  second click while the mark is up is ignored, so a double tap cannot start two transfers.
  The mark rides inside `.studio-dl__icon`, so the row never changes size. The all-builds
  rows are the only download surface (they carry `data-studio-build`), so there is no second
  row set to keep in step.
- **The plug-in card and the all-builds plaque tilt in depth, and only the pointer moves
  them.** `studio.js` writes the tilt vars on `[data-studio-tilt]` — the plug-in card and
  the plaque's `.studio-builds__hang` wrapper (so the cord and hook are not part of the
  measured surface). It writes
  `--rx` / `--ry` / `--px` / `--py` / `--mx` / `--my` / `--glow` on pointer move; CSS
  composes a `perspective` rotation on `.studio-card__inner` with a small parallax on the
  visual, header and body plus a radial glare. The layout box never changes. Skip all of
  it on `(hover: none), (pointer: coarse)` and under `prefers-reduced-motion` (the cards
  then rest fully opaque with `animation: none` and no transition). The `studioRise`
  entrance is CSS and is likewise dropped under reduced motion.
- **The macOS unblock command is literal.** The visible `<code>` is
  `xattr -dr com.apple.quarantine "/Applications/kyrolll"* && open -a "/Applications/kyrolll MANAGER.app"`,
  and the copy button hands over `textContent` byte-for-byte (Clipboard API, with a
  hidden-textarea `execCommand` fallback); the button reads `COPIED` and the status line
  confirms for ~2.6 s. `.studio-command__code` is the one deliberate
  `text-transform: none`: a terminal command is not brand copy, and showing it in the
  page's uppercase voice would misrepresent what will run.
- `assets/studio/kyrolll-soul-plugin.webp` is the supplied clean faceplate render
  (`kyrolll - SOUL.png` on the Desktop: 769 × 915 after the transparent margin is cropped,
  alpha kept so the card's black field shows through instead of a boxed mock-up frame; the
  `.png` beside it is the same cut at 640 px for reference). It is product art: like a beat
  cover it keeps its own pixels, while every CSS literal around it stays black / white /
  silver. (`assets/studio/kyrolll-manager-icon.webp` is the app's 1024 px icon and is kept
  on disk, but no tools-view surface prints it now that the control-room section is gone.)
- `storefront.test.mjs` opens the category from the nav, checks the catalog-driven
  versions and asset names, that the plug-in is the one compact showcase card and the old
  MANAGER control room and its duplicate rows are gone, that the download rows are buttons
  and no GitHub link or label
  survives, the `kyrolll` wordmark casing (computed `text-transform: none`), the all-builds
  card opening from the CTA with its three builds and version, its pointer tilt and its
  CTA/Escape dismissal, the logo mark that a clicked row shows and then settles, the 3D
  transform and pointer tilt, the exact clipboard bytes and the `COPIED` feedback,
  reduced-motion rest (card reveal animation off, mark held still), and the 390 px
  single-column layout. A separate test stubs a newer GitHub release and the
  repo catalog to prove the page adopts the higher app/plug-in versions, sizes, names and
  asset targets, while the rest of the suite stubs GitHub away and runs from the seed.
  `download.html` and `support.html` carry the static `TOOLS` link (they have no
  `storefront.js`), so it always lands on `index.html?view=tools`.

## Preview responsiveness in this sandbox

The storefront is heavy to render without a GPU. Measured on a fresh load here (SwiftShader,
dpr 1, 1280×800), before the software-rasteriser path below: one 1.5s main-thread block
while the flower initialises, then ~61ms per frame (≈16fps) indefinitely — 36 long tasks in
the first four seconds. Isolating the two animations (shrink the background canvas to 1×1
and re-measure the frame cadence) puts essentially all of that on the **flower**: the
falling-X canvas only adds ~2ms per frame, so it is not what needs trimming.

`brand-logo.js` therefore detects a software rasteriser (`WEBGL_debug_renderer_info`
matching `swiftshader|llvmpipe|softpipe|software`) and, only there, builds a lighter scene:
a 128px reflection cube and a scene build split across frames so the page keeps answering
while it is built. A GPU keeps every original
value. After it: one ~1.1s block, ~44ms per frame, 2 long tasks — and the flower is
unchanged (mean ink luminance 216 before and after).

One more cut applies on every renderer, GPU included, and it does not change the flower: a
stage narrower than 220px is built with the compact scene (`curveSegments` 8, the 128px
reflection cube, `pixelRatio` capped at 1.25), which is invisible at that size.
The falling-X canvas is likewise capped
to `dpr = 1`, 32 sprites and ~30 fps (see that section above).

The remaining block is the driver compiling and linking the pearl program, and it is not
removable without changing the material: SwiftShader does **not** expose
`KHR_parallel_shader_compile` (checked in the page), so three's `compileAsync` silently
falls back to a synchronous compile, and `checkShaderErrors = false` only skips the log
reads — the active-uniform query still forces the link. An environment several times slower
than this one can therefore still trip the platform's fresh-load smoke check
(`page_unresponsive`). Trim the material last, not the page structure.

## Drop subscribers are one Supabase table; email is OTP-only

Every drop/update opt-in lands in one place: the `drop_subscribers` table in the
store's Supabase project (`supabase/migrations/20261213120000_drop_subscribers.sql`).
Formspree is no longer the subscriber store — the beat gate and the `kyrolll MANAGER`
gate both write here instead, so one address is one row whichever surface collected it.

- **One table.** `drop_subscribers` holds `id`, `email` (unique, lower-cased and
trimmed), `source` (`beat` | `app` | `plugin`), `opted_in`, `verified`, `created_at` and
the store's own context: `section` (`FREE BEATS` | `STUDIO TOOLS`), `item_id`,
`item_title` and a small `metadata` jsonb (surface, package, release, the actions that
completed). The context columns arrive in
`supabase/migrations/20261213130000_subscriber_context_and_support.sql`, which also
replaces the RPC with a wider one and keeps `email` unique.
RLS is on, the table is revoked from `anon` and `authenticated`, and there is no public
SELECT policy, so an address can never be listed with the publishable key. The browser
writes through `subscribe_drop_subscriber`, a `security definer` RPC with a pinned
`search_path` that validates and normalises the address and upserts on email. The insert
policy accepts only an opted-in, lower-case row. The announcement script is the only
reader, and it uses the service-role key.
- **The client bridge is `supabase-subscribers.js`.** `window.KYROlll_SUBSCRIBERS.save({ email,
  source, optedIn, verified, section, itemId, itemTitle, metadata })` posts the RPC and
  resolves to `{ ok: true }`, or `{ ok: false, skipped: true, reason }` when there is
  nothing to send (no Supabase, no valid address, or the consent box was clear — a
  non-opt-in is never stored). `normalizeSection` defaults from the source (`beat` →
  `FREE BEATS`, `app`/`plugin` → `STUDIO TOOLS`) and `cleanMetadata` keeps only a small
  JSON-safe record: scalars, one level of nested object and short arrays, strings cut at
  300 characters, at most 24 keys. It never rejects and never stores anything in the
  browser, so a failed write cannot hold a download back. The script ships on
  `index.html`, `download.html` and `support.html`; bump its `?v=N` when it changes.
- **The beat gate** (`downloads.js`, SIGN & UNLOCK) calls `saveDropSubscriber(email,
  "beat", optin, true, beatSubscriberContext(beat, pack, serial))`: section `FREE BEATS`,
  the beat as item and metadata with the package, the serial and the completed steps. The
  Formspree POST that remains in that flow is the licence and claim record (serial, full
  name, signature, package), not the subscriber store.
- **The app gate** (`studio.js`) calls `recordAppSubscriber(email, key, row)` after the
  code verifies. It records section `STUDIO TOOLS`, the released build as item (`itemId`
  is the build key, `itemTitle` names the product, platform and architecture) and
  metadata with the release version and the completed steps. It no longer posts to
  Formspree, and `SITE.appFormspreeEndpoint` is gone from `catalog.js`. `source` is `app`,
  or `plugin` when the released row's key names the plug-in. `storefront.test.mjs` stubs
  the RPC instead of a Formspree form and asserts the body, including the section, item
  and build context.
- **Email is strictly verification / auth codes (OTP).** Marketing broadcasts and
  Resend subscriber sync are retired: there is no active broadcast CLI, no npm
  `announce:drops` / `sync:resend` script, no Resend webhook or Edge Function, and no
  scheduled sync Action. `scripts/send-drop-announcement.mjs` remains only as a legacy
  module whose pure helpers `drop-subscribers.test.mjs` imports; its CLI refuses to send
  and prints that marketing broadcasts are disabled. Reminders are calendar
  subscriptions now: the relay Worker serves a dynamic feed at `/calendar.ics`
  (`?channel=all|beats|plugins`; default `all`, display name `X-WR-CALNAME:kyrolll`)
  for scheduled beats, their stems and plug-in drops (including MELTDOWN MT-201 on
  2026-12-25 in `Asia/Jerusalem`), with stable UIDs, `SEQUENCE`, `VALARM` reminders
  and `https://www.kyrolll.store/?focus=<slug>` links. Every reminder button (beat
  focus, legacy beat card and studio drop modal) subscribes to the unified
  `channel=all` feed. `KYROlll_HELPERS.calendarSubscription(channel)` in `catalog.js`
  builds the `webcal://` Apple/iOS/macOS link and the Google Calendar add-by-URL
  helper; the feed and `webcal://` links use the custom domain
  `https://cal.kyrolll.store` (`window.KYROlll_CALENDAR_DOMAIN`), bound by the
  `routes` block in `worker/wrangler.toml`. The storefront, beat card and studio modal show those links and a
  one-line refresh note without an email step or a one-off `.ics` download.
- `drop-subscribers.test.mjs` (`npm run test:subscribers`) covers all of it offline: both
  migrations' contract, the bridge's normalisation, section defaulting, metadata cleaning,
  skip and error paths, the two gate wirings, the ticket RPC, and the legacy broadcast
  helper contract (payload, de-duplication and batch sizes).
- **Interaction analytics are anonymous (`site_events` + `event_counters`).**
  `supabase/migrations/20261222000000_site_events_and_counters.sql` adds
  `site_events` (one row per interaction) and `event_counters` (an incrementing
  total keyed by event + surface + category + item_slug), written through the
  `track_site_event` RPC. Both tables are locked to the service role and hold no
  email, address or phone column; the RPC drops identity-like metadata keys or
  email-shaped values. `site-events.js` exposes `window.KYROlll_EVENTS.track`
  (bounded event names `button_click`, `ics_download`, `modal_open`,
  `beat_action`, `plugin_action`, no email field, never rejects, skipped when
  Supabase is off); `studio.js`, `script.js` and `storefront.js` call it for
  button clicks, .ics downloads, modal opens and beat/plugin actions. The
  MELTDOWN MT-201 modal is calendar-only: its CTA reads `ADD TO CALENDAR`,
  it opens the subscription links (Apple `webcal://` and Google helper) and
  explains the next step with no email field, no marketing opt-in and no
  subscriber write.

## Free downloads, the package menu and the gates

Every beat is free. The store is static, account-less and secret-free; the only
"commerce" is a browser-side file hand-off, split across `catalog.js` (data) and
`downloads.js` + `download-page.js` (behaviour). There is no cart, no checkout and no
payment gateway.

`catalog.js` is plain data with no DOM access, loaded first:

- `window.KYROlll_SOCIAL` — the official profile URLs the footers link:
  `youtube` (`https://www.youtube.com/@KYROlll00`), `instagram`
  (`https://www.instagram.com/kyrolll00/`), `facebook`
  (`https://www.facebook.com/profile.php?id=61596994847075`), `tiktok`
  (`https://www.tiktok.com/@kyrolll00`) and `x` (`https://x.com/KYROlll00`). No gate asks the
  visitor to open them.
- `window.KYROlll_YOUTUBE_CHANNEL` — the official channel with `?sub_confirmation=1`
  appended, kept for any link that wants to offer a subscribe prompt. Built from
  `KYROlll_SOCIAL.youtube`, so it is
  `https://www.youtube.com/@KYROlll00?sub_confirmation=1`.
- `window.KYROlll_PACKAGES` — exactly **one** option per beat, the 100% exclusive
  first-come license: `exclusive` (`"100% EXCLUSIVE OWNERSHIP"`, tag `"FIRST COME, FIRST
  SERVED"`), with `gate: "email"`. The other tiers (MP3/WAV leases) are gone from both the
  package list and every beat's `deliverables`. `gate` is the whole behaviour: `email` asks
  for an address and then the license signature, and `instant` (kept for a package that
  should skip the gate, unused today) goes straight to the download page. There is no social
  step and no comment step anywhere. The gate requires the address **and** the opt-in
  checkbox, and then closes with the same REVIEW & SIGN stage (below). `includes` is the
  plain-language list of what the package hands over (untagged MP3 + high-quality WAV +
  tracked stems + full exclusive ownership, a mandatory producer credit and zero royalties)
  and is printed verbatim in the generated license. The credit itself is not a package
  field: it is derived per beat from `window.KYROlll_CREDIT` (below), so a collaboration
  drop never restates the rule. A drop with an original hand-drawn cover
  declares it on the beat (`coverArt: "assets/BEAT COVERR.PNG"`, or an image entry in its
  exclusive deliverables); `deliverablesFor` then appends that artwork file, and the terms
  and PDF add the **Cover Art License** (exclusive official-release cover use on streaming
  platforms) plus **retained artist IP** (kyrolll keeps 100% ownership/copyright for
  exhibitions, prints, art books and merchandise). BEAT 0009 is the first such drop; a beat
  without the field is unchanged.
- `window.KYROlll_CREDIT` — the producer-credit contract, `{ producer, prefix, join }`.
  The credit is **mandatory on every release** and is rendered from the beat by
  `KYROlll_HELPERS.creditFor(beat)`: a listed beat reads `PROD. kyrolll`, and a drop that
  declares `loopCredit` (a creator name, or an array for several) reads
  `PROD. kyrolll X <CREATOR NAME>` or `PROD. kyrolll X A X B`. `loopCredit` is the whole
  edit for a future collaboration drop — the gate terms, the files shelf, the download
  page and the PDF all follow. The credit is a condition of the grant, so no surface may
  re-waive it. A **sample-based** drop is separate: it declares `sampleCredit` (the source
  record, or an array) and `KYROlll_HELPERS.sampleCreditFor(beat)` feeds the certificate's
  `SAMPLE CREDIT` metadata line, the gate terms and the download page chip, while
  `creditFor` stays `PROD. kyrolll`. A sample is metadata, never a co-producer and never
  the beat's title.
- `window.KYROlll_CATALOG` — one entry per beat: `id` (the uuid, also the `?beat=` value),
  `slug` (kept only so old `?beat=flesh` links resolve), `title`, `img`, `bpm`, `key`,
  `preview`, `youtube` (the beat's own video, exposed by `videoFor`) and `deliverables`
  — a map of package id → an array of `{ file, name, label }`, where `file` is a
  **same-origin** path, `name` is what the browser saves it as and `label` is shown on the
  download page. `downloads.js` re-derives that `name` from the beat's own metadata on the
  way out (see the studio filenames below), so the `name` in the data is only the fallback
  for a caller with no beat in hand. The license is never listed: the download page always
  generates one. A collaboration drop adds `loopCredit` (see `KYROlll_CREDIT` above), and
  a sample-based drop adds `sampleCredit`.
- `window.KYROlll_HELPERS` — `escapeHTML`, `beatById(idOrSlug)`, `packageById(id)`,
  `deliverablesFor(beatId, packageId)`, `creditFor(beat)`, `sampleCreditFor(beat)`, `videoFor(beatId)` and
  `newsletterEndpoint()`,
  plus the scheduled-release clock: `now()`, `releaseAt(beat)`, `isReleased(beat[, at])`,
  `msUntilRelease(beat[, at])`, `formatCountdown(ms)` and `releaseLabel(beat)`, and the
  calendar subscription helpers `calendarFeedUrl(channel)`, `webcalFeedUrl(channel)`,
  `calendarSubscription(channel)` and `calendarRefreshNote`.
- A beat may carry `releaseAt` (an ISO instant with its own offset) and a `releaseLabel`.
  That makes it a **scheduled drop**: until the store's clock reaches the instant, the
  catalog tile shows a monochrome countdown pill and nothing else — the universal label
  (`DROPPING SOON`, never a clock hour, so no timezone to misread) beside a live
  `HH:MM:SS`, standing alone in the action slot where `DOWNLOAD FREE` normally sits, with
  no button at all. The beat's own page shows the same pill with a dedicated **inert
  `LOCKED` control** beneath it (`lockedButtonHTML`; it carries no
  `data-download-trigger`, so the drawer cannot be reached) and no player.
  There is no YouTube icon beside the title in either state — the beat-detail head is
  the title and its specs only, and the old locked `<span>` / live anchor pair is gone.
  `videoFor()` still withholds the beat's own video until `isReleased()`; no gate step
  reads it any more.
  `start`/`openMenu` refuse a locked drop with a toast even if called directly.
  The second the clock lands, `script.js` (`refreshReleaseWatch`: a 1 s display interval
  plus a precise timeout) rebuilds the grid in place, so the full player and the drawer
  appear with no reload and no redeploy. The clock is read off `now()`, which honours an
  override for tests and preview links: set `window.KYROlll_NOW` before `catalog.js` loads,
  or append `?now=<iso|epoch>` — the override is a *fixed* instant that then advances with
  real time, so a countdown genuinely counts down. A cold `download.html` link to a drop
  that has not landed shows the same countdown and unlocks itself; a flow that just passed
  a gate carries the grant token and goes straight through.
- A beat has exactly **one** exclusive license to give, so the exclusive tier is also a
  retirement switch — and that switch is **global across devices**, not browser-local.
  `catalog.js` keeps the register in three layers:
  1. **`data/exclusive-claims.json`** — the committed **shared seed**, version `2`, carrying
     `{ version, generation, topic, updatedAt, cursor, claims }`. Every page fetches it first,
     so a new visitor sees every claim without any live connection.
  2. **The live claim bus** — the public `ntfy.sh` topic named in the seed (production:
     `kyroiii-claims-6f2a9d4c8b1e7f30`). A claim is POSTed as
     `{ type: "claim", beatId, at, ownerId, nonce, generation }`; every open page subscribes
     over SSE and also polls, so a claim on one device repaints the card on another within
     seconds, with no reload. ntfy's server `time` normalises `at`, and the message id breaks a
     same-second tie — earliest claim wins.
  3. **`localStorage` `kyrolll_exclusive_claims`** — now only a **cache plus offline outbox**,
     schema `{ version: 2, generation, buyerId, claims, outbox }`. A version-1 record is deleted
     on read (that is the old local-only test state, so the retired test beat reopens by
     itself). A claim made while the network is down sits in `outbox` and is published on the
     next successful sync.
  `.github/workflows/exclusive-claims.yml` runs every 5 minutes: `scripts/sync-exclusive-claims.mjs`
  polls the topic from `cursor`, merges the earliest claim per beat into the seed and commits it
  (`contents: write`). That materialises the bus so it outlives ntfy's 12-hour message retention.
  The workflow's manual **`reset`** input (`workflow_dispatch`, tick `reset`) bumps `generation`,
  clears `claims` and moves `cursor` past every old message; old messages are then ignored at
  every layer. **That is the supported way to reopen a test beat store-wide.**
  `downloads.js` issues every exclusive license through `claimExclusive(beat.id)` in
  `finalizeGate` — never a bare local write and never from a cached unlock. It applies the seed
  and polls the bus first (bounded), then writes the lock locally (synchronously, so two tabs of
  one browser can never both pass), publishes the claim, and reads the bus once more to confirm
  no earlier claim for the beat landed meanwhile. The bus server's clock is the tie-break, so the
  later claimant is refused before a second exclusive license is issued; their record repaints as
  `CLAIMED / SOLD OUT`. If the bus cannot be reached the claim still stands locally and in the
  outbox and is published on the next successful sync — the store never blocks a visitor on a
  network call. **No beat is exempt from this path**: a launch-day test beat claims, locks and
  retires exactly like a brand-new drop. The claim is written onto the live catalog entry
  (`exclusiveLocked` + `exclusiveLockedAt` + `exclusiveOwned`), announced as
  `kyrolll:exclusive-locked`, and the shared register announces `kyrolll:exclusive-claims`;
  `script.js` repaints the tile/beat page from either.
  The register carries an anonymous `buyerId`: the buyer's own record projects
  `exclusiveOwned: true` and paints the `PRIVATE MASTER // YOURS` signature badge, while any
  other claim paints the public `CLAIMED / SOLD OUT` badge alone.
  A claimed beat offers no lease menu and no package drawer — the whole download area is one
  signature badge (never a `.download-trigger`), and its specs read `// CLAIMED / SOLD OUT` (or
  `// OWNED / YOURS` for the buyer). The cover, the vinyl reveal and the player stay exactly as
  they are on an unclaimed beat; the claim only replaces the way the beat is acquired.
  **The buyer never loses the files they bought.** An owned record's focused sheet carries one
  extra row, `YOUR FILES` (`[data-yx-owned-files]`), which reopens the same inline files shelf
  through `KYROlll_DOWNLOADS.openOwnedFiles()` — no gate, because the claim is already the
  recorded grant. It is keyed on the register's anonymous `buyerId`, so another browser still
  gets the closed notice and no row at all, and the API refuses with a toast. `download.html`
  gives the owner the same hand-off on a cold link (`ownedHere()` is treated as the grant the
  one-shot token carries), so a bookmark or a reload still lists the master, the stems and a
  freshly issued license; `refreshExclusiveState()` returns early for the owner, so the claim
  bus echoing their own claim can never flip the buyer's page to SOLD OUT.
  **The inline files shelf closes itself, and a finished claim leaves the record.** The
  shelf is a confirmation rather than a destination on every beat flow, with no per-beat
  exception. `downloads.js` arms an idle timer when the files stage lands
  (`FILES_AUTOCLOSE_MS`, 9 s), and any interaction with the shelf (a file, the license, a
  scroll, a key) re-arms it. Both the timer and the shelf's own CLOSE go through the one
  `closeFilesFlow()` exit, so a deliberate close and the idle window can never settle the
  flow differently. `closeGate()` announces the flow on `kyrolll:gate-closed` as
  `{ beatId, packageId, claimCompleted }`, and `storefront.js` owns the transition: a
  grid repaint first (while the sheet still covers the archive, so the tile the closing
  cover flies home onto is already stamped), then — when `claimCompleted` is set —
  `closeFocus(true)`, which hands the archive back and drops `?focus` from the URL. That
  is what stops a claimed record from being left open with an empty or stale shelf: the
  files were the last step. Every beat takes that exit — there is no released/test-beat
  exemption — and a cancelled gate or the buyer's own `YOUR FILES` re-open
  (`openOwnedFiles`, `claimCompleted: false`) leaves the focused sheet exactly where the
  visitor was; only the shelf collapses. The buyer's files stay one tap away on the record,
  and the rule lives in the shared shelf, so it covers every current and future record, not
  a particular beat. Reopening a beat is the Action's `reset` input and nothing else.
  `start`/`openMenu` refuse it with a toast even when called directly; a cold `download.html`
  link to a claimed beat shows the secured archive view instead of the files or a gate.
  `isExclusiveLocked(beatId)` answers the register, `isExclusiveOwned(beatId)` answers the
  buyer and `KYROlll_EXCLUSIVE_LOCK` holds the label/note/button copy. The files stay public, so
  this is a storefront lock and a duplicate-claim guard, not server-side access control. An
  entry may also ship already claimed (`exclusiveLocked: true`) for rights sold outside the
  store; none does today, A.D.L included.
  **The global bus is off on a local preview by default** (`localhost`, `127.0.0.1`, `::1`,
  `file:`), so the Playwright suite never publishes test claims into the production topic.
  Enable it for a manual cross-device test with `?globalsync=1` (optionally
  `&claimstopic=<throwaway topic>`), or set
  `window.KYROlll_EXCLUSIVE_SYNC = { enabled: true, topic: "…" }` before `catalog.js` loads.
  `KYROlll_HELPERS.syncExclusiveClaims()` is exposed for diagnostics. There is deliberately no
  browser-callable unlock/reset helper: only the Action's `reset` input reopens a beat.
  **The claimed card's download area is a signature badge, not a disabled button.** The action
  slot renders `.exclusive-badge` — a hairline plate with a small captured-flower mark
  (`assets/kyrolll-flower-rest.png`, no ring or tile), a silver `PRIVATE MASTER // YOURS` kicker
  and the white `OWNED` line; a claim by someone else reads `EXCLUSIVE RIGHTS // ARCHIVED` /
  `CLAIMED / SOLD OUT`. There is no `.download-trigger`, no package drawer and no
  `.exclusive-locked-button` on the beat page or the tile — the badge *is* the acquisition area,
  and the catalog tile wears its compact variant. The beat's `beat-detail__artwork-wrap` keeps
  its cover art, its photographed vinyl and its reveal, and the page keeps its player; the badge
  is placed in `.card__actions` where the trigger used to be. The download page still renders
  `.exclusive-lock` (with the same badge) as the end of the hand-off. **Everything in that
  treatment is static** — no scan, sheen or keyframe — so a claimed card can never flicker or
  move. It is equal-channel greys only; the badge's `noHue` audit is part of
  `brand-design.test.mjs`.
- `window.KYROlll_SITE` — `{ formspreeEndpoint, paidFormspreeEndpoint }`. `formspreeEndpoint`
  is the authoritative **kyrolll — FREE DOWNLOADS** form (`https://formspree.io/f/mvkkkoew`)
  for every `[FREE 100%]` beat, while `paidFormspreeEndpoint` is an intentionally empty slot for
  a future paid category, so the two flows can never share a form by accident.
- `window.KYROlll_NEWSLETTER` — `{ provider, username, endpoint, paidEndpoint }`, the
  provider the beat gate posts its licence/claim record to. It is not the subscriber store:
  drop opt-ins go to `drop_subscribers` in Supabase. `endpoint` mirrors `SITE.formspreeEndpoint` and
  `paidEndpoint` mirrors the paid slot. The repo ships with a **Formspree** form wired to
  `endpoint` (`https://formspree.io/f/mvkkkoew`), posted to with `fetch` and
  `Accept: application/json` so the submission lands in the dashboard; swap it for any provider
  that accepts a form POST and answers with CORS (Buttondown's `embed-subscribe` URL, a Beehiiv
  subscribe form, …) — for Buttondown just set `username`. Left blank, the gate still unlocks
  the files and sends nothing.

`downloads.js` exposes `window.KYROlll_DOWNLOADS` and owns the whole interaction. It has
**no backend** — no Supabase, no worker and no server-side storage (the old
`readEmail`/`writeEmail`/`markUnlocked` API is gone). Its one in-page memory is the `grants`
`Map`: `isUnlocked(beatId, packageId)` answers from it and `finalizeGate` fills it, but it is a
**record only** — no path consults it to skip a step, so every selection re-opens the full gate
and re-requires REVIEW & SIGN, and a reload starts empty. The one durable record it writes goes
through `KYROlll_HELPERS.claimExclusive` into the **global** exclusive-claims register in
`catalog.js` (seed + publish + confirm), not through a gate. The only outbound
request is the
single authoritative analytics POST at SIGN & UNLOCK (`postAnalytics`: `fetch(endpoint)` with
`Accept: application/json` and a JSON body), carrying the email, verified full name, beat and
package context, the exact license serial, the completed gate steps (`EMAIL + LICENSE
AGREEMENT`), the opt-in and the device/source page. It is deliberately not sent at the email step, so a Formspree record can
never arrive half-empty:

- The `[data-download-trigger]` button (delegated once on `document`, so a re-rendered
  grid keeps working) opens the `.download-menu` — the old downward-only license dropdown,
  relabelled. **It is not a popup inside the card** — it is a root-anchored sheet:
  `openMenu` appends it to `<body>` and it is painted `position: fixed`, so `positionMenu`
  places it in *viewport* coordinates straight off the trigger's own box (both side edges and
  the seam) and the pair still reads as one control that unfolds. Mounting on `<body>` — never
  inside the card — is the whole point: a fixed element is only viewport-anchored while no
  ancestor is a containing block for it, and the glass detail card (`backdrop-filter`) and the
  catalog tiles (`transform`) would otherwise anchor it to the card.
  **Every drawer unfolds downwards**, off the button's bottom edge — on a beat page and on a
  catalog tile alike. When the room below the button is short, `downloads.js` gives the drawer
  room with a short eased page scroll (`autoScrollForMenu`), exactly the beat-page motion, so
  the control never turns over and never covers the artwork, the header or the player. The old
  catalog-tile flip (`.download-menu--up`) is gone; a card near the foot of a long grid slides
  its own room in instead. Its width is the button's own width, pulled back
  inside the visible viewport when the button hugs an edge, and its height is capped to the
  space actually available (plus the scroll a beat page can give it), so the panel is never
  taller than the screen: an oversized list scrolls internally rather than running off the
  bottom. **The footer's separator line is a hard floor.** `positionMenu` measures the footer
  and keeps an 18px band above it; when the drawer is opened from a card in the last row — where
  the document gap to the footer is only a few dozen pixels — `downloads.js` grows the
  `.drawer-stage` band that sits before the footer (`reserveDrawerRoom`). The stage rests at
  `height: 0`, so the catalog keeps its normal length at rest, and eases open by exactly the
  missing room; the footer therefore glides down as one block instead of a temporary band
  being inserted and removed in a single frame, and the sheet still unfolds downwards and
  stays welded to its trigger. The reservation is measured once per open (its own current
  height is added back on a resize, or the band would count itself as free room and collapse). There is no framing scroll any more (the old `frameDrawer` is gone) — a fixed drawer
  that clamps is already whole, so the page never moves under the visitor except for that one
  deliberate auto-scroll. Because the drawer does not travel with the page,
  `positionMenu` freezes the drawer's geometry against the button when it opens — width, capped
  height, unfold direction and base `top`/`left` — and a `scroll` then does **nothing but write
  a compositor `transform`** (`trackMenuScroll`: the negation of the viewport's scroll delta) so
  the sheet glides along with its button. It used to call `positionMenu` on every `scroll`
  frame, which re-measured the available space, forced a reflow and **flipped the drawer from
  above the button to below it mid-flick** — the wobble on a fast scroll. Only a `resize` /
  `visualViewport` change recomputes the box (`scheduleMenuRefresh`); a scroll never
  re-measures, re-sizes or flips it. The one intentional re-measure is the end of the beat-page
  auto-scroll (and only once), after the page has settled at its new offset. The reveal therefore lives on the standalone
  `translate` property (`.download-menu { translate: 0 -6px }` → `.is-open { translate: 0 0 }`) so
  the `transform` slot stays free for the scroll tracking; the two compose. The drawer keeps
  `transform: translateZ(0)` + `will-change: transform` so that per-scroll write is a compositor
  job, and it stays `position: fixed` on `<body>` (the test still asserts that).
  **Nothing can clip it**: a fixed box whose containing block is the viewport is immune to every
  ancestor's `overflow`, so the storefront's page-wide `overflow-x: clip` guards — which keep
  the page from scrolling sideways — have no say over the drawer and stay exactly as they are.
  The drawer sits in the root stacking context at `z-index: 999999`, above every card, section,
  glow and the footer; the support dialog (`1000000`) and the toast (`1000001`) are raised
  above it so an open dialog still wins. A package gate is inline in its own surface, so it is
  never painted over anything. While closed it is `visibility: hidden`, so an unopened drawer
  is inert to pointer and keyboard, while every `.download-tier` re-states `pointer-events:
  auto` so a tap always lands on the option itself. The drawer is a **glass** sheet — the same
  `backdrop-filter` treatment the detail card wears (equal-channel greys only, per the monochrome
  rule), with a silver edge and the pure-white seam along the button. **The trigger is a
  switch**: a tap on the trigger that owns the open drawer closes it (same delegated listener),
  because re-rendering it under the finger restarted the reveal animation and read as a second,
  stray panel. The delegated click also accepts a tap that lands on the button's container (a
  tile footer is padding around a slim button, and a finger is not a pixel). `is-menu-open` is
  still set on the container (which keeps the **ambient glow** — one blurred white bloom,
  `downloadAmbientPulse`, cancelled under reduced motion — and the lit `box-shadow` while
  `aria-expanded="true"`), on the tile and on `.beat-detail`; those lifts are now only cosmetic,
  since the drawer itself outranks them all from the root context. The bloom itself is pinned to the
  container's own box (`left`/`right: 0`, a percentage height centred on the button) instead of
  being a fixed-width disc, so it can never wander sideways out of its column.
  **No hover in the storefront changes geometry at all** (measured: every rect on the tile and the
  beat card holds to 0.00px across 90 frames of a held hover), and no hover tween touches a shadow
  or a `transform`: the tile's lift, the trigger's glow and the drawer tiers' highlight all arrive
  in a single frame (only `border-color`/`background`/`color` transition), because animating a
  `box-shadow` inside a `backdrop-filter`ed card re-composes the blur every frame — the flicker
  that reads as hover jitter. `.catalog-tile:focus-within` adds no movement at all (it fired on
  mousedown, so a slim button slid out from under the pointer and the click landed on the
  container: the button looked dead). The player follows the same rule at full strength: it carries
  no `::before` sheen, no `playerSpin`/`playerPulse`/`togglePulse` keyframes and no animated
  `box-shadow` at all — the playing state is a static border colour and a static glow, so nothing
  in the frame repaints the `backdrop-filter`ed surface during playback (see the player section
  above).
- **A catalog card contains its own children, and the grid owns the vertical rhythm.** `.catalog-tile`
  is a flex column and `.catalog-tile__link` grows (`flex: 1 1 auto`) to fill the card, so the action
  slot — the countdown pill on a scheduled drop, the `DOWNLOAD FREE` button otherwise — always stays
  inside the tile's border. It used to be `height: 100%`, which made the link fill the
  grid-stretched tile and pushed the action slot ~44px past the card's own bottom edge; on a
  single-column phone that bled into the next beat (the reported THE FLOW-countdown-over-FLESH
  overlap). Spacing between cards comes from one place, `.grid { gap: clamp(28px, 4vw, 40px) }`
  — ~28px on phones, 40px on desktop — never from a per-tile `margin-bottom` that could double up.
  `brand-design.test.mjs` asserts both halves: no card's contents overflow its box and the pill
  clears the next card on a 390px viewport.
- **The beat-detail title is a balanced display block, and the head holds nothing else.** The h2
  is `display: block` with `text-wrap: balance`, `overflow-wrap: normal` and no hyphenation, so the
  longest titles (`[FREE 100%] LIL GOTIT TYPE BEAT - SQUISH!`, `… JUST D0 IT`) split into evenly
  weighted whole-word lines inside the glass card instead of leaving an orphaned word or breaking
  mid-word. Its size is fluid but capped (`clamp(25px, 2.9vw, 38px)`, `clamp(23px, 6vw, 30px)` on
  phones) with a tight display tracking and a ~1.12 line-height; `brand-design.test.mjs` measures
  the rendered line boxes, the card containment and the specs clearance at 390, 1024 and 1440 px.
  The YouTube icon that used to sit beside it — a locked `<span>` before a drop, a live anchor
  after — is gone in both states: `.beat-detail__head` is the title and `.card__specs` only, and
  `style.css` carries no `.card__youtube-link` rule. No gate step links the video any more:
  the gate is the email form and the license only.
- **On a phone the artwork leads.** At `max-width: 768px` the single-column beat page orders
  `.beat-detail__artwork-wrap` (the sleeve and its record) first (`order: 1`) and the glass
  `.beat-detail__content` card second (`order: 2`), so the cover and vinyl sit above the player
  and the package drawer. The drawer itself always unfolds downwards from the button, so it can
  never open over the artwork on a beat page — the reason this order is deliberate and not a
  cosmetic swap.
- `start(beatId, packageId, opts)` resolves the beat + package, then opens that package's gate
  and continues on success (`gate: "instant"` short-circuits straight to the download page).
  `opts.host` names the slot the panel expands into and `opts.inline` keeps the whole flow in
  that slot after SIGN & UNLOCK — turning the panel into a files shelf instead of navigating to
  `download.html`. There is **no grant shortcut**: even a package this view already passed opens
  the gate from scratch and requires REVIEW & SIGN again, so the mandatory signature step can
  never be skipped.
- `start(beatId, packageId, opts)` forwards `opts.host` to `openGate(beat, pack, onUnlocked,
  opts)`, which expands the `.gate-panel` in that slot (the focus sheet names its own; without
  one the first visible `[data-gate-host]` wins, then the beat card's, then the page's) and
  adds `html.gate-open`. The last-resort mount is the page's own `<main>` — never a floating
  window. Every package renders the *same* gate: the email form
  (`emailGateBody`) and then the REVIEW & SIGN stage. There is no `.gate-step`, no
  `data-gate-action`, no social link, no like, follow, subscribe or comment step, and no
  step counters to verify — the flow is strictly email + license agreement. Every gate renders the same real
  `<form data-gate-form>` (with `action` pointed at
  the provider, so the flow degrades without scripting) holding one email field
  (`#gate-email`), the mandatory opt-in checkbox (`#gate-optin`, ticked and `required`), an
  inline error (`#gate-error`) and the CANCEL (`[data-gate-cancel]`) + submit
  (`[data-gate-submit]`) row. The field always starts **empty** and the submit only enables
  once the address is well formed and the box is ticked, so a plain click
  cannot skip anything; Enter on the field runs the same `submitGate`, which is also where a
  malformed address is refused with `#gate-error`. **Only CANCEL closes the gate** — there is no
  dismiss attribute anywhere else, no outside-click listener, and Escape does nothing, so a
  stray tap or key cannot close a gate mid-step. `submitGate` validates the address and
  hands the same card to the REVIEW & SIGN stage, which then unlocks either by navigating
  to the download page (`start`) or by turning the panel into a files shelf (`start` with
  `{ inline: true }`), depending on the surface that opened it.
  opt-in and then hands the *same* card over to the sign stage (below) without posting — the
  files stay locked until the license is signed, and the one authoritative Formspree POST fires
  at SIGN & UNLOCK with every analytics field present.
- `showSignStage(beat, pack, email, onUnlocked, optin)` is the last screen of every gate: the terms
  in their own scroll pane (`.sign-terms`), the **FULL NAME — FIRST AND LAST** field
  (`#sign-name`) directly **above** the signature pad — there is no TYPE / DRAW toggle and no
  mode to switch through, so the name and the ink are captured in one uninterrupted stage — then
  the signature sheet — a **clean field** (nothing is drawn behind it, so the customer never signs over the
  brand's flower; the mark now lives in the PDF's LICENSOR approval stamp) around the pad
  (`.sign-pad__canvas`, pointer events, monochrome white ink,
  `touch-action: none`, DPR-scaled bitmap so the ink is crisp on a retina phone). The sheet is
  labelled `SIGNATURE — SIGN IN THE BOX TO AGREE`, and an empty pad carries a centred
  `SIGN HERE` prompt (`.sign-pad__prompt`) that the first stroke clears (`has-ink`), so the
  box reads unmistakably as the place to sign. On entry the stage scrolls its action row —
  name field and pad directly above it — into clear view (`block: "nearest"`, once, smooth
  unless reduced motion), so nobody has to hunt for **SIGN & UNLOCK**, and the name field is
  focused with `preventScroll` so that deliberate scroll is not fought. The live
  stamp (`[data-sign-stamp]`) and the one action that unlocks, `[data-sign-submit]`
  (**SIGN & UNLOCK**). The button only comes alive once the terms have been read **to the
  end** — `scrollHeight <= clientHeight`, or the pane scrolled to the bottom — *and* the
  signature is complete: a **FULL name** (`isFullName`: 2–4 name parts, each at least two
  letters, letters only) **AND** a **genuine drawing** on the pad
  (`drawingValid`: `SIGN_INK_MIN` = 8 thinned points spread over at least `SIGN_SPAN_MIN` = 0.3
  of the pad's width + height, so a tap, a dot or a two-point flick cannot sign) must both be
  present. The name and the pad are **one shared readiness state**
  (`isReady = isFullName(name) && hasDrawnSignature()`), not two rules: the pad is always
  visible below the field, and neither half can bypass the other. The hint names the missing
  half exactly —
  `FULL NAME SET — DRAW YOUR SIGNATURE ON THE PAD TO UNLOCK`, or
  `SIGNATURE CAPTURED — ENTER YOUR FULL FIRST & LAST NAME TO UNLOCK`, and
  `ALL SET — SIGN & UNLOCK` only when both exist (with the terms read). A single word, a blank
  line, initials and digits are all refused, and the refusal is enforced again inside the submit
  handler — so stripping the button's `disabled` attribute (the one thing a
  script can do) still unlocks nothing. A finished stroke with no valid name reports
  `ENTER YOUR FULL NAME — FIRST AND LAST TO UNLOCK` on the spot, and the stamped sheet reads
  `FULL NAME REQUIRED — FIRST AND LAST`. The stage keeps two functions for that reason:
  `applyState()` moves the button, the stamp and the hint, while `refresh()` is `applyState()`
  plus `hideGateError`. Only a deliberate edit calls `refresh`; the terms
  pane's own `scroll` listener calls `applyState`, because reporting a refusal grows the card,
  the pane takes a scroll from that reflow and the pane's handler used to land in `refresh` — so
  the refusal hid itself in the frame it was announced (it showed up as an intermittent
  missing-error failure). The first pass is a `requestAnimationFrame(applyState)`, since a pane
  cannot say whether it scrolls until the sheet is laid out. A touch
  that slides off the pad keeps its stroke (the pointer is captured; only a mouse ends one on
  `pointerleave`), because a dropped stroke is what made people sign twice. The pad keeps at
  most `SIGN_POINTS` thinned points per stroke and 12 strokes, because the drawing has to fit
  in a URL. On SIGN & UNLOCK **both** halves are captured and `finalizeGate` runs.
- When Supabase Auth is configured, `showCodeStage` sits between the email step and REVIEW & SIGN:
  six `.otp-box` tiles in one `.otp-boxes` row. The tiles are sharp brand tiles — `border-radius:
  0`, `var(--font-mono)` bold digits, `caret-color: transparent` (no blinking bar inside the box),
  a white border + glow on the active box, and a filled box turned stark white with a `#050505`
  digit. Auto-advance, paste, backspace and the auto-submit on the sixth digit live in
  `showCodeStage`, not in the stylesheet.
- `downloadUrl(beatId, packageId, email)` is the hand-off to the download page: the URL carries
  a one-shot grant token (`?t=<random hex>`, minted fresh when a gate is passed) and, when there
  is one, the address just submitted (`?email=…`), the signed name (`?sign=…`) and a drawing
  (`?sig=<points packed as hundredths, strokes joined by ~>`). **None of it is stored
  anywhere** — the token only means "this flow passed the gate a moment ago", so the download
  page does not ask a second time, while a cold link (a bookmark, a shared URL, a new browser)
  has no token and is gated over the page. The token only counts **with** the signature it
  carries: `download-page.js` treats a bare `?t=` as a cold link, so the whole sign step can
  never be skipped by adding a token.
- `setSignature(value)` / `setDrawnSignature(strokes)` / `licenseeName(fallback)` /
  `signaturePayload()` / `adoptSignature(name, packed)` are the licensee identity: a typed name
  clears any drawing and vice versa, `licenseeName(fallback)` returns the typed name or the
  address the flow submitted at the gate, and `signaturePayload()` returns the
  `{ name, strokes, pad }` that `license-pdf.js` stamps. Nothing about it is stored — the
  download page re-adopts it from the URL, and `license-pdf.js` only reads the result.
- Every hand-over is renamed for the studio: `proFileName(beat, item)` builds
  `kyrolll - <BEAT> (<BPM> BPM - <KEY>).<ext>` (beat name from the tail of the title, key
  uppercased, only the extension lowercase) for audio, plus the file's own `label` for
  anything else — so the pro package hands over
  `kyrolll - FLESH (130 BPM - AM) - TRACKED STEMS.zip`. `deliverablesFor` applies it, which is
  why both the download page's row and the saved file carry it.
- `downloadItem` builds a detached `<a download>` for a same-origin file, so nothing navigates
  the page away. The href carries `?dl=1&name=<friendly name>`, which is what lets `server.mjs`
  answer with `Content-Disposition: attachment` — that header, not the `download` attribute, is
  what makes a phone save the file instead of previewing it (and `?dl` is required so the inline
  beat preview keeps streaming the same `.wav`/`.mp3` normally). The WAV and stems hand-overs are
  hosted on the repo's GitHub Releases, and a browser ignores the `download` attribute on another
  origin — it saved them as GitHub's own asset name (`steam.wav`, `steam-stems.zip`) instead of the
  studio name the page shows. Those URLs are therefore relayed through `server.mjs`'s
  `/download-remote` route, which streams the same bytes with our `Content-Disposition`; the route
  is locked to `https://github.com/KYROllll/KYROlll/releases/download/` (never an open proxy) and
  answers with a 302 to GitHub if the upstream request fails. A page load sends one `HEAD` probe to
  the relay; only a `204` uses it, so a static host (no `server.mjs`) keeps the direct link as its
  fallback.
  `worker/media-relay.js` is the static-host half: a tiny Cloudflare Worker that streams the same
  release asset with the exact studio `Content-Disposition` and serves the dynamic calendar feed
  at `/calendar.ics` (schedule table in `worker/calendar.js`, no release assets touched). Point
  `window.KYROlll_MEDIA_RELAY` (in `catalog.js`) at the deployed Worker; `?relay=<url>` overrides it
  for a test, and `window.KYROlll_CALENDAR_DOMAIN` (default
  `https://cal.kyrolll.store`, `KYROlll_CALENDAR_DOMAIN` preferred) or
  `window.KYROlll_CALENDAR_RELAY` overrides the calendar feed host. `wrangler`
  prints the URL on deploy, and `worker/README.md` has the steps. GitHub rewrites spaces and
  parentheses in asset names to dots and sends no CORS headers, so without the relay a static
  host can only save the asset's own name — the relay is the supported way to get the full studio
  filename there. There is no text license any
  more: `downloads.js` hands over files and gates only, and the license is a PDF issued by
  `license-pdf.js` (see below). There is one license and it is always the same: a **100%
  exclusive, first-come, first-served grant of full ownership**. The claimant receives all
  exclusive rights and no one else may use, license or claim the beat once it is taken; the
  beat is retired from the store and never issued again. The grant is unlimited for
  **commercial and non-commercial use** (streaming, distribution, sync, live performances,
  monetization) with **zero royalties** owed to kyrolll, and the producer credit is
  **mandatory**: every release must carry `PROD. kyrolll` (or, on a collaboration drop,
  `PROD. kyrolll X <CREATOR>`) exactly as written. The credit is a condition of the grant,
  rendered per beat by `KYROlll_HELPERS.creditFor` and stated in clause 2.0 of the gate
  terms and the PDF — no surface may waive it. A drop that ships an
  original hand-drawn cover (`coverArt`, see `KYROlll_PACKAGES` above) adds the artwork
  file and a **Cover Art License**: an exclusive right to use it as the official release
  cover on streaming platforms and in its promotion. The artwork itself does **not**
  transfer — kyrolll retains 100% ownership, copyright and all IP in the original drawing
  for future exhibitions, prints, art books and merchandise, and the licensee may not
  resell or re-license the drawing as a standalone work. The **grant** is package-level
  and shared by every beat (`pack.grant: "exclusive"`). The package's `includes` are
  listed under "WHAT THIS PACKAGE INCLUDES". The gate, trigger, menu, download-list and download-page styles live in
  `style.css` under "10. Free downloads, package menu, gates & download page".

`license-pdf.js` is the whole license: a dependency-free PDF writer (`window.KYROlll_LICENSE_PDF`
= `{ makeLicenseId, normalizeSignature, primeLicensePDF, generateLicensePDF }`).
`makeLicenseId(beat)` mints a fresh `kyrolll-<year>-<SLUG>-<6 random digits>` per issuance from
`crypto.getRandomValues`, so no two licenses ever share an id; `download-page.js` mints it once
per page view and passes it to the PDF, so the id on screen is the id in the document. The
document is an A4 certificate built around one centered masthead: the flower still as an
embedded `/DCTDecode` JPEG at the middle of the page — **nothing outlines it**, no box, plate
or frame, because the still is composited on the field's own `#0B0B0B` and therefore floats —
the `kyrolll` wordmark under it, a full-width divider, then the title, the hero serial block,
**one** ruled metadata row
(BEAT / PACKAGE / BPM / KEY / TERRITORY), numbered clauses 1.0–3.0 (4.0 adds the
COVER ART LICENSE + ARTIST IP RETAINED rider on artwork drops), two **straight, pre-filled
signature blocks** and a footer carrying the support address, the serial, a vector barcode and
`HTTPS://KYROILL.STORE` — held to a **single page** for every package. The LICENSEE block shows
the signature captured in the gate's sign step: the typed full name **and** the
**hand-drawn signature re-emitted as vector strokes** (`drawSignature`, **pure crisp white
`#FFFFFF`**, round caps) in the same box — the name is set large on its rule only when the
download page is re-signed typed-only — and **nothing is drawn behind it**, so the customer
never signs over the brand's flower. The micro-line under that rule records who the
issuance went to — `SIGNED <date> - <FULL NAME> - <address>`, and the full name is carried even
when the mark is hand-drawn, so a drawing is never anonymous (the line steps its size and
tracking down via `putMicro` until it fits its own rule). The LICENSOR block, bottom-right, is
closed by the store's **official approval stamp** — a precision architectural brand plate
(square, not round): a crisp white outer hairline and a silver `#888888` inner hairline carrying
the master frame's white corner ticks, then the *same* embedded flower mark (`/Im1`) and the
official `kyrolll 0001` graphic (`/Im2`) set tight together as one centred lockup — the graphic
is cropped to its ink at load, so it sits right beside the flower petals, and the plate carries
no duplicate vector wordmark or legend line — standing cleanly above the Licensor's signature
line, in place of the old plain name, with zero collisions or crooked text. Reusing the
already-embedded `/Im1` costs the stamp nothing. The masthead uses the same `/Im2` wordmark
graphic in place of the vector `kyrolll` under the flower; the vector line is drawn there only
when the graphic fails to decode.

The producer credit is clause 2.0 and it prints **on the clause's own heading line**, right-
aligned beside `2.0    MANDATORY PRODUCER CREDIT` — `kyrolll`, or `kyrolll X <CREATOR>` from
`creditFor`, with the catalog's `PROD. ` prefix dropped here and only here. `heading()`'s
right-hand run steps its size down in half-points until it clears the label, so a long
collaboration name can never collide with the heading or wrap the clause. Below it stay the
spelling note (`three lowercase L (lll), not three uppercase I (III)`) and the sentence that
makes the credit a condition of the grant. The certificate's frame is close to the trim
(`M = 34`, `COL_X = 50`, `COL_W ≈ 495`), so the page is a full-bleed document rather than a
narrow strip with wide black side margins; the vertical rhythm (`LEAD 3.9`, the heading and
metadata gaps) is tuned so the plain license ends just above the footer while the artwork
drop's extra 4.0 clause still fits one page. Do not widen that rhythm without re-checking the
artwork certificate's page count.

Object numbering is positional and easy to break: 1 catalog, 2 pages, 3 Helvetica, 4
Helvetica-Bold, **5 the flower image**, then two objects per
page from `FIRST_PAGE_OBJ` (6). Adding or removing an object above the pages means moving that
constant, the `/Im1` resource reference and the `total` xref count together.

Three rules hold that document together and are easy to break by accident:

- **It is ALL CAPS except the brand wordmark, the serial and the credit line.** Every ordinary
  string goes through `toAscii`, which uppercases before it sanitises. The `kyrolll` wordmark,
  the `kyrolll-…` serial and the `PROD. kyrolll` credit use `toAsciiExact`, which sanitises to
  ASCII without uppercasing, so they keep the brand's authored case on the page. The two
  signature faces are upright Helvetica, not a script font — that is why no third font object
  exists and the whole document is Helvetica / Helvetica-Bold.
- **It is monochromatic, with crisp white/silver borders.** `#0B0B0B` field and `#FFFFFF`
  type; the borders are the requested `#ffffff / #a1a1aa` pair realised on equal channels —
  `FRAME` is pure white `1 1 1` (`#FFFFFF`) and `HAIR` is `0.631 0.631 0.631` (`#A1A1A1`, the
  neutral twin of `#A1A1AA`), which is what draws the inner hairline, the masthead divider,
  the heading rules, the metadata column separators, the signature rules and the footer rule.
  Every channel is equal: zero blue, zero hue of any kind. The barcode bars are drawn white
  (`1 1 1 rg`) — black bars on the black field are invisible.
- **It fits one page.** `FOOT_Y` (where the flow stops above the footer rule) and the
  `ensure(...)` reservations are the page-count knobs. The footer needs a rule, a row of control
  text and a row for the barcode + link, and the single exclusive grant is the tightest fit
  on the page — it sets `SIG_LEAD` (22 pt), the clearance that keeps the LICENSOR
  approval stamp above its rule while still landing the signature block above `FOOT_Y`.
  **The centered masthead is paid for
  above the clauses, not below them**: it spends ~70 pt more than the old corner layout, and
  that is reclaimed by the single metadata row (whose `gridRow` lays all four columns on shared
  baselines — walk the columns sequentially and every value after the first drifts down the
  page) and by dropping the old 4.0 SUPPORT section into the footer. Nothing may be pushed up
  without reclaiming the same space: bigger flower, looser leading, a longer grant clause or a
  fourth clause puts the exclusive license onto a second page.
  **The page is composed twice so it is never left half empty.** `composePage(perGap)` draws the
  whole certificate; the first call runs at the authored cadence and reports `endY`, the second
  adds a solved amount of air to every gap in the clause section (`spreadZone`), so the signature
  band always closes the page just above the footer instead of leaving a wide dead black band
  under it. The per-gap growth is capped at 2.6 pt and a reflow that would cost the single page
  is discarded (the first pass is kept). Wrapping never depends on the vertical cadence, so both
  passes break every line identically. The LICENSOR stamp holds the 3D flower and, tight
  beside it, the official `kyrolll 0001` graphic (`/Im2`) as one centred lockup — the
  graphic is cropped to its ink, so no black margin pads the gap and no duplicate vector
  wordmark or legend line is printed on the plate. The vector `kyrolll 0001` fallback is
  drawn in that same slot only when the graphic fails to decode.

Letter-spacing uses the text-space `Tc` operator, so each run stays one string and the PDF
remains searchable and copyable. Base-14 Helvetica with real AFM metrics (`measure`,
`wrapToWidth`) does all the layout. The old jsPDF path is gone; `buildPdf` still degrades to a
text-only PDF if the flower image fails, and a thrown error is a real bug (logged + toast), not
a fallback. `primeLicensePDF` builds the blob (and caches the flower JPEG) ahead of the click,
so the cached branch of `generateLicensePDF` awaits nothing before `saveBlob` — the download
stays inside the user's click, which is what Safari / iOS require to save a generated file
instead of opening it in a viewer.

`download-page.js` fills `download.html` from the `?beat=`/`?package=` params and gives the
hand-off the full luxury treatment: a glass hero with the live 3D flower (`.dl-hero__flower`,
one `.logo-stage` with no preloader veil), a glassmorphism file card with one row per file, and a
`.license-cert` block that shows the serial minted at SIGN & UNLOCK (`#license-serial`) over the
signature that came with the flow — `boot()` adopts `?sign=` / `?sig=` through `adoptSignature`
and `?serial=` beside them before anything is rendered, so the serial recorded in the Formspree
analytics, the serial on screen and the serial printed in the PDF are the same string; a cold link
mints its own serial, and a gate passed on this page adopts the one its SIGN & UNLOCK just
recorded — so the stamp line (`#license-stamp`) shows the name signed in the gate, or replays
a hand-drawn one as an inline SVG (`.license-cert__mark`), and the PDF carries the same mark.
**That replay copies the pad's points straight across — `point[1] * h`, no `1 - y`** — because
SVG shares the canvas' top-left origin, while `license-pdf.js`'s `drawSignature` *does* flip
y (its origin is the bottom-left). Flipping both is what rendered every drawing upside down in
the preview while the document stayed right, so the two disagreed; the strokes are also held
crisp with `stroke-width: 2.6` + `vector-effect: non-scaling-stroke`, the pen weight of the pad
itself. The
`#license-signature` field is a re-sign: typing a new name replaces the signature (and the
prebuilt blob, ~220 ms after the last keystroke) and clears any drawing, and an empty one falls
back to the gate address, so the document is never unsigned. It prebuilds the license at load
(`primeLicensePDF`) so the click saves a ready blob, and probes each **same-origin** file with a
`HEAD` so a row whose file is missing is dimmed to "UNAVAILABLE" instead of handing over the
storefront's HTML. The GitHub Release hand-overs are not probed: GitHub sends no CORS headers, so
the request is refused before a status is readable and would only log a console error; those files
are handed over through the relay instead.
There is no raw-text preview, no `.txt` and no COPY button. The page content paints immediately
and never waits on the flower; if WebGL fails the still `kyrolll-flower-rest.png` simply
remains. The page itself remembers no gate input: `boot()` trusts only the one-shot `?t=` grant
token `downloads.js` mints when a gate is passed — and only together with the signature that
flow carries (`?sign=` / `?sig=`) — so a cold link — a shared URL, a bookmark, a new browser —
is gated over the page and the flow is the same from any entry point (and that cold
gate runs the same REVIEW & SIGN stage in place, so the signature never has to make the
round trip). It does read the global exclusive-claims register from `catalog.js` (seed + live
bus + local cache): a claimed beat shows the secured archive, with `OWNED / YOURS` for its buyer
and `CLAIMED / SOLD OUT` for everyone else. The LICENSEE signature is the one captured in the sign step, or the typed
`#license-signature` value on top of it, falling back to the `?email=` value from that same
flow (updated live if a gate happens to run on this page) — never a stored address.

`server.mjs` (the static preview server) is what actually makes a download a download: for a
same-origin file requested with `?dl`/`?name` it answers `Content-Disposition: attachment` with
the friendly name, and `/download-remote?url=…&name=…` relays a GitHub Release asset (allowlisted
to the store's own repo) under that same friendly name so cross-origin WAV/stem downloads keep it
too. It no longer substitutes `index.html` for a missing asset — only
extension-less routes fall back, everything else 404s. Without that, a missing file was served
the storefront HTML with a `200`, which is exactly what makes a "download" open as a webpage.
`HEAD` is answered from `fs.stat`, so the download page's availability probe never reads a 38 MB
WAV. None of this exists on a static host (there is no `server.mjs`), so the client-side pieces —
the prebuilt PDF and the `download` attribute — carry the flow there.

Nothing the visitor types is stored anywhere — not server-side, and in the browser there is no
persisted unlock set, no remembered address, no marketing list and no `kyrolll_licensee`. The
only durable browser records are the catalog scroll offset (`kyrolll_catalog_scroll`, tab-only)
and the local cache of the global exclusive-claims register (`kyrolll_exclusive_claims`, an
anonymous buyer id plus the claimed beat ids/timestamps and any pending offline outbox — never an
email or a signature). The brand-design test asserts `localStorage` holds only that claims cache
across four passes through the gates while `sessionStorage` holds nothing but the one scroll key. The in-page `grants` Map is the only gate
memory there is, and it does not survive the page. The only thing that leaves the
browser is the address the visitor submits at a gate, which is `fetch`-posted to the configured
newsletter provider (and only there).

`script.js` renders one `.download-trigger` per beat (a `--compact` variant on a catalog
tile) and nothing else about downloads. There is no `checkout.js`, no sold/exclusive state
(`kyrolll_exclusive_sold` is gone), no pending-purchase record and no `success.html` /
`license.html` / `library.html`.

The one piece of package metadata that is duplicated outside `catalog.js` is the file
name in a `deliverables` entry; there is no server-side copy to keep in step, so adding a
beat is a single edit to `catalog.js`. The files themselves are **conventional paths**
(`assets/previews/flesh.mp3`, `flesh.wav`, `flesh-stems.zip`). `flesh-stems.zip` holds the
seven stems **exactly as they were supplied** — `808.wav`, `HI HAT.wav`, `MELODY.wav`,
`OPEN .wav`, `PERC.wav`, `RISER.wav`, `SNARE.wav` — with no README, no placeholder files and
no archive metadata (`zip -X -j`), so the pro package hands over the stems and nothing else.
`the-flow-stems.zip` holds its nine stems the same flat way (`808.wav`, `END THE BEAT.wav`,
`HIHAT.wav`, `KICK.wav`, `MELODY.wav`, `PERC 2.wav`, `PERC.wav`, `SNARE.wav`,
`TEXTURE.wav`) — but rendered **16-bit/48 kHz** rather than the supplied 24-bit. The 24-bit
set is ~419 MB of PCM and zips to ~136 MB, over GitHub's 100 MB hard per-file limit, while
the 16-bit set zips to ~65 MB; the reduction is a plain round-to-nearest, so nothing else
about the stems changes and the archive stays a normal file any machine can open.
`just-do-it-stems.zip` follows the same rule with its nine supplied stems (`808.wav`,
`BASS.wav`, `HI HAT.wav`, `MELODY.wav`, `OPEN.wav`, `PERC 2.wav`, `PERC.wav`, `SFX.wav`,
`SNARE.wav`), rendered 16-bit/48 kHz and archived flat with `zip -X -j`; it is ~48 MB.
`BEAT 0009-stems.zip` carries its nine supplied stems (`808.wav`, `GUITAR.wav`, `HI HAT.wav`,
`KICK.wav`, `OPEN.wav`, `ORGAN.wav`, `SAMPLE.wav`, `SNARE.wav`, `TEXTURE.wav`) the same flat
way. Its stems run to 128 s, so even the 16-bit/48 kHz render deflates to 107.7 MB — just over
the limit — and the archive is therefore rendered **16-bit/44.1 kHz**, which deflates to
99.25 MB and still opens with `unzip`, Archive Utility and 7-Zip. Keep that in mind if a future
stem set is rebuilt: `zip` here only speaks `store`/`deflate`, so bit depth and sample rate are
the levers that actually move the size (a lossless bzip2 ZIP is smaller but macOS Archive
Utility refuses it).

## The catalog remembers where the visitor was

Opening a beat rewrites the URL (`?beat=`) and rebuilds the grid in place, so a plain Back
would land at the top of a long catalog. `script.js` now keeps one offset in
`sessionStorage` under `kyrolll_catalog_scroll`: the tile click saves `window.scrollY` before
the route changes, `popstate` restores it when a beat detail is left for the catalog, and the
ALL BEATS control restores it too. `history.scrollRestoration = "manual"` stops the browser's
own entry-scroll from fighting that write, and the restore is `behavior: "instant"` — the
visitor asked to go back, not to watch the page travel. It applies on desktop and on a phone
(the test taps a tile with a real pointer/mouse and with a real touch, then walks Back and ALL
BEATS). Together with the `localStorage` cache of the global exclusive-claims register, this is
the whole of the store's browser memory; the scroll key holds no gate state, address or signature,
and `sessionStorage` dies with the tab.

## The support desk is built into the store

The footer's `SUPPORT` control is a `<button data-support-open>`, never a `mailto:` link. It
opens `.support-modal` (built once on `<body>` by `support.js`), a full-screen glass dialog with
exactly three fields — email, subject and a detailed message. There is deliberately **no
category picker or dropdown**: the desk stays a clean, one-glance form. `support.html` mounts
the *same* renderer inline (`[data-support-inline]`) as a dedicated view, so there is one
validator and one submit path on every page.

**A ticket is stored in its own table, never in the subscriber register.** When the
store's Supabase is configured, `support.js` calls
`window.KYROlll_SUBSCRIBERS.submitTicket`, which posts the `submit_support_ticket` RPC and
writes one row to `support_tickets` (`id`, `email`, `subject`, `message`, `context`
jsonb, `created_at`; see
`supabase/migrations/20261213130000_subscriber_context_and_support.sql` and the
`name`-removal follow-up in `20261213140000_drop_support_ticket_name.sql`). The desk never
asks for a name, so the table does not store one: the earlier migration declared the column,
the follow-up drops it and replaces the five-argument RPC with a four-argument one. That table has
RLS on, is revoked from `anon` and `authenticated`, carries a deny-SELECT policy, and is
written only by the definer RPC, so a ticket can never be listed, edited or mistaken for an
opt-in. Its `context` is a small record (`surface`, `page`) — never the message or the
address again.

With Supabase off (a local preview or a static host) the desk falls back to its **own**
Formspree form — `https://formspree.io/f/mrpplrlg` (the **kyrolll — SUPPORT TICKETS**
form), held in `support.js` as `SUPPORT_ENDPOINT` with no resolution against
`KYROlll_NEWSLETTER` / `KYROlll_SITE`. Only one channel is posted to: a ticket can never
reach the **kyrolll — FREE DOWNLOADS** form (`https://formspree.io/f/mvkkkoew`) the gates
use, and the download flow never reaches the ticket form. That fallback payload carries
**only** the three core fields — `email`, `subject` and `message` — with
`Accept: application/json`, so no timestamp, page, referrer, `device`, viewport or language
rides along. A malformed address, a short subject or a
short message is refused inline (with the first missing field focused) before anything leaves
the browser; a successful write replaces the card with
`MESSAGE SENT SUCCESSFULLY // WE WILL GET BACK TO YOU SOON`. Nothing is drafted, prefilled or
stored — re-opening the desk always starts empty.

It is a phone citizen like the gate: the sheet is capped at `90dvh` and scrolls inside itself,
`support.js` pins the page offset while it is open and restores it on close, inputs are 16px on a
phone, and the backdrop carries no dismiss attribute — a stray tap cannot wipe a half-written
message. CLOSE (or Escape) is the exit. The dialog sits at `z-index: 1000000`, above the package
drawer.

## The return control is a sticky rail, not a link above the fold

`#beat-navigation` (the `← ALL BEATS` pill) sits in the flow at the top of the beat page and
then pins itself to the top of the viewport — `position: sticky; top: 0` — so the way back is a
glance away at any scroll depth. Landing on a beat is one explicit instant `window.scrollTo`
(the card's document offset minus the rail's measured height), not `scrollIntoView`: the rail
and the first line of the title are both on screen in the first settled frame, and no browser
smooth-scroll setting can animate the arrival. Sticky, not fixed: it is painted in the root stacking context
with `z-index: 95`, above the storefront's own tiles and marquee but deliberately below the
preloader veil (400), the package drawer (999999) and the support dialog (1000000), so it can
never float over a dialog or the first paint. (A package gate is inline in its own surface, so
there is nothing for the rail to float over.) `script.js` marks it `data-beat-back` and its click is
the same memory path as a tile the visitor came from: `unlockScroll()`, `pushState`,
`rebuildCatalog()`, then `restoreCatalogScroll()` (a deep link with no saved offset falls back
to the top of the catalog). Because a beat page auto-scrolls its card to the top of the
viewport, `.beat-detail` carries `scroll-margin-top: 84px` — without it the pinned rail would
cover the first line of the title. `brand-design.test.mjs` asserts the rail is hidden on the
catalog, visible on a beat page, still pinned at `top: 0` after a deep scroll, below the veil,
a ≥44px pill and a `← ALL BEATS` label, and that it leaves the beat page and restores the
remembered offset.

## Verify it works

```bash
docker compose -f docker-compose.base44.yml up -d --build
docker compose -f docker-compose.base44.yml ps
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/   # 200 storefront
```

There are no secrets and no environment variables: the app boots as-is, and the free
downloads work the moment the static files are served.

Reopening a test beat store-wide is the GitHub Action, not a local edit: run
**Actions → Sync exclusive claims → Run workflow** with `reset` ticked (or, from a checkout,
`node scripts/sync-exclusive-claims.mjs --reset` and commit `data/exclusive-claims.json`). That
bumps the seed generation, so every browser ignores its cached claim and every older bus message
on the next seed fetch. There is no client-side unlock path. To exercise the live bus on `localhost`, load the store with
`?globalsync=1` (and a throwaway `&claimstopic=…`), or set
`window.KYROlll_EXCLUSIVE_SYNC = { enabled: true, topic: "…" }` before `catalog.js` runs.

Tests that ship with the repo:
- `calendar-feed.test.mjs` is `node:test` based and needs no browser or network:
  `node --test calendar-feed.test.mjs` (`npm run test:calendar`). It covers the
  Worker's calendar feed: UID stability, `SEQUENCE` bumps, `Asia/Jerusalem`
  timezone conversion, channel filtering, ICS escaping and the catalog
  subscription helpers.
- `drop-subscribers.test.mjs` is `node:test` based and needs no browser or network:
  `node --test drop-subscribers.test.mjs` (`npm run test:subscribers`).
- `preview-player.test.mjs` is `node:test` based and needs no browser:
  `node --test preview-player.test.mjs`
- `storefront.test.mjs` is Playwright-based and covers the archive home: the
  nine-card compact grid, the solid black background, the category menu, the
  header flower, the in-place zoom sheet with its player and the exclusive license row
  opening the real gate, `?focus=` deep links, the untouched `?beat=` card, the
  scheduled drop's live countdown and in-place unlock on both the tile and the
  detailed card, the phone layout and reduced motion. Run it with
  `node --test storefront.test.mjs` (or `npm run test:store`).
- `brand-design.test.mjs` predates the archive home: its opening home-route assertions
  still expect the legacy hero, ticker and catalogue grid and therefore fail before the
  beat-page/gate sections run. Its beat-page gate, signature, PDF and claim checks remain
  the reference for those surfaces; `storefront.test.mjs` is the reference for the home.
- `brand-design.test.mjs` is Playwright-based and checks the storefront layout, the
  untagged audio preview, the "DOWNLOAD FREE" package menu and all three gated paths,
  each of which is the same clean two-step gate. The test asserts that no gate renders a
  `.gate-step` or a `[data-gate-action]`, that no social link is opened from any gate, and
  that the email and the license agreement are the only requirements. Every gate must then reach
  the REVIEW & SIGN stage, where the test proves the order is enforced — SIGN & UNLOCK is locked
  with a full name alone or a drawing alone until the terms pane is scrolled to the end *and*
  both halves exist, a single-word name (`Madonna`) stays locked and is *still* refused after
  its `disabled` attribute is stripped — and it signs `Jordan Vega` **and** inks the pad with
  real pointer strokes, then lands on
  the download page: its 3D flower branding, the metadata chips, the file rows under their
  studio names (`kyrolll - FLESH (130 BPM - AM).mp3`, `… .wav`, `… - TRACKED STEMS.zip`) and the
  certificate block (a minted `kyrolll-YYYY-FLESH-NNNNNN` serial, no raw text). It then downloads
  the PDF license (asserting it saves directly as
  `kyrolll - LICENSE - FLESH (kyrolll-YYYY-FLESH-NNNNNN).pdf`) and asserts
  the mandatory `PROD. kyrolll` credit (clause 2.0, set as its own bold line), the
  commercial grant, the package's `includes`, the embedded
  flower image, the centred masthead, the **ALL-CAPS** rule (no lowercase in any drawn string),
  the monochrome palette (every colour an equal-channel grey, so zero blue), the footer barcode +
  `HTTPS://KYROILL.STORE`, the LICENSEE block carrying the signature and the address the flow
  submitted, `PAGE 1 OF 1` and three distinct serials — straight from the PDF bytes. The
  hand-drawn signature is verified as real vector ink: multi-point paths inside the LICENSEE
  column, which a re-signed, typed-only license does not contain, inked in pure white with no
  silver pen left. Nothing
  draws behind the LICENSEE signature any more (no `.sign-watermark`, no `.license-cert__watermark`
  and no `/GS1` in the PDF); the flower's second draw is the LICENSOR approval stamp, asserted in
  the right column with its `kyrolll 0001` wordmark graphic tight against the flower and no
  duplicate vector text block (and the assertions that the removed
  `OFFICIAL VERIFIED SEAL` / `AUTHORIZED LICENSOR` lines are gone), and the
  hand-drawn issuance's micro-line is asserted to carry the full name that signed it. It also
  proves the name and the pad are one readiness machine: typing `MATAN MAMADOV` keeps the
  button locked until the pad is inked, a drawing with the name empty or a single word (`MATAN`)
  keeps it locked, and only both halves enable it — with no mode toggle in the stage.
  Stray clicks are watched from both stages: a click on the panel's own empty corner and a
  viewport-corner mouse click never close, reset or dismiss a gate or a signature in progress. The download page's re-sign field refuses a single word the same way; re-signing
  then downloads again, proving the new name replaces the old one in caps on the next issuance. It also
  asserts the gate posts a valid address to the configured newsletter provider (and never a
  malformed one, and never on a re-opened gate), that a stray click and Escape never dismiss a
  gate or the sign stage (only CANCEL does), that selecting a package passed on the download page
  re-opens the full gate and still requires the signature (nothing is auto-opened or prefilled,
  nothing is re-posted until submit, and the in-page grant is gone after a reload), and that gate
  input is never written to `localStorage`/`sessionStorage` (only the exclusive-claims cache
  and the catalog scroll key may appear). It proves the exclusive claim is durable: after a
  reload the buyer still sees the `PRIVATE MASTER // YOURS` / `OWNED` signature badge, and a
  version-2 claim seeded for another buyer paints the public `CLAIMED / SOLD OUT` badge. It
  drives the six-card catalog, walks each scheduled drop's countdown and in-page unlock
  (A.D.L is the newest — 19:00 Israel time, 2 November 2026 — and wears its own
  cover-pressed record), then claims ADLL's exclusive tier and proves the beat
  retires in place: the signature badge in the action slot, the intact cover, vinyl and player,
  no download trigger, no
  menu, no cold-link hand-off, no disabled control, and the same
  state on the catalog tile after a history walk without a reload. (The local preview keeps the
  live bus off, so the suite exercises the same seed/cache path the store uses without
  publishing into production.) It
  taps a
  tile with a real mouse and a real touch to prove Back and ALL BEATS land on the remembered
  catalog offset. It needs
  Chromium + root `node_modules`,
  which the sandbox does not install. To run it without touching the checkout, copy the repo
  into a `node:22` container and install there:
  `docker run --rm -v "$PWD":/src:ro -w /work node:22 bash -lc 'cp -r /src/. /work/ && cd /work && npm i @playwright/test@1.63.0 && npx playwright install --with-deps chromium && node --test brand-design.test.mjs'`.

## Deliberate behaviour worth knowing

Downloads are plain same-origin files. The single exclusive package sits behind the two-step gate —
an email address and then the license agreement — with no social like, follow or subscribe
step, which is a lead-capture courtesy rather than
enforcement — the files themselves are public and nothing on
the server blocks them, and the grant token is just a URL parameter. The strict half of
"genuine interaction" is what a static page can actually enforce: the **full name AND a drawn
signature** captured in the sign step — both are required on the one pad, so
neither a typed name alone nor a bare drawing can stand in for the other (a single word, a blank
field, an unsigned pad and a token dot are all refused before the unlock button will move, and
the submit handler refuses them again if the attribute is stripped).
The gate has one exit — its CANCEL button. There is no backdrop to tap and Escape is inert, so
a stray tap or key cannot wipe a gate or a signature in progress. The in-page `grants` record never skips a
selection: a visitor who passes a package and selects it again in the same view is asked in full
again, with the signature stage empty and locked, while a reload, a new tab or another browser is
asked from scratch. The
email is the one thing that can leave the browser: with `KYROlll_NEWSLETTER` configured, the gate
posts the address to that provider (the opt-in box is a required part of every gate). The
exclusive claim is the one piece of state the store persists on purpose: it retires a beat's
leases (and its whole download area) across every page, every tab and every device (seed + live
bus), and it
survives a reload so the buyer keeps the `OWNED / YOURS` marker and nobody can claim the same
rights twice. It is still a storefront record, not a server-side lock — the files stay public
and the ntfy topic is public — so a rights sale made outside the browser should ship with
`exclusiveLocked: true` in `catalog.js`.

`index.html` pre-renders the active release's beat card so a direct beat link
(`?beat=…`) paints without a flash; `script.js` replaces the grid contents right after
parse. Home is the default state: the head only adds `beat-page` when the URL carries
`?beat=`, and `html:not(.beat-page) #grid > .beat-detail` keeps that pre-rendered card
hidden on the home route — so entering the store never flashes a beat page before the
homepage hero. That rule is **`display: none`, not `visibility: hidden`**: a
visually-hidden card is still laid out, so the browser fetched its cover (93KB, at
`fetchpriority="high"`), its `assets/vinyl-classic.png` record background (266KB) and its
label artwork (28KB) on every home visit — ~390KB, competing with the hero's own flower —
only for `script.js` to discard the card a moment later. Measured on the home route, taking
the card out of the render tree drops `vinyl-classic.png` and `kyrolll-flower-label.png` from
the load entirely. Do not restore `visibility` here, and keep the pre-rendered cover
`loading="lazy"` for the same reason.

## `kyroiii-plugin/` is a separate product surface

`kyroiii-plugin/` holds a self-contained JUCE 8 AU/VST3/Standalone mastering meter and
diagnostic console. It is not part of the static storefront, shares no runtime code with
it, and its maintainer contract lives in `kyroiii-plugin/AGENTS.md` — read that file
before changing anything under the folder. In particular:

- **The storefront's monochrome/equal-channel rules do not apply inside
  `kyroiii-plugin/`.** That workspace deliberately uses its own matte-black / brushed-gold
  / warm-brown palette (`kyroiii-plugin/src/ui/KyroTheme.h`,
  `kyroiii-plugin/preview/style.css`). Keep every gold literal inside that folder; never
  edit the root `style.css`, the storefront scripts or a store asset to satisfy the
  plug-in design, and never move a plug-in accent into the store.
- **The plug-in has its own gate:** `cd kyroiii-plugin && bash scripts/verify.sh` checks
  the workspace layout, shell syntax, CMake preset JSON, brand tokens, documentation
  links and the dependency-free DSP tests. `bash kyroiii-plugin/scripts/build-macos.sh`
  is the full AU/VST3/Standalone build and needs CMake 3.22+ plus a macOS SDK
  (full Xcode is recommended for signing and Logic Pro registration); it is not
  part of the storefront's Playwright or Node test commands.
- **`kyroiii-plugin/preview/` is a design reference only.** The shipping surface is the
  C++ JUCE UI in `kyroiii-plugin/src/ui/`; the HTML preview must not be wired into the
  store's pages or served by `server.mjs` as product UI.
- **`kyroiii-plugin/VERSION`** is the workspace version. Keep it, `CMakeLists.txt`, the
  README status block and the preview footer in step when the version moves.
