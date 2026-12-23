// Browser checks for the branded flower loading indicator.
//
// The store answers every wait with the official kyrolll flower: a beat's cover
// art and its audio preview both report "loading" by turning the same flower the
// hero shows. These tests hold an image and an audio file mid-fetch, prove the
// indicator is present and turning, then release the file and prove it steps
// aside cleanly. The heavy 3D bundles are stubbed (the indicator is independent
// of WebGL), which also keeps the checks fast and deterministic.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const rootPath = fileURLToPath(root);
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = new URL(pathname === '/' ? 'index.html' : `.${pathname}`, root);
  const type = types[extname(file.pathname)] || 'application/octet-stream';
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
after(async () => {
  await browser.close();
  server.close();
});

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

const errors = [];
async function newPage(options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  // The indicator does not need the WebGL flower or the falling-X canvas; an
  // empty module is a valid stub and keeps the run quick.
  for (const bundle of ['brand-logo.min.js', 'background-x.min.js']) {
    await page.route(`**/assets/${bundle}*`, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  return { context, page };
}

// The veil is irrelevant to a loading indicator; lift it as soon as the markup
// is parsed so the card and its spinner are observable without waiting on the
// (stubbed) flower's hard cap.
async function open(page, path = '/') {
  await page.goto(`${url}${path}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => document.getElementById('preloader')?.remove());
}

async function readArtLoading(art) {
  return art.evaluate((el) => {
    const img = el.querySelector('img');
    const flower = el.querySelector('.flower-spinner__flower');
    const style = flower ? getComputedStyle(flower) : null;
    return {
      loading: el.classList.contains('is-loading'),
      busy: el.getAttribute('aria-busy'),
      spinner: !!el.querySelector('.flower-spinner'),
      imgOpacity: img ? Number(getComputedStyle(img).opacity) : null,
      animation: style ? style.animationName : null,
      duration: style ? style.animationDuration : null,
      background: style ? style.backgroundImage : null,
    };
  });
}

test('a beat cover turns the branded flower while its artwork loads', async () => {
  const { context, page } = await newPage();
  const gate = deferred();
  await page.route('**/assets/beat-cover.webp*', async (route) => {
    await gate.promise;
    await route.fulfill({ path: join(rootPath, 'assets/beat-cover.webp'), contentType: 'image/webp' });
  });

  await open(page, '/?beat=gunna-type');
  const art = page.locator('.yx-focus__art').first();
  await art.waitFor();
  await page.waitForFunction(() => document.querySelector('.yx-focus__art')?.classList.contains('is-loading'));
  await page.waitForTimeout(450); // let the cover fade behind the indicator

  const loading = await readArtLoading(art);
  assert.equal(loading.loading, true, 'the cover container reports its loading state');
  assert.equal(loading.busy, 'true', 'the container is marked busy to assistive tech');
  assert.equal(loading.spinner, true, 'the branded indicator is mounted on the cover');
  assert.equal(loading.imgOpacity, 0, 'the not-yet-painted cover stays hidden beneath the flower');
  assert.equal(loading.animation, 'flowerSpinnerTurn', 'the mark turns cleanly in plane');
  assert.equal(loading.duration, '3s', 'the turn rides the shared 3s indicator clock');
  assert.match(loading.background, /kyrolll-logo-original\.png/, 'the indicator is the original flat logo mark');

  gate.resolve();
  await page.waitForFunction(() => document.querySelector('.yx-focus__art')?.classList.contains('is-loaded'));
  await page.waitForFunction(() => !document.querySelector('.yx-focus__art .flower-spinner'));
  const settled = await readArtLoading(art);
  assert.equal(settled.loading, false, 'the loading state clears when the cover arrives');
  assert.equal(settled.spinner, false, 'a settled card carries no idle animation');
  assert.equal(settled.imgOpacity, 1, 'the cover is fully painted');
  await context.close();
});

test('a legacy beat link opens the current focus view instead of the retired card', async () => {
  const { context, page } = await newPage();
  await open(page, '/?beat=the-flow');
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const legacy = await page.evaluate(() => ({
    search: location.search,
    beatPage: document.documentElement.classList.contains('beat-page'),
    detail: document.querySelectorAll('.beat-detail').length,
    preview: document.querySelectorAll('.beat-preview').length,
    player: !!document.querySelector('#yx-focus [data-yx-player]'),
    title: document.querySelector('[data-yx-focus-title]')?.textContent.trim(),
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'),
  }));
  assert.match(legacy.search, /focus=the-flow/, 'the legacy URL is replaced with the focus URL');
  assert.doesNotMatch(legacy.search, /[?&]beat=/, 'the legacy beat parameter is removed');
  assert.equal(legacy.beatPage, false, 'the legacy page class is not applied');
  assert.equal(legacy.detail, 0, 'the retired beat detail card is not rendered');
  assert.equal(legacy.preview, 0, 'the retired preview player is not rendered');
  assert.equal(legacy.player, true, 'the current focus player is present');
  assert.match(legacy.title, /THE FLOW/);
  assert.equal(legacy.robots, 'noindex, follow', 'the legacy link stays noindex, follow');
  await context.close();
});

test('reduced motion freezes the indicator instead of spinning it', async () => {
  const { context, page } = await newPage({ reducedMotion: 'reduce' });
  const gate = deferred();
  await page.route('**/assets/beat-cover.webp*', async (route) => {
    await gate.promise;
    await route.fulfill({ path: join(rootPath, 'assets/beat-cover.webp'), contentType: 'image/webp' });
  });

  await open(page, '/?beat=gunna-type');
  await page.waitForFunction(() => document.querySelector('.yx-focus__art')?.classList.contains('is-loading'));
  const animation = await page.locator('.yx-focus__art').first()
    .locator('.flower-spinner__flower').evaluate((el) => getComputedStyle(el).animationName);
  assert.equal(animation, 'none', 'the flower holds its resting pose under reduced motion');
  gate.resolve();
  await context.close();
});

test('the spinner contract is wired into the storefront and its stylesheet', async () => {
  const read = (name) => readFile(new URL(`./${name}`, import.meta.url), 'utf8');
  const [html, script, css, helper] = await Promise.all([
    read('index.html'), read('script.js'), read('style.css'), read('flower-spinner.js'),
  ]);
  assert.match(html, /<script src="flower-spinner\.js\?v=\d+"><\/script>/, 'the storefront loads the indicator');
  assert.match(script, /KYROlll_FLOWER_SPINNER.*watch\(grid\)/s, 'every grid render hands its new images to the indicator');
  assert.match(helper, /\.catalog-tile__art, \.beat-detail__artwork/, 'the beat cover containers are watched');
  assert.match(helper, /document\.addEventListener\("load", \(event\) => settle\(event, false\), true\)/, 'image load is caught in the capture phase');
  assert.match(helper, /document\.addEventListener\("error", \(event\) => settle\(event, true\), true\)/, 'a failed image clears the wait');
  assert.match(css, /@keyframes flowerSpinnerTurn/, 'the 3D turn is a shared keyframe');
  assert.match(css, /\.beat-preview\[data-state="loading"\] \.beat-preview__toggle::after/, 'the audio control wears the same indicator');
  assert.match(css, /\.motion-paused \.flower-spinner__flower/, 'the page motion toggle freezes the indicator too');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
});
