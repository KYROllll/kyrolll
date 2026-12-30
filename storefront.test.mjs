// The archive home: a Yeezy-minimal grid, a focused record and its packages.
//
// These checks prove the home shape end to end: a solid pitch-black page with
// a compact grid and the category menu, a fixed spinning flower in the header,
// an in-place zoom focus sheet carrying the preview player and the three free
// packages wired into the real email + license gate, and no sideways scroll on
// a phone. A legacy `?beat=` link folds into the same focus view.
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import { extname } from 'node:path';

const root = new URL('./', import.meta.url);
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.zip': 'application/zip',
};

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = new URL(pathname === '/' ? 'index.html' : `.${pathname}`, root).pathname;
  try {
    const stat = await fs.stat(file);
    const type = types[extname(file)] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      const start = match && match[1] ? Number(match[1]) : 0;
      const end = match && match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1,
      });
      createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': stat.size });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const NOW = '2026-11-10T12:00:00Z';
const homeUrl = `${base}/?now=${encodeURIComponent(NOW)}`;

/* The suite never talks to GitHub. The tools view's live release sync is
   stubbed per page (offline answers fall back to catalog.json), and any
   release asset answers from memory as an attachment. */
async function stubStudioNetwork(page) {
  await page.route('https://api.github.com/**', (route) => route.fulfill({
    status: 503, contentType: 'application/json', body: '{}',
  }));
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({
    status: 503, contentType: 'text/plain', body: '',
  }));
  await page.route('https://github.com/**', (route) => route.fulfill({
    status: 200,
    headers: {
      'content-disposition': 'attachment; filename="KYROlll-MANAGER-test.dmg"',
      'content-type': 'application/octet-stream',
    },
    body: 'test',
  }));
  // The beat gate still records its licence submission on Formspree; the suite
  // answers it locally (CORS included, so the browser accepts the JSON POST) and
  // never sends a real submission. Drop opt-ins go to Supabase instead.
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, accept',
      'access-control-allow-methods': 'POST, OPTIONS',
    },
    body: '{"ok":true}',
  }));
}

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => {
  if (browser) await browser.close();
  server.close();
});

async function openHome(options = {}) {
  const { art = false, now = NOW, studio = false, ...contextOptions } = options;
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (studio) await stubStudioNetwork(page);
  if (art) {
    // The shipped register is empty on purpose (no artwork until the first
    // official upload). Register one piece for this check so the gallery, the
    // live nav link and the collector focus zoom are exercised end to end.
    await page.route(/\/catalog\.js(?:\?|$)/, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(
        'window.KYROlll_ARTWORKS = [];',
        'window.KYROlll_ARTWORKS = [{ id: "pink-study-01", title: "PINK STUDY 01", beatId: "white-night", year: 2026, src: "assets/artwork/pink-study-01.svg", medium: "INK & MARKER ON PAPER" }];'
      );
      assert.notEqual(body, source, 'the test can register an artwork in the catalog');
      await route.fulfill({ response, body });
    });
  }
  const url = now === NOW ? homeUrl : `${base}/?now=${encodeURIComponent(now)}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  return { context, page, errors };
}

test('the home is a solid black compact grid with the category menu', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  const home = await page.evaluate(() => {
    const grid = document.querySelector('#yx-grid');
    const cards = [...grid.querySelectorAll('.yx-card')];
    const flower = document.querySelector('.site-header__flower img');
    return {
      cards: cards.length,
      columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      first: cards[0].innerText.replace(/\n/g, ' | '),
      count: document.querySelector('[data-yx-count]').textContent,
      filters: [...document.querySelectorAll('.yx-filter')].map((node) => node.textContent.trim()),
      filterBars: document.querySelectorAll('.yx-filters').length,
      types: Object.fromEntries(['not-a-follower', 'mask', 'cochise-type-beat', 'no-cap'].map((id) => {
        const type = document.querySelector(`[data-yx-beat="${id}"] .yx-card__type`);
        return [id, type ? type.textContent.trim() : null];
      })),
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
      main: getComputedStyle(document.querySelector('main')).display,
      room: document.querySelectorAll('[data-room], .room').length,
      nav: [...document.querySelectorAll('.site-nav__link')].map((node) => ({
        text: node.textContent.replace(/\s+/g, ' ').trim(),
        disabled: node.getAttribute('aria-disabled') === 'true',
      })),
      active: document.querySelector('.site-nav__link.is-active').textContent.trim(),
      canvas: document.querySelectorAll('canvas').length,
      flower: flower && {
        animation: getComputedStyle(flower).animationName,
        box: flower.parentElement.getBoundingClientRect(),
        src: flower.getAttribute('src'),
      },
      bg: getComputedStyle(document.body).backgroundColor,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      dock: (() => {
        const header = document.querySelector('.site-header');
        const home = document.querySelector('#catalog');
        const box = header.getBoundingClientRect();
        const head = home.querySelector('.yx-home__head').getBoundingClientRect();
        return {
          position: getComputedStyle(header).position,
          top: Math.round(box.top),
          left: Math.round(box.left),
          width: Math.round(box.width),
          height: Math.round(box.height),
          padTop: Math.round(parseFloat(getComputedStyle(home).paddingTop)),
          firstInk: Math.round(head.top),
          transform: getComputedStyle(header).transform,
          willChange: getComputedStyle(header).willChange,
        };
      })(),
    };
  });
  assert.equal(home.cards, 14, 'all fourteen beat releases are in the grid');
  assert.equal(home.count, '14', 'the release count is derived from the beat catalog');
  assert.equal(home.columns, 4, 'the desktop grid is four compact columns');
  assert.equal(home.canvas, 0, 'the falling-petal canvas is gone');
  assert.equal(home.bg, 'rgb(0, 0, 0)', 'the page sits on solid pitch black');
  assert.match(home.first, /^14 \| NOT A FOLLOWER\. \| 140 BPM \/ C \| DROPPING SOON/, 'MELTDOWN is not a beat card; NOT A FOLLOWER. leads the beat grid');
  assert.doesNotMatch(home.first, /BEAT 14/, 'the redundant BEAT 14 subtitle is gone from the card');
  assert.deepEqual(home.filters, [], 'the BPM, TAG and PREVIEW filter pills are gone from the beats toolbar');
  assert.equal(home.filterBars, 0, 'the beats header keeps no filter toolbar');
  assert.equal(home.types['not-a-follower'], null, 'NOT A FOLLOWER. omits the redundant BEAT 14 subtitle line');
  assert.equal(home.types.mask, null, 'MASK omits the redundant BEAT 13 subtitle line');
  assert.equal(home.types['cochise-type-beat'], 'COCHISE TYPE BEAT', 'SORY keeps its legacy rapper type-beat subtitle');
  assert.equal(home.types['no-cap'], 'NBA YOUNGBOY TYPE BEAT', 'NO CAP keeps its legacy rapper type-beat subtitle');
  assert.match(home.title, /^kyrolll — FREE BEATS, UNTAGGED MP3, WAV & STEMS$/);
  assert.doesNotMatch(home.title + ' ' + home.description, /TYPE BEATS/, 'archive head copy drops TYPE BEATS while keeping kyrolll lowercase');
  assert.equal(home.main, 'none', 'the old catalog document is not below the archive');
  assert.equal(home.room, 0, 'the vinyl room is gone from the home route');
  assert.equal(home.overflow, 0, 'the home never scrolls sideways');
  // The bar is fixed and out of flow: the archive carries its exact height as
  // its top padding, so the first line of the catalog meets the bar's bottom
  // edge with no dead band and nothing tucked behind the bar.
  assert.equal(home.dock.position, 'fixed', 'the menu bar is fixed, not a sticky row in the flow');
  assert.equal(home.dock.top, 0, 'the bar is welded to the viewport top');
  assert.equal(home.dock.left, 0, 'the bar starts at the viewport left edge');
  assert.equal(home.dock.width, 1440, 'the bar spans the viewport');
  assert.equal(home.dock.padTop, home.dock.height, "the dock's top padding is the bar's measured height");
  assert.equal(home.dock.firstInk, home.dock.height, 'the catalog meets the bar with zero gap');
  assert.notEqual(home.dock.transform, 'none', 'the bar keeps its own hardware layer');
  assert.match(home.dock.willChange, /transform/, 'the bar is promoted for the life of the page');
  assert.equal(home.active, 'FREE BEATS', 'FREE BEATS is the active category');
  assert.deepEqual(home.nav, [
    { text: 'FREE BEATS', disabled: false },
    { text: 'TOOLS', disabled: false },
    { text: 'CALENDAR', disabled: false },
  ], 'FREE BEATS, TOOLS and CALENDAR are the top-level categories');
  assert.equal(await page.locator('.site-nav__link').filter({ hasText: 'PLUGIN DROP' }).count(), 0,
    'the retired PLUGIN DROP page is gone from the menu');

  // With no registered artwork the collection is absent, not an empty shell.
  const locked = await page.evaluate(() => ({
    galleryHidden: document.querySelector('#yx-artwork').hidden,
    cards: document.querySelectorAll('#yx-art-grid .yx-art-card').length,
    artLinks: document.querySelectorAll('[data-yx-nav-art], [data-yx-view="artwork"]').length,
    apparelLinks: [...document.querySelectorAll('.site-nav__link')].filter((node) => /APPAREL/.test(node.textContent)).length,
  }));
  assert.equal(locked.galleryHidden, true, 'the artwork view stays hidden until the first drop');
  assert.equal(locked.cards, 0, 'no artwork card and no placeholder is rendered');
  assert.equal(locked.artLinks, 0, 'the artwork category is gone from the top navigation');
  assert.equal(locked.apparelLinks, 0, 'the apparel category is gone from the top navigation');
  assert.match(home.flower.src, /kyrolll-logo\.png/, 'the header wears the brand logo');
  assert(home.flower.box.right > 1300, 'the flower sits in the top-right corner');
  assert(home.flower.box.width <= 26, 'the header flower stays a small mark');
  assert.equal(home.flower.animation, 'yxFlowerSpin', 'the header flower turns');

  // The bar is locked to the viewport: it stays whole and on top while the archive scrolls.
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.waitForTimeout(120);
  const pinned = await page.evaluate(() => {
    const header = document.querySelector('.site-header');
    const box = header.getBoundingClientRect();
    const flower = document.querySelector('.site-header__flower').getBoundingClientRect();
    const brand = document.querySelector('.site-brand').getBoundingClientRect();
    return {
      scrollY: Math.round(scrollY),
      position: getComputedStyle(header).position,
      top: Math.round(box.top),
      height: Math.round(box.height),
      flowerRight: Math.round(innerWidth - flower.right),
      flowerTop: Math.round(flower.top),
      brandTop: Math.round(brand.top),
      z: Number(getComputedStyle(header).zIndex),
    };
  });
  assert(pinned.scrollY > 300, 'the archive really scrolled under the bar');
  assert.equal(pinned.position, 'fixed', 'the header is a fixed bar, not a scrolled row');
  assert.equal(pinned.top, 0, 'the header stays locked to the viewport top');
  assert(pinned.height >= 60, 'the whole bar stays on screen, not a sliver');
  assert(pinned.flowerRight >= 0 && pinned.flowerRight <= 56, 'the flower stays pinned in the top-right corner');
  assert(pinned.flowerTop >= 0 && pinned.flowerTop < pinned.height, 'the flower stays inside the bar');
  assert(pinned.brandTop >= 0 && pinned.brandTop < pinned.height, 'the wordmark stays inside the bar');
  assert(pinned.z >= 50, 'the bar paints above the archive');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the CALENDAR view lists drops, filters them, opens records/plug-ins and the subscription guide', async () => {
  const { context, page, errors } = await openHome({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    now: '2026-12-25T12:00:00Z',
    studio: true,
  });
  assert.equal(await page.locator('.site-nav__calendar').count(), 1, 'the header carries one calendar view link');
  assert.equal(await page.locator('.app-gate').count(), 0, 'the calendar modal never opens on page load');

  // Every category-row item highlights in crisp white on hover, never a dark wash.
  for (const selector of ['.site-nav__link.is-active', '.site-nav__link[data-yx-view="tools"]', '.site-nav__calendar']) {
    const item = page.locator(selector).first();
    await item.hover();
    await page.waitForTimeout(260);
    const hover = await item.evaluate((node) => {
      const style = getComputedStyle(node);
      return { color: style.color, background: style.backgroundColor, hovered: node.matches(':hover') };
    });
    assert.equal(hover.hovered, true, `${selector} is hovered`);
    assert.equal(hover.color, 'rgb(255, 255, 255)', `${selector} turns crisp white on hover`);
    assert.equal(hover.background, 'rgba(0, 0, 0, 0)', `${selector} paints no dark hover background`);
  }
  // Pressing an item keeps the white highlight too.
  const toolsLink = page.locator('.site-nav__link[data-yx-view="tools"]');
  const toolsBox = await toolsLink.boundingBox();
  await page.mouse.move(toolsBox.x + toolsBox.width / 2, toolsBox.y + toolsBox.height / 2);
  await page.mouse.down();
  const pressed = await toolsLink.evaluate((node) => getComputedStyle(node).color);
  await page.mouse.move(4, 4);
  await page.mouse.up();
  assert.equal(pressed, 'rgb(255, 255, 255)', 'the pressed category item stays crisp white');

  // CALENDAR is a view switch in place, addressable as ?view=calendar.
  await page.locator('.site-nav__calendar').click();
  await page.waitForSelector('#yx-calendar:not([hidden])');
  const view = await page.evaluate(() => {
    const cell = (key) => {
      const node = document.querySelector(`[data-yx-calendar-day="${key}"]`);
      return node && { text: node.innerText.replace(/\s+/g, ' ').trim() };
    };
    return {
      url: location.pathname + location.search,
      active: document.querySelector('.site-nav__link.is-active')?.textContent.trim(),
      catalogHidden: document.querySelector('#catalog').hidden,
      toolsHidden: document.querySelector('#yx-tools').hidden,
      title: document.querySelector('#yx-cal-title')?.textContent.trim(),
      month: document.querySelector('[data-yx-calendar-month]')?.textContent.trim(),
      today: (() => {
        const node = document.querySelector('.yx-cal__cell.is-today');
        return node && { key: node.getAttribute('data-yx-calendar-day'), current: node.getAttribute('aria-current') };
      })(),
      filters: [...document.querySelectorAll('[data-yx-calendar-filter]')].map((node) => ({
        key: node.getAttribute('data-yx-calendar-filter'),
        label: node.textContent.trim(),
        pressed: node.getAttribute('aria-pressed'),
      })),
      days: [...document.querySelectorAll('[data-yx-calendar-day]')].map((node) => node.getAttribute('data-yx-calendar-day')),
      dayHidden: document.querySelector('#yx-calendar-day')?.hidden,
      count: document.querySelector('[data-yx-calendar-count]')?.textContent,
      sory: cell('2026-12-23'),
      nocap: cell('2026-12-04'),
      soul: cell('2026-12-12'),
      meltdown: cell('2026-12-25'),
      mask: cell('2026-12-29'),
      outside: [...document.querySelectorAll('.yx-cal__cell.is-outside')].map((node) => {
        const style = getComputedStyle(node);
        return {
          text: node.textContent.trim(),
          nums: node.querySelectorAll('.yx-cal__num').length,
          marks: node.querySelectorAll('.yx-cal__mark').length,
          hidden: node.getAttribute('aria-hidden'),
          background: style.backgroundColor,
          pattern: style.backgroundImage,
          border: style.borderRightColor,
          borderBottom: style.borderBottomColor,
          pointerEvents: style.pointerEvents,
        };
      }),
      markers: [...document.querySelectorAll('.yx-cal__mark')].map((mark) => {
        const style = getComputedStyle(mark);
        const flower = mark.querySelector('.yx-cal__mark-flower');
        return {
          text: mark.textContent.trim(),
          background: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          borderWidth: style.borderTopWidth,
          borderStyle: style.borderTopStyle,
          boxShadow: style.boxShadow,
          padding: style.padding,
          flower: flower && {
            src: flower.getAttribute('src'),
            animation: getComputedStyle(flower).animationName,
          },
        };
      }),
      maskMark: (() => {
        const mark = document.querySelector('[data-yx-calendar-day="2026-12-29"] .yx-cal__mark');
        if (!mark) return null;
        const style = getComputedStyle(mark);
        const flower = mark.querySelector('.yx-cal__mark-flower');
        const flowerStyle = flower && getComputedStyle(flower);
        return {
          text: mark.textContent.trim(),
          className: mark.className,
          background: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          color: style.color,
          borderWidth: style.borderTopWidth,
          borderStyle: style.borderTopStyle,
          boxShadow: style.boxShadow,
          padding: style.padding,
          fontWeight: style.fontWeight,
          flower: flower && {
            src: flower.getAttribute('src'),
            hidden: flower.getAttribute('aria-hidden'),
            animation: flowerStyle.animationName,
            duration: flowerStyle.animationDuration,
            iteration: flowerStyle.animationIterationCount,
            box: flower.getBoundingClientRect().width,
          },
        };
      })(),
      subscribe: (() => {
        const button = document.querySelector('#yx-calendar [data-calendar-open]');
        return button && { label: button.textContent.replace(/\s+/g, ' ').trim(), expanded: button.getAttribute('aria-expanded') };
      })(),
    };
  });
  assert.match(view.url, /view=calendar/, 'the calendar view is addressable in the URL');
  assert.equal(view.active, 'CALENDAR', 'CALENDAR is the active category');
  assert.equal(view.catalogHidden, true, 'the beat archive is hidden in the calendar view');
  assert.equal(view.toolsHidden, true, 'the tools view stays hidden in the calendar view');
  assert.equal(view.title, 'CALENDAR', 'the view carries its own heading');
  assert.equal(view.month, 'DECEMBER 2026', 'the calendar opens on the month that holds today');
  assert.deepEqual(view.today, { key: '2026-12-25', current: 'date' }, 'today is highlighted in Asia/Jerusalem');
  assert.deepEqual(view.filters.map((item) => item.label), ['ALL', 'BEATS', 'PLUG-INS'], 'the three category filters are present');
  assert.deepEqual(view.days, ['2026-12-04', '2026-12-12', '2026-12-23', '2026-12-25', '2026-12-29'], 'only scheduled days are actionable in the month');
  assert.equal(view.dayHidden, true, 'the day schedule starts closed');
  assert.equal(view.count, '16', 'thirteen scheduled beats plus FLESH, SOUL and MELTDOWN are counted');
  assert.match(view.sory.text, /23 .*SORY/, 'SORY carries its release day and name');
  assert.match(view.nocap.text, /04 .*NO CAP/, 'NO CAP carries its release day and name');
  assert.match(view.soul.text, /12 .*SOUL/, 'SOUL carries its release day and name');
  assert.match(view.meltdown.text, /25 .*MELTDOWN/, 'MELTDOWN carries its release day and name');
  assert.match(view.mask.text, /29 .*MASK/, 'MASK carries its release day and name');
  assert.ok(view.outside.length >= 4, 'the December grid still reserves its trailing/leading out-of-month cells');
  assert.ok(view.outside.every((item) => item.text === '' && item.nums === 0 && item.marks === 0 &&
    item.hidden === 'true' && item.pointerEvents === 'none'),
  'out-of-month cells carry no adjacent-month day numbers, labels or drop marks');
  assert.ok(view.outside.every((item) => item.background === 'rgb(3, 3, 3)' &&
    /^repeating-linear-gradient\(/.test(item.pattern) &&
    item.pattern.includes('rgba(255, 255, 255, 0.035)') && item.pattern.includes('7px') &&
    item.border === 'rgb(18, 18, 18)' && item.borderBottom === 'rgb(18, 18, 18)'),
  'out-of-month cells wear the subtle dark diagonal hatch and muted hairline frame');
  assert.deepEqual(view.maskMark && {
    text: view.maskMark.text,
    background: view.maskMark.background,
    backgroundImage: view.maskMark.backgroundImage,
    color: view.maskMark.color,
    borderWidth: view.maskMark.borderWidth,
    borderStyle: view.maskMark.borderStyle,
    boxShadow: view.maskMark.boxShadow,
    padding: view.maskMark.padding,
  }, {
    text: 'MASK',
    background: 'rgba(0, 0, 0, 0)',
    backgroundImage: 'none',
    color: 'rgb(255, 255, 255)',
    borderWidth: '0px',
    borderStyle: 'none',
    boxShadow: 'none',
    padding: '0px',
  }, 'the scheduled MASK drop marker uses frameless tech styling with no chip border or fill');
  assert.match(view.maskMark.className, /is-pending/, 'the MASK marker is marked as an upcoming drop');
  assert.equal(view.maskMark.fontWeight, '700', 'the scheduled marker carries bold weight');
  assert.deepEqual(view.maskMark.flower, {
    src: 'assets/kyrolll-logo.png?v=2',
    hidden: 'true',
    animation: 'yxFlowerSpin',
    duration: '16s',
    iteration: 'infinite',
    box: 9,
  }, 'the MASK marker leads with the turning kyrolll flower');
  assert.ok(view.markers.length >= 4, 'the month grid carries markers for its scheduled drops');
  for (const marker of view.markers) {
    assert.equal(marker.borderWidth, '0px', `${marker.text} marker has no frame border`);
    assert.equal(marker.borderStyle, 'none', `${marker.text} marker has no border style`);
    assert.equal(marker.background, 'rgba(0, 0, 0, 0)', `${marker.text} marker has no chip fill`);
    assert.equal(marker.backgroundImage, 'none', `${marker.text} marker has no chip texture`);
    assert.equal(marker.boxShadow, 'none', `${marker.text} marker casts no chip shadow`);
    assert.equal(marker.padding, '0px', `${marker.text} marker has no chip padding`);
    assert.equal(marker.flower?.src, 'assets/kyrolll-logo.png?v=2', `${marker.text} marker carries the flower logo`);
    assert.equal(marker.flower?.animation, 'yxFlowerSpin', `${marker.text} marker flower turns`);
  }
  assert.match(view.subscribe.label, /SUBSCRIBE TO CALENDAR/i, 'the view carries its dedicated subscribe action');
  assert.equal(view.subscribe.expanded, 'false');

  // Month navigation moves through the timeline and TODAY returns to the current month.
  await page.locator('[data-yx-calendar-prev]').click();
  const nov = await page.evaluate(() => ({
    month: document.querySelector('[data-yx-calendar-month]')?.textContent.trim(),
    days: [...document.querySelectorAll('[data-yx-calendar-day]')].map((node) => node.getAttribute('data-yx-calendar-day')),
    texas: document.querySelector('[data-yx-calendar-day="2026-11-23"]')?.innerText.replace(/\s+/g, ' ').trim(),
  }));
  assert.equal(nov.month, 'NOVEMBER 2026', 'PREV moves to the previous month');
  assert.ok(nov.days.includes('2026-11-23'), 'TEXAS TAPE is marked in November');
  assert.match(nov.texas, /TEXAS TAPE/, 'the scheduled day carries its drop name');
  // The first beat drop, FLESH, is on the timeline on its repo-verified date.
  await page.locator('[data-yx-calendar-prev]').click();
  const oct = await page.evaluate(() => ({
    month: document.querySelector('[data-yx-calendar-month]')?.textContent.trim(),
    flesh: document.querySelector('[data-yx-calendar-day="2026-10-08"]')?.innerText.replace(/\s+/g, ' ').trim(),
  }));
  assert.equal(oct.month, 'OCTOBER 2026', 'PREV reaches October 2026');
  assert.match(oct.flesh, /08 .*FLESH/, 'FLESH carries its repo-verified release day and name');
  await page.locator('[data-yx-calendar-day="2026-10-08"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#yx-calendar-day')).visibility === 'visible');
  const fleshDay = await page.evaluate(() => {
    const card = document.querySelector('#yx-calendar-list [data-yx-calendar-kind="beat"]');
    return {
      text: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
      id: card?.getAttribute('data-yx-calendar-beat'),
    };
  });
  assert.match(fleshDay.text, /BEAT DROP/, 'FLESH opens in the day schedule as a beat drop');
  assert.match(fleshDay.text, /FLESH/, 'the FLESH day slot names the record');
  assert.match(fleshDay.text, /OUT NOW/, 'FLESH is live');
  assert.match(fleshDay.text, /OPEN RECORD/, 'the FLESH slot opens its record');
  assert.match(fleshDay.img, /flesh\.webp/, 'FLESH keeps its FREE BEATS cover art');
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);
  await page.locator('[data-yx-calendar-today]').click();
  await page.locator('[data-yx-calendar-next]').click();
  assert.equal(await page.locator('[data-yx-calendar-month]').textContent(), 'JANUARY 2027', 'NEXT moves to the next month');
  assert.equal(await page.locator('[data-yx-calendar-day]').count(), 1, 'only NOT A FOLLOWER. is scheduled in January 2027');
  const janFirst = await page.locator('[data-yx-calendar-day="2027-01-01"]').innerText();
  assert.match(janFirst.replace(/\s+/g, ' '), /01 .*NOT A FOLLOWER\./, 'NOT A FOLLOWER. carries its January release day and name');
  await page.locator('[data-yx-calendar-filter="beats"]').click();
  assert.equal(await page.locator('[data-yx-calendar-day]').count(), 1, 'BEATS keeps the January beat day');
  assert.equal(await page.locator('[data-yx-calendar-day="2027-01-01"]').count(), 1, 'NOT A FOLLOWER. is a beat day under BEATS');
  await page.locator('[data-yx-calendar-day="2027-01-01"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#yx-calendar-day')).visibility === 'visible');
  const janDay = await page.evaluate(() => {
    const card = document.querySelector('#yx-calendar-list [data-yx-calendar-beat="not-a-follower"]');
    const status = card?.querySelector('.yx-cal-card__status.is-pending');
    const cardStyle = card ? getComputedStyle(card) : null;
    const statusStyle = status ? getComputedStyle(status) : null;
    const dotStyle = status ? getComputedStyle(status, '::before') : null;
    return {
      title: document.querySelector('[data-yx-calendar-day-title]')?.textContent.trim(),
      cardCount: document.querySelectorAll('#yx-calendar-list .yx-cal-card').length,
      text: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
      pending: status && {
        cardBackground: cardStyle.backgroundColor,
        cardBorder: cardStyle.borderTopColor,
        cardShadow: cardStyle.boxShadow,
        background: statusStyle.backgroundColor,
        color: statusStyle.color,
        border: statusStyle.borderTopColor,
        dot: dotStyle.backgroundColor,
        dotWidth: dotStyle.width,
      },
    };
  });
  assert.match(janDay.title, /01 JANUARY 2027/, 'the NOT A FOLLOWER. day names its date');
  assert.equal(janDay.cardCount, 1, 'the NOT A FOLLOWER. day lists one time slot');
  assert.match(janDay.text, /BEAT DROP/, 'NOT A FOLLOWER. is listed as a beat drop');
  assert.match(janDay.text, /21:00/, 'NOT A FOLLOWER. shows its Asia/Jerusalem release hour');
  assert.match(janDay.text, /NOT A FOLLOWER\./, 'NOT A FOLLOWER. carries its catalog title and trailing period');
  assert.doesNotMatch(janDay.text, /BEAT 14/, 'NOT A FOLLOWER. carries no redundant BEAT 14 subtitle in the day view');
  assert.match(janDay.text, /DROPPING SOON/, 'NOT A FOLLOWER. is still scheduled at the test clock');
  assert.match(janDay.img, /assets\/not-a-follower\.webp/, 'NOT A FOLLOWER. keeps its cover art');
  assert.deepEqual(janDay.pending, {
    cardBackground: 'rgb(7, 7, 7)',
    cardBorder: 'rgb(255, 255, 255)',
    cardShadow: 'none',
    background: 'rgb(11, 11, 11)',
    color: 'rgb(255, 255, 255)',
    border: 'rgb(255, 255, 255)',
    dot: 'rgb(255, 255, 255)',
    dotWidth: '4px',
  }, 'NOT A FOLLOWER. uses crisp dark tech card styling with a white border and indicator, not a heavy light box');
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);
  await page.locator('[data-yx-calendar-filter="all"]').click();
  await page.locator('[data-yx-calendar-today]').click();
  assert.equal(await page.locator('[data-yx-calendar-month]').textContent(), 'DECEMBER 2026', 'TODAY returns to the current month');

  // Category filters narrow the month without a reload.
  await page.locator('[data-yx-calendar-filter="beats"]').click();
  assert.equal(await page.locator('[data-yx-calendar-day]').count(), 3, 'BEATS shows only scheduled beat days');
  assert.equal(await page.locator('[data-yx-calendar-day="2026-12-29"]').count(), 1, 'MASK is a beat day under BEATS');
  assert.equal(await page.locator('[data-yx-calendar-day="2026-12-25"]').count(), 0, 'the plug-in day is hidden under BEATS');
  assert.equal(await page.locator('[data-yx-calendar-filter="beats"]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-yx-calendar-filter="plugins"]').click();
  assert.equal(await page.locator('[data-yx-calendar-day]').count(), 2, 'PLUG-INS shows SOUL and MELTDOWN');
  assert.equal(await page.locator('[data-yx-calendar-day="2026-12-12"]').count(), 1);
  assert.equal(await page.locator('[data-yx-calendar-day="2026-12-25"]').count(), 1);
  assert.equal(await page.locator('[data-yx-calendar-filter="plugins"]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-yx-calendar-filter="all"]').click();
  assert.equal(await page.locator('[data-yx-calendar-day]').count(), 5, 'ALL restores the full month');
  assert.equal(await page.locator('[data-yx-calendar-count]').textContent(), '16');

  // Choosing a scheduled day animates into the day schedule with time slots and actions.
  await page.locator('[data-yx-calendar-day="2026-12-25"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#yx-calendar-day')).visibility === 'visible');
  const day = await page.evaluate(() => {
    const panel = document.querySelector('#yx-calendar-day');
    const card = document.querySelector('#yx-calendar-list .yx-cal-card');
    return {
      visible: !panel.hidden,
      title: document.querySelector('[data-yx-calendar-day-title]')?.textContent.trim(),
      cardCount: document.querySelectorAll('#yx-calendar-list .yx-cal-card').length,
      cardText: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
      transition: getComputedStyle(panel).transitionDuration,
      monthInert: document.querySelector('[data-yx-calendar-month-view]')?.inert,
      back: document.querySelector('[data-yx-calendar-back]')?.textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  assert.equal(day.visible, true, 'the day schedule opens');
  assert.match(day.title, /FRIDAY · 25 DECEMBER 2026/, 'the day heading names the Asia/Jerusalem date');
  assert.equal(day.cardCount, 1, 'the day lists its time slot');
  assert.match(day.cardText, /PLUG-IN DROP/, 'MELTDOWN is listed as a plug-in drop');
  assert.match(day.cardText, /00:00/, 'the time slot shows the Asia/Jerusalem hour');
  assert.match(day.cardText, /MELTDOWN/, 'the slot names MELTDOWN');
  assert.match(day.cardText, /OUT NOW/, 'the released plug-in reads live at the test clock');
  assert.match(day.cardText, /MT-201/, 'the slot keeps the product id');
  assert.match(day.cardText, /OPEN IN STUDIO TOOLS/, 'the slot carries its direct action');
  assert.match(day.img, /kyrolll-meltdown-plugin\.jpg/, 'the slot shows the plug-in artwork');
  assert.notEqual(day.transition, '0s', 'the day view animates in');
  assert.equal(day.monthInert, true, 'the month stays laid out behind the day view');
  assert.match(day.back, /MONTH/, 'the day view offers a quick toggle back to MONTH');
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);

  // The MASK day opens its own hours schedule with the cover and the 21:00 slot.
  await page.locator('[data-yx-calendar-day="2026-12-29"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#yx-calendar-day')).visibility === 'visible');
  const maskDay = await page.evaluate(() => {
    const card = document.querySelector('#yx-calendar-list [data-yx-calendar-beat="mask"]');
    return {
      title: document.querySelector('[data-yx-calendar-day-title]')?.textContent.trim(),
      cardCount: document.querySelectorAll('#yx-calendar-list .yx-cal-card').length,
      text: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
    };
  });
  assert.match(maskDay.title, /29 DECEMBER 2026/, 'the MASK day names its date');
  assert.equal(maskDay.cardCount, 1, 'the MASK day lists one time slot');
  assert.match(maskDay.text, /BEAT DROP/, 'MASK is listed as a beat drop');
  assert.match(maskDay.text, /21:00/, 'MASK shows its Asia/Jerusalem release hour');
  assert.match(maskDay.text, /MASK/, 'MASK carries its catalog title');
  assert.doesNotMatch(maskDay.text, /BEAT 13/, 'MASK carries no redundant BEAT 13 subtitle in the day view');
  assert.match(maskDay.text, /DROPPING SOON/, 'MASK is still scheduled at the test clock');
  assert.match(maskDay.img, /assets\/mask\.webp/, 'MASK keeps its cover art');
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);

  // A beat day opens its own hours schedule with cover art and the OPEN RECORD action.
  await page.locator('[data-yx-calendar-day="2026-12-23"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#yx-calendar-day')).visibility === 'visible');
  const soryDay = await page.evaluate(() => {
    const card = document.querySelector('#yx-calendar-list [data-yx-calendar-beat="cochise-type-beat"]');
    return {
      title: document.querySelector('[data-yx-calendar-day-title]')?.textContent.trim(),
      cardCount: document.querySelectorAll('#yx-calendar-list .yx-cal-card').length,
      text: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
    };
  });
  assert.match(soryDay.title, /23 DECEMBER 2026/, 'the beat day names its date');
  assert.equal(soryDay.cardCount, 1, 'the SORY day lists one time slot');
  assert.match(soryDay.text, /BEAT DROP/, 'SORY is listed as a beat drop');
  assert.match(soryDay.text, /23:00/, 'SORY shows its Asia/Jerusalem release hour');
  assert.match(soryDay.text, /SORY/, 'SORY carries its catalog title');
  assert.match(soryDay.text, /COCHISE TYPE BEAT/, 'SORY keeps its legacy rapper type-beat subtitle in the day view');
  assert.match(soryDay.text, /OUT NOW/, 'SORY is live at the test clock');
  assert.match(soryDay.text, /OPEN RECORD/, 'the slot carries the OPEN RECORD action');
  assert.match(soryDay.img, /cochise-type-beat\.webp/, 'SORY keeps its cover art');

  // The dedicated subscribe button opens the subscription modal with the setup guide.
  await page.locator('#yx-calendar [data-calendar-open]').click();
  await page.waitForSelector('.app-gate__sheet.calendar-gate');
  const modal = await page.evaluate(() => {
    const sync = document.querySelector('.app-gate__sheet .yx-calendar-sync');
    const steps = [...document.querySelectorAll('.app-gate__sheet .yx-calendar-sync__step')];
    return {
      title: document.querySelector('#calendar-gate-title')?.textContent,
      expanded: document.querySelector('#yx-calendar [data-calendar-open]')?.getAttribute('aria-expanded'),
      links: [...document.querySelectorAll('.app-gate__sheet [data-calendar-link]')].map((el) => ({
        kind: el.getAttribute('data-calendar-link'),
        label: el.textContent.trim(),
        href: el.getAttribute('href'),
        target: el.getAttribute('target'),
      })),
      copy: document.querySelector('.app-gate__sheet [data-calendar-copy]')?.textContent.trim(),
      copyValue: document.querySelector('.app-gate__sheet [data-calendar-copy]')?.getAttribute('data-calendar-copy'),
      steps: steps.length,
      stepTexts: steps.map((node) => node.innerText.replace(/\s+/g, ' ').trim()),
      syncText: sync?.innerText.replace(/\s+/g, ' ').trim() || '',
      syncLabel: sync?.getAttribute('aria-label') || '',
      note: document.querySelector('.app-gate__sheet .notify-gate__calendar-note')?.textContent.trim(),
      noteCount: document.querySelectorAll('.app-gate__sheet .notify-gate__calendar-note').length,
      tip: Boolean(document.querySelector('.app-gate__sheet .notify-gate__calendar-tip')),
      badge: Boolean(document.querySelector('.app-gate__sheet [data-calendar-badge]')),
      copyBlock: Boolean(document.querySelector('.app-gate__sheet .gate-panel__copy')),
      form: Boolean(document.querySelector('.app-gate__sheet input, .app-gate__sheet textarea')),
      anim: (() => {
        const step = document.querySelector('.app-gate__sheet .yx-calendar-sync__step');
        const pulse = document.querySelector('.app-gate__sheet .yx-calendar-sync__pulse');
        const drop = document.querySelector('.app-gate__sheet .yx-calendar-sync__drop');
        const feed = document.querySelector('.app-gate__sheet .yx-calendar-sync__feed-dot');
        return {
          step: step && getComputedStyle(step).animationName,
          stepDelay: step && getComputedStyle(step).animationDelay,
          pulse: pulse && getComputedStyle(pulse).animationName,
          drop: drop && getComputedStyle(drop).animationName,
          feed: feed && getComputedStyle(feed).animationName,
        };
      })(),
    };
  });
  assert.equal(modal.title, 'CALENDAR SUBSCRIPTION', 'the subscribe button opens the calendar subscription modal');
  assert.equal(modal.expanded, 'true', 'the subscribe trigger reports the open state');
  assert.equal(modal.form, false, 'the calendar modal asks for no email');
  assert.equal(modal.links.length, 2, 'Apple and Google subscription controls are present');
  const apple = modal.links.find((link) => link.kind === 'apple');
  const google = modal.links.find((link) => link.kind === 'google');
  assert.match(apple.label, /APPLE \/ IOS \/ MACOS/i);
  assert.equal(apple.href, 'webcal://cal.kyrolll.store/calendar.ics?channel=all');
  assert.match(google.label, /GOOGLE CALENDAR/i);
  assert.match(google.href, /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=/);
  assert.equal(decodeURIComponent(google.href.split('cid=')[1]), apple.href, 'Google subscribes to the same feed');
  assert.equal(google.target, '_blank');
  assert.equal(modal.copy, 'COPY URL', 'the modal offers a one-tap copy control');
  assert.equal(modal.copyValue, 'https://cal.kyrolll.store/calendar.ics?channel=all');
  assert.equal(modal.steps, 4, 'the modal carries the four-step animated setup guide');
  assert.match(modal.stepTexts[0], /ADD FEED/i);
  assert.match(modal.stepTexts[1], /OPEN INFO/i);
  assert.match(modal.stepTexts[2], /SET AUTO-REFRESH/i);
  assert.match(modal.stepTexts[2], /EVERY WEEK/i);
  assert.match(modal.stepTexts[2], /EVERY 5 MINUTES/i);
  assert.match(modal.stepTexts[2], /EVERY HOUR/i);
  assert.match(modal.stepTexts[3], /LIVE SYNC/i);
  assert.equal(modal.tip, false, 'the extra tutorial tip is gone');
  assert.equal(modal.badge, false, 'the modal has no extra badge copy');
  assert.equal(modal.copyBlock, false, 'the modal has no long descriptive paragraph');
  assert.equal(modal.noteCount, 1, 'the modal carries one note');
  assert.equal(modal.note, 'EXTERNAL CALENDARS REFRESH PERIODICALLY — SET AUTO-REFRESH TO EVERY 5 MINUTES (OR EVERY HOUR).',
    'the auto-refresh note is one concise line');
  assert.match(modal.syncText, /LIVE SYNC/);
  assert.match(modal.syncText, /SORY/);
  assert.match(modal.syncText, /MASK/);
  assert.match(modal.syncText, /NOT A FOLLOWER\./);
  assert.match(modal.syncText, /MELTDOWN/);
  assert.match(modal.syncLabel, /SETUP GUIDE.*ADD FEED.*OPEN INFO.*EVERY 5 MINUTES.*EVERY HOUR.*LIVE SYNC.*SORY.*MASK.*NOT A FOLLOWER.*MELTDOWN/i);
  assert.equal(modal.anim.step, 'yxCalendarStep', 'the four setup steps animate on the shared clock');
  assert.equal(modal.anim.stepDelay, '0s');
  assert.equal(modal.anim.pulse, 'yxCalendarSyncPulse');
  assert.equal(modal.anim.drop, 'yxCalendarSyncDrop');
  assert.equal(modal.anim.feed, 'yxCalendarSyncPulse');

  // Hover, focus and press inside the modal flip controls to crisp white with dark ink.
  const appleControl = page.locator('.app-gate__sheet [data-calendar-link="apple"]');
  await appleControl.hover();
  await page.waitForTimeout(450);
  const appleHover = await appleControl.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, color: style.color, border: style.borderTopColor };
  });
  assert.deepEqual(appleHover, {
    background: 'rgba(255, 255, 255, 0.12)', color: 'rgb(255, 255, 255)', border: 'rgb(255, 255, 255)',
  }, 'APPLE / iOS / macOS lifts with a restrained white tint on hover, never a solid white plate');

  const copyControl = page.locator('.app-gate__sheet [data-calendar-copy]');
  const copyBox = await copyControl.boundingBox();
  await page.mouse.move(copyBox.x + copyBox.width / 2, copyBox.y + copyBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  const copyPressed = await copyControl.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, color: style.color };
  });
  await page.mouse.move(4, 4);
  await page.mouse.up();
  assert.deepEqual(copyPressed, { background: 'rgba(255, 255, 255, 0.18)', color: 'rgb(255, 255, 255)' },
    'COPY URL deepens its restrained white tint while pressed');

  const step = page.locator('.app-gate__sheet .yx-calendar-sync__step').first();
  await step.hover();
  await page.waitForTimeout(450);
  const stepHover = await step.evaluate((node) => {
    const style = getComputedStyle(node);
    const title = node.querySelector('.yx-calendar-sync__step-title');
    const copy = node.querySelector('.yx-calendar-sync__step-copy');
    return {
      background: style.backgroundColor,
      border: style.borderTopColor,
      transitionProperty: style.transitionProperty,
      transitionDuration: style.transitionDuration,
      animation: style.animationName,
      opacity: style.opacity,
      title: getComputedStyle(title).color,
      copy: getComputedStyle(copy).color,
    };
  });
  assert.equal(stepHover.background, 'rgba(255, 255, 255, 0.08)', 'a setup step lifts with a restrained white tint on hover');
  assert.equal(stepHover.border, 'rgba(255, 255, 255, 0.4)', 'the hover border is a soft white tint, not a harsh plate');
  assert.match(stepHover.transitionProperty, /background-color/, 'the step highlight fades its background smoothly');
  assert.match(stepHover.transitionProperty, /border-color/, 'the step highlight fades its border smoothly');
  assert.match(stepHover.transitionProperty, /opacity/, 'the step highlight fades its opacity smoothly');
  assert.notEqual(stepHover.transitionDuration, '0s', 'the setup-step hover transition is animated');
  assert.equal(stepHover.animation, 'none', 'a hovered step drops the dimmed walkthrough animation');
  assert.equal(stepHover.opacity, '1', 'a hovered step stays fully visible');
  assert.equal(stepHover.title, 'rgb(255, 255, 255)', 'a hovered step title stays white');
  assert.equal(stepHover.copy, 'rgb(214, 214, 214)', 'a hovered step copy brightens without inverting to dark ink');

  await page.locator('[data-calendar-cancel]').focus();
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(450);
  const copyFocus = await page.evaluate(() => {
    const node = document.activeElement;
    const style = getComputedStyle(node);
    return {
      copy: node?.hasAttribute('data-calendar-copy') === true,
      focusVisible: node?.matches(':focus-visible') === true,
      background: style.backgroundColor,
      color: style.color,
    };
  });
  assert.equal(copyFocus.copy, true, 'Shift+Tab focuses COPY URL');
  assert.equal(copyFocus.focusVisible, true, 'keyboard focus matches :focus-visible on COPY URL');
  assert.equal(copyFocus.background, 'rgba(255, 255, 255, 0.12)', 'focused COPY URL uses the restrained white tint');
  assert.equal(copyFocus.color, 'rgb(255, 255, 255)', 'focused COPY URL stays crisp white text');

  await page.locator('.app-gate__sheet [data-calendar-copy]').click();
  await page.waitForFunction(() => document.querySelector('.app-gate__sheet [data-calendar-copy]')?.dataset.calendarState === 'copied');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), modal.copyValue,
    'COPY URL writes the exact feed address');
  assert.equal(await page.locator('.app-gate__sheet [data-calendar-copy]').textContent(), 'URL COPIED');
  await page.locator('[data-calendar-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.app-gate'));
  assert.equal(await page.locator('#yx-calendar [data-calendar-open]').getAttribute('aria-expanded'), 'false');

  // A beat drop opens the real focused record (and its player) in place.
  await page.locator('#yx-calendar-list [data-yx-calendar-beat="cochise-type-beat"]').click();
  await page.waitForSelector('#yx-focus:not([hidden])');
  const focused = await page.evaluate(() => ({
    url: location.pathname + location.search,
    title: document.querySelector('[data-yx-focus-title]')?.textContent,
    back: document.querySelector('[data-yx-focus-back]')?.textContent.trim(),
    calendarBehind: document.querySelector('#yx-calendar')?.classList.contains('is-behind'),
    focusVisible: !document.querySelector('#yx-focus').hidden,
    playerHidden: document.querySelector('#yx-focus [data-yx-player]')?.hidden,
    playDisabled: document.querySelector('#yx-focus [data-yx-play]')?.disabled,
    audioSrc: document.querySelector('#yx-focus [data-yx-audio]')?.getAttribute('src') || '',
    cover: document.querySelector('#yx-focus [data-yx-focus-art]')?.getAttribute('src') || '',
  }));
  assert.match(focused.url, /view=calendar/, 'opening a record from the calendar keeps the calendar view in the URL');
  assert.match(focused.url, /focus=cochise-type-beat/, 'the focused record is addressable');
  assert.match(focused.title, /SORY/, 'the SORY card opens the SORY record');
  assert.equal(focused.back, 'BACK TO CALENDAR', 'the return control names the calendar view');
  assert.equal(focused.calendarBehind, true, 'the calendar stays laid out behind the focus sheet');
  assert.equal(focused.focusVisible, true);
  assert.equal(focused.playerHidden || false, false, 'the closed-record player is available for a released beat');
  assert.equal(focused.playDisabled || false, false, 'the player starts enabled for a released beat');
  assert.match(focused.audioSrc, /cochise-type-beat\.mp3/, 'the preview player points at the SORY audio');
  assert.match(focused.cover, /cochise-type-beat\.webp/, 'the focus sheet carries the cover art');
  await page.locator('#yx-focus [data-yx-close]').click();
  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden);
  assert.equal(await page.locator('#yx-calendar').isVisible(), true, 'closing the record returns to the calendar view');
  assert.doesNotMatch(page.url(), /focus=/, 'closing removes the focus parameter');

  // The first plug-in drop, SOUL, opens its TOOLS card with MANAGER closed.
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);
  await page.locator('[data-yx-calendar-filter="plugins"]').click();
  await page.locator('[data-yx-calendar-day="2026-12-12"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForSelector('#yx-calendar-list [data-yx-calendar-plugin="soul"]');
  const soulDay = await page.evaluate(() => {
    const card = document.querySelector('#yx-calendar-list [data-yx-calendar-plugin="soul"]');
    return {
      text: card?.innerText.replace(/\s+/g, ' ').trim(),
      img: card?.querySelector('img')?.getAttribute('src'),
    };
  });
  assert.match(soulDay.text, /PLUG-IN DROP/, 'SOUL is listed as a plug-in drop');
  assert.match(soulDay.text, /SOUL/, 'the day slot names SOUL');
  assert.match(soulDay.text, /OUT NOW/, 'the released plug-in reads live at the test clock');
  assert.match(soulDay.text, /OPEN IN STUDIO TOOLS/, 'the SOUL slot carries its TOOLS action');
  assert.match(soulDay.img, /kyrolll-soul-plugin\.webp/, 'the slot shows the SOUL faceplate');
  await page.locator('#yx-calendar-list [data-yx-calendar-plugin="soul"]').click();
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForTimeout(120);
  const soulRouted = await page.evaluate(() => ({
    url: location.pathname + location.search,
    active: document.querySelector('.site-nav__link.is-active')?.textContent.trim(),
    calendarHidden: document.querySelector('#yx-calendar').hidden,
    soulVisible: Boolean(document.querySelector('[data-studio-card="soul"]')?.getClientRects().length),
    buildsHidden: document.querySelector('#studio-builds')?.hidden,
    modal: Boolean(document.querySelector('.app-gate')),
  }));
  assert.match(soulRouted.url, /view=tools/, 'the SOUL card routes to the TOOLS view');
  assert.doesNotMatch(soulRouted.url, /focus=/, 'the calendar focus parameter is cleared');
  assert.equal(soulRouted.active, 'TOOLS', 'TOOLS becomes the active category');
  assert.equal(soulRouted.calendarHidden, true);
  assert.equal(soulRouted.soulVisible, true, 'the SOUL card is on screen');
  assert.equal(soulRouted.buildsHidden, true, 'the shared MANAGER plaque stays closed on entry');
  assert.equal(soulRouted.modal, false, 'routing to TOOLS never auto-opens the calendar modal');

  // Back to CALENDAR, then MELTDOWN routes to TOOLS the same way.
  await page.locator('.site-nav__calendar').click();
  await page.waitForSelector('#yx-calendar:not([hidden])');
  await page.locator('[data-yx-calendar-back]').click();
  await page.waitForFunction(() => !document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.waitForFunction(() => document.querySelector('#yx-calendar-day').hidden);
  await page.locator('[data-yx-calendar-filter="plugins"]').click();
  await page.locator('[data-yx-calendar-day="2026-12-25"]').click();
  await page.waitForFunction(() => document.querySelector('[data-yx-calendar-stage]')?.classList.contains('is-day'));
  await page.locator('#yx-calendar-list [data-yx-calendar-plugin="meltdown"]').click();
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForTimeout(120);
  const routed = await page.evaluate(() => ({
    url: location.pathname + location.search,
    active: document.querySelector('.site-nav__link.is-active')?.textContent.trim(),
    calendarHidden: document.querySelector('#yx-calendar').hidden,
    meltdownVisible: Boolean(document.querySelector('[data-meltdown-card]')?.getClientRects().length),
    buildsHidden: document.querySelector('#studio-builds')?.hidden,
    modal: Boolean(document.querySelector('.app-gate')),
  }));
  assert.match(routed.url, /view=tools/, 'the plug-in card routes to the TOOLS view');
  assert.doesNotMatch(routed.url, /focus=/, 'the calendar focus parameter is cleared');
  assert.equal(routed.active, 'TOOLS', 'TOOLS becomes the active category');
  assert.equal(routed.calendarHidden, true);
  assert.equal(routed.meltdownVisible, true, 'the MELTDOWN card is on screen');
  assert.equal(routed.buildsHidden, true, 'the shared MANAGER plaque stays closed on entry');
  assert.equal(routed.modal, false, 'routing to TOOLS never auto-opens the calendar modal');

  // Deep links start in the calendar view and match its own head copy.
  const deep = await context.newPage();
  await stubStudioNetwork(deep);
  await deep.goto(`${base}/?view=calendar&now=${encodeURIComponent('2026-12-25T12:00:00Z')}`, { waitUntil: 'domcontentloaded' });
  await deep.waitForSelector('#yx-calendar:not([hidden])');
  const deepState = await deep.evaluate(() => ({
    title: document.title,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    active: document.querySelector('.site-nav__link.is-active')?.textContent.trim(),
  }));
  assert.match(deepState.title, /CALENDAR/, 'a calendar deep link carries calendar head copy');
  assert.match(deepState.canonical, /view=calendar/, 'the calendar canonical points at its view URL');
  assert.equal(deepState.active, 'CALENDAR');
  await deep.close();

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();

  // Reduced motion holds the setup guide and sync pulse still with every step visible.
  const reduced = await openHome({ viewport: { width: 900, height: 800 }, reducedMotion: 'reduce' });
  await reduced.page.locator('.site-nav__calendar').click();
  await reduced.page.waitForSelector('#yx-calendar:not([hidden])');
  await reduced.page.locator('#yx-calendar [data-calendar-open]').click();
  await reduced.page.waitForSelector('.app-gate__sheet.calendar-gate');
  const still = await reduced.page.evaluate(() => {
    const step = document.querySelector('.yx-calendar-sync__step');
    const drop = document.querySelector('.yx-calendar-sync__drop');
    const pulse = document.querySelector('.yx-calendar-sync__pulse');
    const feed = document.querySelector('.yx-calendar-sync__feed-dot');
    const rail = document.querySelector('.yx-calendar-sync__rail-dot');
    const steps = [...document.querySelectorAll('.yx-calendar-sync__step')];
    const markFlower = document.querySelector('.yx-cal__mark-flower');
    return {
      stepAnimation: getComputedStyle(step).animationName,
      stepOpacities: steps.map((node) => getComputedStyle(node).opacity),
      dropAnimation: getComputedStyle(drop).animationName,
      dropOpacity: getComputedStyle(drop).opacity,
      pulseAnimation: getComputedStyle(pulse).animationName,
      pulseOpacity: getComputedStyle(pulse).opacity,
      feedAnimation: getComputedStyle(feed).animationName,
      railDisplay: getComputedStyle(rail).display,
      markFlowerPresent: !!markFlower,
      markFlowerAnimation: markFlower && getComputedStyle(markFlower).animationName,
    };
  });
  assert.equal(still.stepAnimation, 'none', 'reduced motion stops the setup-step walkthrough');
  assert.deepEqual(still.stepOpacities, ['1', '1', '1', '1'], 'reduced motion leaves every setup step visible');
  assert.equal(still.dropAnimation, 'none', 'reduced motion stops the drop animation');
  assert.equal(still.dropOpacity, '1', 'reduced motion leaves the new drops visible');
  assert.equal(still.pulseAnimation, 'none', 'reduced motion stops the live pulse');
  assert.equal(still.pulseOpacity, '1', 'reduced motion leaves the pulse dot visible');
  assert.equal(still.feedAnimation, 'none', 'reduced motion stops the feed dot pulse');
  assert.equal(still.railDisplay, 'none', 'reduced motion removes the travelling rail');
  assert.equal(still.markFlowerPresent, true, 'the month grid carries a marker flower');
  assert.equal(still.markFlowerAnimation, 'none', 'reduced motion holds the calendar marker flower still');
  for (const failure of reduced.errors) assert.fail(`reduced page error: ${failure}`);
  await reduced.context.close();

  // The utility pages link CALENDAR into the calendar view as well.
  const download = await fs.readFile(new URL('./download.html', import.meta.url), 'utf8');
  const support = await fs.readFile(new URL('./support.html', import.meta.url), 'utf8');
  for (const html of [download, support]) {
    assert.match(html, /class="site-nav__link site-nav__calendar" href="index\.html\?view=calendar"/,
      'the calendar nav item reaches the calendar view on every page');
    assert.match(html, /calendar-modal\.js\?v=\d+/, 'every page loads the calendar modal script');
  }
});

test('the January 2027 month grid stays pure and contained on desktop and phone', async () => {
  assert.equal(new Date(Date.UTC(2027, 0, 1)).getUTCDay(), 5,
    'Jan 1 2027 is Friday (Sunday=0), so a Sunday-first grid leaves Sun–Thu blank');
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 844 }]) {
    const { context, page, errors } = await openHome({ viewport, now: '2026-12-25T12:00:00Z' });
    await page.locator('.site-nav__calendar').click();
    await page.waitForSelector('#yx-calendar:not([hidden])');
    await page.locator('[data-yx-calendar-next]').click();
    const grid = await page.evaluate(() => {
      const rect = (node) => {
        const box = node.getBoundingClientRect();
        return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
      };
      const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      const gridNode = document.querySelector('.yx-cal__grid');
      const cells = [...gridNode.children];
      const inside = cells.filter((cell) => !cell.classList.contains('is-outside'));
      const firstInsideIndex = cells.findIndex((cell) => !cell.classList.contains('is-outside'));
      const firstDay = document.querySelector('[data-yx-calendar-day="2027-01-01"]');
      const secondDay = cells[firstInsideIndex + 1];
      const mark = firstDay?.querySelector('.yx-cal__mark');
      const markStyle = mark && getComputedStyle(mark);
      const flower = mark?.querySelector('.yx-cal__mark-flower');
      const label = mark?.querySelector('.yx-cal__mark-label');
      const labelLines = (() => {
        if (!label || !label.firstChild) return [];
        const range = document.createRange();
        const lines = [];
        let top = null;
        let text = '';
        for (let i = 0; i < label.firstChild.length; i += 1) {
          range.setStart(label.firstChild, i);
          range.setEnd(label.firstChild, i + 1);
          const box = range.getBoundingClientRect();
          if (top !== null && Math.abs(box.top - top) > 1) {
            lines.push(text);
            text = '';
          }
          text += label.firstChild.data[i];
          top = box.top;
        }
        lines.push(text);
        return lines;
      })();
      const dayOneRect = rect(firstDay);
      const dayTwoRect = secondDay ? rect(secondDay) : null;
      const num1 = firstDay?.querySelector('.yx-cal__num');
      const num2 = secondDay?.querySelector('.yx-cal__num');
      const markRect = mark ? rect(mark) : null;
      const num1Rect = num1 ? rect(num1) : null;
      const num2Rect = num2 ? rect(num2) : null;
      const gridRect = rect(gridNode);
      const insideRects = inside.map(rect);
      const numRects = inside.map((cell) => cell.querySelector('.yx-cal__num')).filter(Boolean).map(rect);
      const lastRowStart = cells.length - 7;
      const lastRow = cells.slice(lastRowStart);
      const day31 = inside[inside.length - 1];
      const day31Num = day31?.querySelector('.yx-cal__num');
      const day31Rect = day31 ? rect(day31) : null;
      const day31NumRect = day31Num ? rect(day31Num) : null;
      let cellOverlaps = 0;
      let numOverlaps = 0;
      for (let i = 0; i < insideRects.length; i += 1) {
        for (let j = i + 1; j < insideRects.length; j += 1) {
          if (overlaps(insideRects[i], insideRects[j])) cellOverlaps += 1;
        }
      }
      for (let i = 0; i < numRects.length; i += 1) {
        for (let j = i + 1; j < numRects.length; j += 1) {
          if (overlaps(numRects[i], numRects[j])) numOverlaps += 1;
        }
      }
      return {
        weekdays: [...document.querySelectorAll('.yx-cal__weekdays span')].map((node) => node.textContent.trim()),
        cellCount: cells.length,
        outsideCount: cells.length - inside.length,
        leading: cells.slice(0, firstInsideIndex).map((cell) => ({
          text: cell.textContent.trim(),
          hidden: cell.getAttribute('aria-hidden'),
          nums: cell.querySelectorAll('.yx-cal__num').length,
          marks: cell.querySelectorAll('.yx-cal__mark').length,
        })),
        trailingCount: cells.length - 1 - cells.indexOf(inside[inside.length - 1]),
        outsideTreatment: cells.filter((cell) => cell.classList.contains('is-outside')).map((cell) => {
          const style = getComputedStyle(cell);
          const box = rect(cell);
          return {
            text: cell.textContent.trim(),
            nums: cell.querySelectorAll('.yx-cal__num').length,
            marks: cell.querySelectorAll('.yx-cal__mark').length,
            background: style.backgroundColor,
            pattern: style.backgroundImage,
            borderRight: style.borderRightColor,
            borderBottom: style.borderBottomColor,
            pointerEvents: style.pointerEvents,
            width: box.width,
            height: box.height,
            clipped: cell.scrollHeight > cell.clientHeight + 1 || cell.scrollWidth > cell.clientWidth + 1,
          };
        }),
        insideTreatment: inside.map((cell) => {
          const style = getComputedStyle(cell);
          return { background: style.backgroundColor, pattern: style.backgroundImage };
        }),
        numbers: inside.map((cell) => cell.querySelector('.yx-cal__num')?.textContent),
        firstDayKey: firstDay?.getAttribute('data-yx-calendar-day'),
        secondDayNumber: secondDay?.querySelector('.yx-cal__num')?.textContent,
        firstDayIndex: cells.indexOf(firstDay),
        secondDayIndex: cells.indexOf(secondDay),
        day31: day31 && {
          text: day31Num?.textContent,
          visible: day31Rect.width > 0 && day31Rect.height > 0,
          clipped: day31.scrollHeight > day31.clientHeight + 1 || day31.scrollWidth > day31.clientWidth + 1,
          inGrid: day31Rect.left >= gridRect.left - 0.5 && day31Rect.right <= gridRect.right + 0.5 &&
            day31Rect.top >= gridRect.top - 0.5 && day31Rect.bottom <= gridRect.bottom + 0.5,
          rowStartIndex: lastRow.findIndex((cell) => !cell.classList.contains('is-outside')),
          rowInsideNumbers: lastRow.filter((cell) => !cell.classList.contains('is-outside'))
            .map((cell) => cell.querySelector('.yx-cal__num')?.textContent),
          sameHeight: Math.abs(day31Rect.height - insideRects[0].height) <= 0.5,
          sameWidth: Math.abs(day31Rect.width - insideRects[0].width) <= 0.5,
          numInsideCell: day31NumRect.left >= day31Rect.left - 0.5 && day31NumRect.right <= day31Rect.right + 0.5 &&
            day31NumRect.top >= day31Rect.top - 0.5 && day31NumRect.bottom <= day31Rect.bottom + 0.5,
        },
        cellOverlaps,
        numOverlaps,
        numOverlap12: num1Rect && num2Rect ? overlaps(num1Rect, num2Rect) : null,
        dayOverlap12: overlaps(dayOneRect, dayTwoRect),
        markBelowDayOne: markRect && num1Rect ? markRect.top >= num1Rect.bottom : null,
        markInsideCell: markRect ? markRect.left >= dayOneRect.left - 0.5 && markRect.right <= dayOneRect.right + 0.5 &&
          markRect.top >= dayOneRect.top - 0.5 && markRect.bottom <= dayOneRect.bottom + 0.5 : null,
        markFrame: markStyle && {
          background: markStyle.backgroundColor,
          borderWidth: markStyle.borderTopWidth,
          borderStyle: markStyle.borderTopStyle,
          boxShadow: markStyle.boxShadow,
          padding: markStyle.padding,
        },
        markText: mark?.textContent.trim(),
        flower: flower && {
          src: flower.getAttribute('src'),
          animation: getComputedStyle(flower).animationName,
          width: Math.round(rect(flower).width),
          height: Math.round(rect(flower).height),
        },
        labelLines,
        cellsContained: inside.every((cell) => {
          const box = rect(cell);
          return box.left >= gridRect.left - 0.5 && box.right <= gridRect.right + 0.5 &&
            cell.scrollHeight <= cell.clientHeight + 1 && cell.scrollWidth <= cell.clientWidth + 1;
        }),
        gridOverflow: gridNode.scrollWidth - gridNode.clientWidth,
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    const tag = `${viewport.width}px`;
    assert.deepEqual(grid.weekdays, ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      `${tag}: the grid columns run Sunday through Saturday`);
    assert.equal(grid.cellCount, 42, `${tag}: January 2027 spans six full weeks`);
    assert.equal(grid.outsideCount, 11, `${tag}: January keeps five leading and six trailing blank slots`);
    assert.equal(grid.leading.length, 5, `${tag}: Jan 1 is Friday, leaving Sun–Thu blank`);
    assert.ok(grid.leading.every((item) => item.text === '' && item.hidden === 'true' &&
      item.nums === 0 && item.marks === 0),
    `${tag}: leading blanks carry no adjacent-month numbers or marks`);
    assert.equal(grid.trailingCount, 6, `${tag}: trailing blanks complete the last week`);
    assert.equal(grid.outsideTreatment.length, 11, `${tag}: every out-of-month cell is covered by the hatch audit`);
    assert.ok(grid.outsideTreatment.every((item) => item.text === '' && item.nums === 0 && item.marks === 0 &&
      item.background === 'rgb(3, 3, 3)' && /^repeating-linear-gradient\(/.test(item.pattern) &&
      item.pattern.includes('rgba(255, 255, 255, 0.035)') && item.pattern.includes('7px') &&
      item.borderRight === 'rgb(18, 18, 18)' && item.borderBottom === 'rgb(18, 18, 18)' &&
      item.pointerEvents === 'none' && item.width > 0 && item.height > 0 && !item.clipped),
    `${tag}: all out-of-month cells wear the same subtle diagonal hatch and muted hairline frame, with no numbers or labels`);
    assert.ok(grid.insideTreatment.every((item) => item.background === 'rgb(6, 6, 6)' && item.pattern === 'none'),
      `${tag}: in-month cells stay solid without the out-of-month hatch`);
    assert.deepEqual(grid.numbers, [...Array(31)].map((_, index) => String(index + 1).padStart(2, '0')),
      `${tag}: every January day 01–31 renders exactly once`);
    assert.equal(grid.firstDayKey, '2027-01-01');
    assert.equal(grid.secondDayNumber, '02');
    assert.equal(grid.firstDayIndex, 5, `${tag}: Jan 1 sits in the Friday column after five leading blanks`);
    assert.equal(grid.secondDayIndex, 6, `${tag}: Jan 2 sits in the Saturday column`);
    assert.deepEqual(grid.day31, {
      text: '31',
      visible: true,
      clipped: false,
      inGrid: true,
      rowStartIndex: 0,
      rowInsideNumbers: ['31'],
      sameHeight: true,
      sameWidth: true,
      numInsideCell: true,
    }, `${tag}: the sixth-row 31 stays whole in the Sunday column with six blank trailing slots`);
    assert.equal(grid.cellOverlaps, 0, `${tag}: no day cell overlaps another`);
    assert.equal(grid.numOverlaps, 0, `${tag}: no day number overlaps another`);
    assert.equal(grid.numOverlap12, false, `${tag}: the 01 and 02 numbers never overlap`);
    assert.equal(grid.dayOverlap12, false, `${tag}: the 01 and 02 cells never overlap`);
    assert.equal(grid.markBelowDayOne, true, `${tag}: the marker sits below the 01 number`);
    assert.equal(grid.markInsideCell, true, `${tag}: NOT A FOLLOWER. fits inside its day cell without clipping`);
    assert.deepEqual(grid.markFrame, {
      background: 'rgba(0, 0, 0, 0)',
      borderWidth: '0px',
      borderStyle: 'none',
      boxShadow: 'none',
      padding: '0px',
    }, `${tag}: the Jan 1 marker is frameless`);
    assert.equal(grid.markText, 'NOT A FOLLOWER.');
    assert.equal(grid.flower?.src, 'assets/kyrolll-logo.png?v=2', `${tag}: the Jan 1 marker carries the flower logo`);
    assert.equal(grid.flower?.animation, 'yxFlowerSpin', `${tag}: the Jan 1 marker flower turns`);
    assert.ok(grid.flower.width >= 7 && grid.flower.height >= 7, `${tag}: the marker flower stays visible`);
    assert.equal(grid.labelLines.join(''), 'NOT A FOLLOWER.', `${tag}: the Jan 1 label stays whole`);
    assert.ok(grid.labelLines.length <= 2 && grid.labelLines.at(-1).trim().length > 1,
      `${tag}: NOT A FOLLOWER. wraps cleanly without orphaning its period`);
    assert.equal(grid.cellsContained, true, `${tag}: every January cell contains its contents`);
    assert.equal(grid.gridOverflow, 0, `${tag}: the month grid never scrolls sideways`);
    assert.equal(grid.docOverflow, 0, `${tag}: the page never scrolls sideways`);
    for (const failure of errors) assert.fail(`${tag} page error: ${failure}`);
    await context.close();
  }
});

test('the TOOLS category shows the plug-in and MANAGER with live downloads and the unblock command', async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubStudioNetwork(page);
  await page.goto(`${base}/?view=tools&now=1796418060000`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#yx-tools').hidden);
  await page.waitForTimeout(260);

  const tools = await page.evaluate(() => ({
    url: location.search,
    active: document.querySelector('.site-nav__link.is-active').textContent.trim(),
    title: document.querySelector('#yx-tools-title').textContent,
    homeDisplay: getComputedStyle(document.querySelector('#catalog')).display,
    toolsDisplay: getComputedStyle(document.querySelector('#yx-tools')).display,
    cards: document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card').length,
    plugin: Boolean(document.querySelector('#yx-tools .studio-card--plugin:not(.studio-card--meltdown)')),
    meltdownCard: Boolean(document.querySelector('#yx-tools .studio-card--meltdown')),
    strip: document.querySelectorAll('.studio-plugin-strip').length,
    retiredReleases: Boolean(document.getElementById('yx-releases')),
    managerCard: Boolean(document.querySelector('#yx-tools .studio-card--manager')),
    room: Boolean(document.querySelector('.studio-room')),
    roomDownloads: document.querySelectorAll('[data-studio-download]').length,
    hub: Boolean(document.querySelector('.studio-hub')),
    hubCount: document.querySelector('[data-studio-count]')?.textContent,
    hubVersion: document.querySelector('.studio-hub [data-studio-version]')?.textContent,
    buildsInGrid: Boolean(document.querySelector('.yx-tools__grid #studio-builds')),
    buildsPosition: getComputedStyle(document.querySelector('#studio-builds')).position,
    buildsCord: Boolean(document.querySelector('#studio-builds .studio-builds__cord')),
    buildsHang: Boolean(document.querySelector('#studio-builds .studio-builds__hang')),
    pluginWidth: document.querySelector('#yx-tools .studio-card--plugin').getBoundingClientRect().width,
    buildsTitle: document.querySelector('#studio-builds-title')?.textContent.trim(),
    buildsBrand: document.querySelector('#studio-builds-title .brand-logo')?.getAttribute('aria-label'),
    pluginArt: document.querySelector('#yx-tools .studio-card--plugin .studio-card__plugin-img')?.getAttribute('src'),
    mediaMark: document.querySelector('#yx-tools .studio-card--plugin .studio-media-load img')?.getAttribute('src'),
    buildsHidden: document.querySelector('#studio-builds')?.hidden,
    buildsToggle: document.querySelector('[data-studio-builds-toggle]')?.getAttribute('aria-expanded'),
    versions: [...document.querySelectorAll('[data-studio-version]')].map((node) => node.textContent),
    pluginVersion: document.querySelector('[data-studio-plugin-version]')?.textContent,
    notifyButtons: document.querySelectorAll('#yx-tools [data-meltdown-notify]').length,
    soulNotify: document.querySelectorAll('#yx-tools [data-studio-notify]').length,
    notifyCopy: /NOTIFY ME ON UPDATES/i.test(document.querySelector('#yx-tools').innerText),
    downloads: [...document.querySelectorAll('[data-studio-build]')].map((row) => ({
      key: row.getAttribute('data-studio-build'),
      tag: row.tagName,
      file: row.getAttribute('data-studio-file'),
    })),
    githubLinks: document.querySelectorAll('a[href*="github" i]').length,
    githubText: /GITHUB/i.test(document.querySelector('#yx-tools').innerText),
    releaseNotes: /RELEASE NOTES/i.test(document.querySelector('#yx-tools').innerText),
    brand: document.querySelector('.site-brand img')?.getAttribute('src'),
    brandAlt: document.querySelector('.site-brand img')?.getAttribute('alt'),
    brandLabel: document.querySelector('.site-brand')?.getAttribute('aria-label'),
    brandText: document.querySelector('.site-brand').textContent.trim(),
    brandNoteTransform: getComputedStyle(document.querySelector('.brand-logo')).textTransform,
    brandNoteFlower: document.querySelector('.studio-card__title .brand-logo .brand-logo__flower')?.getAttribute('src'),
    brandNoteWordmark: document.querySelector('.studio-card__title .brand-logo .brand-logo__wordmark')?.getAttribute('src'),
    brandNote: document.querySelector('.studio-card__title').textContent.trim(),
    pluginAlt: document.querySelector('#yx-tools .studio-card--plugin .studio-card__plugin-img').getAttribute('alt'),
    command: document.querySelector('[data-studio-command]').textContent,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    perspective: getComputedStyle(document.querySelector('.studio-card')).perspective,
    entrance: getComputedStyle(document.querySelector('.studio-card')).animationName,
    unblockBelowCards: (() => {
      const unblock = document.querySelector('#yx-tools .studio-unblock').getBoundingClientRect();
      const cards = [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card')]
        .map((node) => node.getBoundingClientRect().bottom);
      return cards.every((bottom) => bottom <= unblock.top + 1);
    })(),
    cardTitles: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card__title')].map((node) => node.textContent.trim()),
    cardHeights: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card')].map((node) => Math.round(node.getBoundingClientRect().height)),
    ctaTops: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card .studio-cta')].map((node) => node.getBoundingClientRect().top),
    ctaBottoms: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card .studio-cta')].map((node) => node.getBoundingClientRect().bottom),
    titleDisplays: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card__title')].map((node) => getComputedStyle(node).display),
    titleLogoAligns: [...document.querySelectorAll('#yx-tools .yx-tools__grid .studio-card__title .brand-logo')].map((node) => getComputedStyle(node).verticalAlign),
    ctaLogoFilter: getComputedStyle(document.querySelector('[data-studio-builds-toggle] .brand-logo__wordmark')).filter,
  }));

  assert.match(tools.url, /view=tools/, 'the studio tools view is addressable');
  assert.equal(tools.active, 'TOOLS', 'TOOLS is the active category');
  assert.equal(tools.title, 'STUDIO TOOLS');
  assert.equal(tools.homeDisplay, 'none', 'the beats archive yields to the tools view');
  assert.equal(tools.toolsDisplay, 'block', 'the tools view is the page, not a new route');
  assert.equal(tools.cards, 2, 'the catalog shows SOUL and MELTDOWN on one TOOLS page');
  assert.equal(tools.plugin, true);
  assert.equal(tools.meltdownCard, true, 'MELTDOWN lives inside TOOLS');
  assert.deepEqual(tools.cardTitles, ['SOUL', 'MELTDOWN'], 'the two plug-in cards sit side by side or stacked');
  assert.equal(tools.cardHeights[0], tools.cardHeights[1], 'the SOUL and MELTDOWN cards match height on desktop');
  assert.equal(tools.ctaTops.length, 2, 'both product cards carry their white CTA');
  assert.ok(Math.abs(tools.ctaTops[0] - tools.ctaTops[1]) < 0.5,
    'the SOUL and MELTDOWN CTAs share one desktop baseline');
  assert.ok(Math.abs(tools.ctaBottoms[0] - tools.ctaBottoms[1]) < 0.5,
    'the SOUL and MELTDOWN CTA bottoms land together');
  assert.deepEqual(tools.titleDisplays, ['flex', 'flex'], 'both card titles center the emblem and name on one flex row');
  assert.deepEqual(tools.titleLogoAligns, ['0px', '0px'], 'the title emblem sits on the text baseline cleanly');
  assert.match(tools.ctaLogoFilter, /brightness\(0\)/, 'the CTA logo is rendered black on the light button');
  assert.equal(tools.strip, 0, 'the compact plugin strip is gone');
  assert.equal(tools.retiredReleases, false, 'the separate PLUGIN DROP section is gone');
  assert.equal(tools.unblockBelowCards, true, 'UNBLOCK IN ONE COMMAND is anchored below the plugin cards');
  assert.equal(tools.managerCard, false, 'the desktop app is no longer a second showcase card');
  assert.equal(tools.room, false, 'the MANAGER control-room section is gone');
  assert.equal(tools.roomDownloads, 0, 'no duplicate download rows survive the removal');
  assert.equal(tools.buildsTitle, 'MANAGER', 'the MANAGER lives in the all-builds plaque');
  assert.equal(tools.buildsBrand, 'kyrolll', 'the plaque wears the real brand logo component');
  assert.equal(tools.hub, true, 'the catalog is headed by a hub bar');
  assert.equal(tools.hubCount, '02', 'the hub counts both product cards');
  assert.equal(tools.hubVersion, '1.0.18', 'the hub carries the live MANAGER version');
  assert.equal(tools.buildsInGrid, false, 'the builds plaque is not part of the catalog grid');
  assert.equal(tools.buildsPosition, 'fixed', 'the builds plaque hangs from the viewport, outside layout flow');
  assert.equal(tools.buildsCord, true, 'the plaque hangs from a cord');
  assert.equal(tools.buildsHang, true, 'the plaque has a dedicated hang wrapper for the drop');
  assert.ok(tools.pluginWidth >= 380 && tools.pluginWidth <= 500,
    `the plug-in card is compact, not an oversized showcase (measured ${tools.pluginWidth}px)`);
  assert.match(tools.pluginArt, /assets\/studio\/kyrolll-soul-plugin\.webp/, 'the plug-in wears its real faceplate');
  assert.match(tools.mediaMark, /assets\/kyrolll-logo-original\.png/, 'a loading faceplate holds the original flat mark');
  assert.equal(tools.buildsHidden, true, 'the all-builds plaque starts closed');
  assert.equal(tools.buildsToggle, 'false', 'the CTA reports the card as closed');
  assert.ok(tools.versions.length > 0 && tools.versions.every((version) => version === '1.0.18'),
    'every release number comes from catalog.json');
  assert.equal(tools.pluginVersion, '1.4.0', 'the plug-in version comes from catalog.json');
  assert.equal(tools.notifyButtons, 1, 'MELTDOWN carries the NOTIFY ME ON RELEASE button');
  assert.equal(tools.soulNotify, 0, 'the SOUL card carries no update-notify button');
  assert.equal(tools.notifyCopy, false, 'the tools view has no NOTIFY ME ON UPDATES prompt');
  assert.deepEqual(tools.downloads.map((item) => item.key), ['macArm64', 'macIntel', 'win']);
  assert.deepEqual(tools.downloads.map((item) => item.tag), ['BUTTON', 'BUTTON', 'BUTTON'],
    'the download rows are buttons, not links out to the release page');
  assert.match(tools.downloads[0].file, /KYROlll-MANAGER-1\.0\.18-arm64\.dmg$/, 'Apple chip DMG');
  assert.match(tools.downloads[1].file, /KYROlll-MANAGER-1\.0\.18-x64\.dmg$/, 'Intel chip DMG');
  assert.match(tools.downloads[2].file, /KYROlll-MANAGER-Setup-1\.0\.18\.exe$/, 'Windows installer');
  assert.equal(tools.githubLinks, 0, 'no link points at GitHub');
  assert.equal(tools.githubText, false, 'the tools view never names GitHub');
  assert.equal(tools.releaseNotes, false, 'the release-notes redirect is gone');
  assert.match(tools.brand, /assets\/kyrolll-wordmark\.png/, 'the header wears the official wordmark graphic');
  assert.equal(tools.brandText, '', 'the wordmark is the supplied graphic, not typeset text');
  assert.equal(tools.brandAlt, '', 'the anchor label carries the name, so the mark is decorative');
  assert.equal(tools.brandLabel, 'kyrolll home', 'the mark keeps the exact kyrolll casing for assistive tech');
  assert.equal(tools.brandNoteTransform, 'none', 'the brand logo component keeps its lowercase identity');
  assert.match(tools.brandNoteFlower, /assets\/kyrolll-logo\.png/, 'the card title carries the real flower emblem');
  assert.match(tools.brandNoteWordmark, /assets\/kyrolll-wordmark\.png/, 'the card title carries the official wordmark graphic');
  assert.equal(tools.brandNote, 'SOUL', 'the card title keeps its product name beside the logo');
  assert.match(tools.pluginAlt, /^kyrolll SOUL/, 'the artwork description uses the same casing');
  assert.equal(
    tools.command.trim(),
    'xattr -dr com.apple.quarantine "/Applications/kyrolll"* && open -a "/Applications/kyrolll MANAGER.app"',
    'the unblock guide carries the exact Terminal command'
  );
  assert.equal(tools.overflow, 0, 'the tools view never scrolls sideways');
  assert.equal(tools.perspective, '1500px', 'the cards sit in a 3D perspective');
  assert.equal(tools.entrance, 'studioRise', 'the cards animate in');

  // The pointer tilts the card in depth without moving its layout box.
  const card = page.locator('#yx-tools .studio-card--plugin:not(.studio-card--meltdown)');
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width * .82, box.y + box.height * .18);
  await page.waitForTimeout(160);
  const tilt = await page.evaluate(() => {
    const node = document.querySelector('#yx-tools .studio-card--plugin:not(.studio-card--meltdown)');
    return {
      rx: node.style.getPropertyValue('--rx'),
      ry: node.style.getPropertyValue('--ry'),
      glow: node.style.getPropertyValue('--glow'),
      transform: getComputedStyle(node.querySelector('.studio-card__inner')).transform,
    };
  });
  assert.match(tilt.rx, /deg$/, 'the card takes a depth angle');
  assert.match(tilt.ry, /deg$/, 'the card takes a depth angle on both axes');
  assert.notEqual(tilt.transform, 'none', 'the card surface is transformed in 3D');
  assert.equal(tilt.glow, '1', 'the pointer lights the card');

  // The plug-in CTA hangs the interactive MANAGER plaque from the header.
  const jump = page.locator('[data-studio-builds-toggle]');
  await jump.scrollIntoViewIfNeeded();
  await jump.click();
  await page.waitForTimeout(140);
  const opened = await page.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    const hang = card.querySelector('.studio-builds__hang');
    const cord = card.querySelector('.studio-builds__cord');
    return {
      hidden: card.hidden,
      expanded: document.querySelector('[data-studio-builds-toggle]').getAttribute('aria-expanded'),
      builds: [...card.querySelectorAll('[data-studio-build]')].map((row) => row.getAttribute('data-studio-build')),
      platforms: [...card.querySelectorAll('.studio-dl__os')].map((node) => node.textContent),
      version: card.querySelector('[data-studio-version]').textContent,
      focused: document.activeElement === document.querySelector('[data-studio-builds-close]'),
      perspective: getComputedStyle(card).perspective,
      drop: getComputedStyle(card).animationName,
      duration: getComputedStyle(card).animationDuration,
      cord: getComputedStyle(cord).animationName,
      hang: getComputedStyle(hang).animationName,
      position: getComputedStyle(card).position,
      top: card.getBoundingClientRect().top,
    };
  });
  assert.equal(opened.hidden, false, 'the CTA lowers the all-builds plaque');
  assert.equal(opened.expanded, 'true', 'the CTA reports the plaque as open');
  assert.deepEqual(opened.builds, ['macArm64', 'macIntel', 'win'], 'every build is listed in the plaque');
  assert.deepEqual(opened.platforms, ['MACOS', 'MACOS', 'WINDOWS'],
    'the plaque lists Apple Silicon, Intel and Windows');
  assert.equal(opened.version, '1.0.18', 'the plaque carries the release version');
  assert.equal(opened.focused, true, 'focus moves to the close control');
  assert.equal(opened.perspective, '1500px', 'the all-builds plaque sits in its own 3D perspective');
  assert.equal(opened.position, 'fixed', 'the plaque hangs free of the page layout');
  assert.ok(opened.top < 0, 'the rig drops out from behind the header, not from open page space');
  assert.equal(opened.drop, 'studioRigDrop', 'the cord, hook and plaque drop as one rig');
  assert.equal(opened.duration, '1.48s', 'the rig is lowered on one calm timeline');
  assert.equal(opened.hang, 'none', 'the plaque never animates independently of the cord');
  assert.equal(opened.cord, 'none', 'the cord never animates independently of the plaque');
  // The descent is deliberately slow and shallow: no snap, no hard swing.
  const dropCurve = await page.evaluate(() => {
    const angles = { x: 0, z: 0 };
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (rule.type !== CSSRule.KEYFRAMES_RULE || rule.name !== 'studioRigDrop') continue;
        for (const frame of rule.cssRules) {
          const rx = /rotateX\((-?[\d.]+)deg\)/.exec(frame.style.transform);
          const rz = /rotateZ\((-?[\d.]+)deg\)/.exec(frame.style.transform);
          if (rx) angles.x = Math.max(angles.x, Math.abs(parseFloat(rx[1])));
          if (rz) angles.z = Math.max(angles.z, Math.abs(parseFloat(rz[1])));
        }
      }
    }
    return angles;
  });
  assert.ok(dropCurve.x > 0 && dropCurve.x <= 8,
    `the drop's depth swing stays shallow (${dropCurve.x}deg)`);
  assert.ok(dropCurve.z > 0 && dropCurve.z <= 1,
    `the drop's lateral swing stays shallow (${dropCurve.z}deg)`);
  await page.waitForTimeout(1800);
  const settled = await page.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    const box = card.getBoundingClientRect();
    return {
      width: box.width,
      top: box.top,
      bottom: box.bottom,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cardOverflow: card.querySelector('.studio-card__inner').scrollWidth - card.querySelector('.studio-card__inner').clientWidth,
    };
  });
  assert.ok(settled.width <= 400, `the builds plaque stays compact (${Math.round(settled.width)}px)`);
  assert.ok(settled.top >= 0 && settled.bottom <= 1000, 'the settled plaque fits the viewport');
  assert.equal(settled.overflow, 0, 'the hanging plaque never widens the page');
  assert.equal(settled.cardOverflow, 0, 'the plaque content never scrolls sideways');

  // The plaque tilts in depth like the plug-in card.
  const buildsBox = await page.locator('#studio-builds .studio-builds__hang').boundingBox();
  await page.mouse.move(buildsBox.x + buildsBox.width * .82, buildsBox.y + buildsBox.height * .18);
  await page.waitForTimeout(160);
  const buildTilt = await page.evaluate(() => {
    const node = document.querySelector('#studio-builds .studio-builds__hang');
    return {
      rx: node.style.getPropertyValue('--rx'),
      ry: node.style.getPropertyValue('--ry'),
      glow: node.style.getPropertyValue('--glow'),
      transform: getComputedStyle(node.querySelector('.studio-card__inner')).transform,
    };
  });
  assert.match(buildTilt.rx, /deg$/, 'the builds plaque takes a depth angle');
  assert.match(buildTilt.ry, /deg$/, 'the builds plaque takes a depth angle on both axes');
  assert.notEqual(buildTilt.transform, 'none', 'the builds plaque surface is transformed in 3D');
  assert.equal(buildTilt.glow, '1', 'the pointer lights the builds plaque');

  // The CTA toggles the plaque shut and Escape dismisses it too.
  await jump.click();
  await page.waitForTimeout(120);
  const retracting = await page.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    return {
      hidden: card.hidden,
      closing: card.classList.contains('is-closing'),
      animation: getComputedStyle(card).animationName,
      duration: getComputedStyle(card).animationDuration,
      cord: getComputedStyle(card.querySelector('.studio-builds__cord')).animationName,
      hang: getComputedStyle(card.querySelector('.studio-builds__hang')).animationName,
      expanded: document.querySelector('[data-studio-builds-toggle]').getAttribute('aria-expanded'),
    };
  });
  assert.equal(retracting.hidden, false, 'the plaque retracts before it is hidden');
  assert.equal(retracting.closing, true, 'the close animation owns the plaque');
  assert.equal(retracting.animation, 'studioRigRetract', 'the whole rig lifts back up the cord');
  assert.equal(retracting.duration, '0.56s', 'the retract shares the rig timeline');
  assert.equal(retracting.cord, 'none', 'the cord cannot linger behind the plaque');
  assert.equal(retracting.hang, 'none', 'the plaque cannot outrun the cord');
  assert.equal(retracting.expanded, 'false', 'the CTA reports the plaque as closed immediately');
  await page.waitForTimeout(300);
  const midRetract = await page.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    const cord = card.querySelector('.studio-builds__cord').getBoundingClientRect();
    const header = document.querySelector('.site-header').getBoundingClientRect();
    return {
      hidden: card.hidden,
      closing: card.classList.contains('is-closing'),
      cordBottom: cord.bottom,
      headerBottom: header.bottom,
    };
  });
  assert.equal(midRetract.hidden, false, 'the plaque waits for the combined retraction to finish');
  assert.equal(midRetract.closing, true, 'the retract still owns the plaque mid-flight');
  assert.ok(midRetract.cordBottom <= midRetract.headerBottom + 1,
    'the cord is already behind the bar with the plaque, never a hanging tail');
  await page.waitForTimeout(400);
  const hiddenState = await page.evaluate(() => ({
    hidden: document.querySelector('#studio-builds').hidden,
    closing: document.querySelector('#studio-builds').classList.contains('is-closing'),
  }));
  assert.equal(hiddenState.hidden, true, 'the plaque is hidden only after the rig retract ends');
  assert.equal(hiddenState.closing, false, 'the closing class is cleared with the hide');
  await jump.click();
  await page.waitForTimeout(120);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.querySelector('#studio-builds').hidden), true,
    'Escape dismisses the builds plaque');
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('[data-studio-builds-toggle]')), true,
    'closing returns focus to the CTA');

  // The plaque is the only download surface; reopen it and hand one file over.
  await jump.click();
  await page.waitForTimeout(1750);
  const appleRow = page.locator('[data-studio-build="macArm64"]');
  await appleRow.click();
  await page.waitForTimeout(120);
  const gate = await page.evaluate(() => {
    const node = document.querySelector('.app-gate');
    return {
      present: Boolean(node),
      title: node && node.querySelector('#app-gate-title')?.textContent,
      hasOptin: Boolean(node && node.querySelector('#app-gate-optin')),
      sendDisabled: node && node.querySelector('[data-app-send]')?.disabled,
      busy: document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading'),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  assert.equal(gate.present, true, 'a build row opens the app download gate');
  assert.equal(gate.title, 'UNLOCK YOUR APP DOWNLOAD', 'the gate names the app download');
  assert.equal(gate.hasOptin, false, 'the gate asks for no marketing opt-in');
  assert.equal(gate.sendDisabled, true, 'the send control waits for a valid address');
  assert.equal(gate.busy, false, 'no file moves before the gate is passed');
  assert.equal(gate.overflow, 0, 'the open gate never widens the page');

  // A valid address alone arms the send control: there is no consent checkbox.
  await page.locator('#app-gate-email').fill('fan@example.com');
  await page.waitForFunction(() =>
    getComputedStyle(document.querySelector('[data-app-send]')).backgroundColor === 'rgb(255, 255, 255)');
  const liveSend = await page.evaluate(() => {
    const btn = document.querySelector('[data-app-send]');
    return {
      disabled: btn.disabled,
      background: getComputedStyle(btn).backgroundColor,
      hint: document.querySelector('#app-gate-hint')?.textContent,
    };
  });
  assert.equal(liveSend.disabled, false, 'a valid address frees the send control');
  assert.equal(liveSend.background, 'rgb(255, 255, 255)', 'the live send wears the white style');
  assert.match(liveSend.hint, /PRESS (SEND CODE|CONTINUE)/, 'the hint points at the live action');

  // A half-typed address wears no refusal: the hint stays neutral while the
  // visitor types, and the send control waits without complaining.
  await page.locator('#app-gate-email').fill('');
  await page.locator('#app-gate-email').pressSequentially('fan@exa');
  await page.waitForTimeout(60);
  const typing = await page.evaluate(() => ({
    errorVisible: !document.querySelector('#app-gate-error').hidden,
    error: document.querySelector('#app-gate-error').textContent,
    message: document.querySelector('#app-gate-hint').textContent,
    disabled: document.querySelector('[data-app-send]').disabled,
  }));
  assert.equal(typing.errorVisible, false, 'a half-typed address shows no refusal');
  assert.equal(typing.error, '', 'no stale message sits under a field being typed');
  assert.doesNotMatch(typing.message, /INVALID|VALID EMAIL/, 'the hint stays neutral while typing');
  assert.equal(typing.disabled, true, 'an incomplete address keeps the send control dead');

  // An explicit attempt on the incomplete address reports it, and the next
  // valid address retires that message at once.
  await page.locator('#app-gate-email').press('Enter');
  await page.waitForTimeout(80);
  assert.equal(await page.evaluate(() => !document.querySelector('#app-gate-error').hidden), true,
    'an explicit attempt on an incomplete address reports why');
  await page.locator('#app-gate-email').fill('fan@example.com');
  await page.waitForTimeout(60);
  const cleared = await page.evaluate(() => ({
    errorVisible: !document.querySelector('#app-gate-error').hidden,
    message: document.querySelector('#app-gate-hint').textContent,
    disabled: document.querySelector('[data-app-send]').disabled,
  }));
  assert.equal(cleared.errorVisible, false, 'a valid address clears the earlier refusal immediately');
  assert.doesNotMatch(cleared.message, /INVALID|VALID EMAIL/, 'the hint never calls a valid address invalid');
  assert.match(cleared.message, /PRESS (SEND CODE|CONTINUE)/, 'the hint points at the live action again');
  assert.equal(cleared.disabled, false, 'the valid address re-arms the send control');

  // A malformed address never arms the control and shows no refusal on its
  // own; only an explicit attempt reports it, and the next valid address
  // retires that message at once.
  for (const bad of ['fan@exa', 'fan @example.com', 'fan@example.c', 'fan@example..com', 'fan@.com']) {
    await page.locator('#app-gate-email').fill(bad);
    await page.waitForTimeout(40);
    const typed = await page.evaluate(() => ({
      disabled: document.querySelector('[data-app-send]').disabled,
      errorVisible: !document.querySelector('#app-gate-error').hidden,
    }));
    assert.equal(typed.disabled, true, `${bad} keeps the send control dead`);
    assert.equal(typed.errorVisible, false, `${bad} shows no refusal before an attempt`);
    await page.locator('#app-gate-email').press('Enter');
    await page.waitForTimeout(60);
    const refused = await page.evaluate(() => ({
      visible: !document.querySelector('#app-gate-error').hidden,
      message: document.querySelector('#app-gate-error').textContent,
      busy: document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading'),
    }));
    assert.equal(refused.visible, true, `an explicit attempt on ${bad} reports why`);
    assert.match(refused.message, /VALID EMAIL/, `the refusal names the address for ${bad}`);
    assert.equal(refused.busy, false, `${bad} never starts the download`);
  }
  await page.locator('#app-gate-email').fill('');
  await page.locator('#app-gate-email').press('Enter');
  await page.waitForTimeout(60);
  const emptyRefusal = await page.evaluate(() => ({
    visible: !document.querySelector('#app-gate-error').hidden,
    busy: document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading'),
  }));
  assert.equal(emptyRefusal.visible, true, 'an empty address reports on an explicit attempt');
  assert.equal(emptyRefusal.busy, false, 'an empty address never starts the download');
  await page.locator('#app-gate-email').fill('fan@example.com');
  await page.waitForTimeout(60);
  const corrected = await page.evaluate(() => ({
    errorVisible: !document.querySelector('#app-gate-error').hidden,
    disabled: document.querySelector('[data-app-send]').disabled,
  }));
  assert.equal(corrected.errorVisible, false, 'the valid address clears the last refusal at once');
  assert.equal(corrected.disabled, false, 'the valid address arms the send control again');

  await page.locator('[data-app-send]').click();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector('.app-gate'))), false,
    'a passed gate closes itself');
  const loading = await page.evaluate(() => {
    const row = document.querySelector('[data-studio-build="macArm64"]');
    const mark = row.querySelector('.studio-dl__load');
    return {
      busy: row.classList.contains('is-downloading'),
      ariaBusy: row.getAttribute('aria-busy'),
      display: getComputedStyle(mark).display,
      animation: getComputedStyle(mark).animationName,
      mark: mark.querySelector('img')?.getAttribute('src'),
    };
  });
  assert.equal(loading.busy, true, 'the clicked row shows the download mark');
  assert.equal(loading.ariaBusy, 'true', 'the row reports the transfer as busy');
  assert.equal(loading.display, 'grid', 'the flower replaces the platform glyph');
  assert.equal(loading.animation, 'studioFlowerSpin', 'the flower turns while the file is handed over');
  assert.match(loading.mark, /assets\/kyrolll-logo-original\.png/, 'the mark is the original logo artwork');
  await page.waitForTimeout(1150);
  assert.equal(await page.evaluate(() => document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading')), false,
    'the row settles once the download has been triggered');
  assert.equal(await page.evaluate(() => document.querySelector('[data-studio-build="macArm64"]').hasAttribute('aria-busy')), false,
    'the busy state is released');

  // The copy control hands over the exact bytes and confirms visually.
  await page.locator('[data-studio-copy]').click();
  await page.waitForTimeout(120);
  const copied = await page.evaluate(async () => ({
    label: document.querySelector('[data-studio-copy-label]').textContent,
    status: document.querySelector('[data-studio-copy-status]').textContent,
    clipboard: await navigator.clipboard.readText(),
  }));
  assert.equal(copied.label, 'COPIED', 'the button confirms the copy');
  assert.match(copied.status, /COPIED TO CLIPBOARD/, 'the status line confirms the copy');
  assert.equal(copied.clipboard, tools.command.trim(), 'the clipboard holds the exact command');

  // Reduced motion keeps the cards at rest and never starts the pointer tilt.
  const reducedContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  const reducedPage = await reducedContext.newPage();
  await stubStudioNetwork(reducedPage);
  await reducedPage.goto(`${base}/?view=tools&now=1796418060000`, { waitUntil: 'domcontentloaded' });
  await reducedPage.waitForSelector('#yx-tools:not([hidden])');
  const reducedBox = await reducedPage.locator('.studio-card').first().boundingBox();
  await reducedPage.mouse.move(reducedBox.x + reducedBox.width * .8, reducedBox.y + reducedBox.height * .2);
  await reducedPage.waitForTimeout(160);
  const reduced = await reducedPage.evaluate(() => ({
    entrance: getComputedStyle(document.querySelector('.studio-card')).animationName,
    transition: getComputedStyle(document.querySelector('.studio-card__inner')).transitionDuration,
    rx: document.querySelector('.studio-card').style.getPropertyValue('--rx'),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  await reducedPage.locator('[data-studio-builds-toggle]').click();
  await reducedPage.waitForTimeout(420);
  const reducedBuilds = await reducedPage.evaluate(() => ({
    hidden: document.querySelector('#studio-builds').hidden,
    animation: getComputedStyle(document.querySelector('#studio-builds .studio-card__inner')).animationName,
    drop: getComputedStyle(document.querySelector('#studio-builds')).animationName,
    hang: getComputedStyle(document.querySelector('#studio-builds .studio-builds__hang')).animationName,
    cord: getComputedStyle(document.querySelector('#studio-builds .studio-builds__cord')).animationName,
    rx: document.querySelector('#studio-builds .studio-builds__hang').style.getPropertyValue('--rx'),
  }));
  assert.equal(reducedBuilds.hidden, false, 'reduced motion still opens the builds plaque');
  assert.equal(reducedBuilds.animation, 'none', 'the plaque reveals without animation under reduced motion');
  assert.equal(reducedBuilds.drop, 'none', 'reduced motion skips the hanging drop');
  assert.equal(reducedBuilds.hang, 'none', 'reduced motion keeps the plaque still');
  assert.equal(reducedBuilds.cord, 'none', 'reduced motion skips the cord animation');
  assert.equal(reducedBuilds.rx, '', 'reduced motion never tilts the builds plaque');
  await reducedPage.waitForTimeout(120);
  await reducedPage.locator('[data-studio-build="macArm64"]').click();
  await reducedPage.locator('#app-gate-email').fill('fan@example.com');
  await reducedPage.locator('[data-app-send]').click();
  await reducedPage.waitForTimeout(140);
  const reducedMark = await reducedPage.evaluate(() => {
    const row = document.querySelector('[data-studio-build="macArm64"]');
    return {
      busy: row.classList.contains('is-downloading'),
      animation: getComputedStyle(row.querySelector('.studio-dl__load')).animationName,
    };
  });
  assert.equal(reducedMark.busy, true, 'reduced motion still marks the clicked row');
  assert.equal(reducedMark.animation, 'none', 'reduced motion holds the flower still');
  await reducedPage.waitForTimeout(500);
  assert.equal(await reducedPage.evaluate(() => document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading')), false,
    'the reduced-motion mark settles cleanly');
  await reducedPage.locator('[data-studio-builds-close]').click();
  await reducedPage.waitForTimeout(30);
  const reducedClosed = await reducedPage.evaluate(() => ({
    hidden: document.querySelector('#studio-builds').hidden,
    closing: document.querySelector('#studio-builds').classList.contains('is-closing'),
  }));
  assert.equal(reducedClosed.hidden, true, 'reduced motion hides the plaque without a retract animation');
  assert.equal(reducedClosed.closing, false, 'reduced motion leaves no closing state behind');
  assert.equal(reduced.entrance, 'none', 'reduced motion skips the entrance animation');
  assert.equal(reduced.transition, '0s', 'reduced motion removes the tilt transition');
  assert.equal(reduced.rx, '', 'reduced motion never writes a tilt angle');
  assert.equal(reduced.overflow, 0, 'reduced motion keeps the layout contained');

  // A phone fits the whole tools view without sideways scroll.
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phonePage = await phoneContext.newPage();
  await phonePage.goto(`${base}/?view=tools&now=1796418060000`, { waitUntil: 'domcontentloaded' });
  await phonePage.waitForSelector('#yx-tools:not([hidden])');
  const phone = await phonePage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    columns: getComputedStyle(document.querySelector('.yx-tools__grid')).gridTemplateColumns.split(' ').length,
    nav: document.querySelector('.site-nav').getBoundingClientRect(),
    command: document.querySelector('.studio-command').getBoundingClientRect(),
  }));
  assert.equal(phone.overflow, 0, 'the tools view never scrolls sideways on a phone');
  assert.equal(phone.columns, 1, 'the showcase stacks to one column on a phone');
  assert.ok(phone.nav.left >= 0 && phone.nav.right <= 390, 'the category menu stays on screen');
  assert.ok(phone.command.left >= 0 && phone.command.right <= 390, 'the Terminal command panel fits the phone');

  // The hanging plaque fits a phone too and never widens it.
  await phonePage.locator('[data-studio-builds-toggle]').click();
  await phonePage.waitForTimeout(1800);
  const phoneBuilds = await phonePage.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    const box = card.getBoundingClientRect();
    return {
      hidden: card.hidden,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      left: box.left,
      right: box.right,
      bottom: box.bottom,
      position: getComputedStyle(card).position,
    };
  });
  assert.equal(phoneBuilds.hidden, false, 'the plaque opens on a phone');
  assert.equal(phoneBuilds.position, 'fixed', 'the plaque hangs from the phone viewport');
  assert.equal(phoneBuilds.overflow, 0, 'the open plaque never causes sideways scroll');
  assert.ok(phoneBuilds.left >= 0 && phoneBuilds.right <= 390, 'the plaque stays within the phone screen');
  assert.ok(phoneBuilds.bottom <= 844, 'the plaque fits the phone viewport height');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await phoneContext.close();
  await reducedContext.close();
  await context.close();
});

test('TOOLS entry starts the MANAGER plaque closed and only a plugin CTA opens it', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubStudioNetwork(page);
  await page.goto(`${base}/?view=tools&now=1796418060000#studio-builds`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForTimeout(260);

  const readPlaque = () => page.evaluate(() => {
    const card = document.querySelector('#studio-builds');
    return {
      hidden: card.hidden,
      classes: [...card.classList],
      display: getComputedStyle(card).display,
      expanded: [...document.querySelectorAll('.studio-cta[aria-controls="studio-builds"]')]
        .map((toggle) => toggle.getAttribute('aria-expanded')),
    };
  });
  const assertClosed = (state, label) => {
    assert.equal(state.hidden, true, `${label}: the plaque is hidden`);
    assert.deepEqual(state.classes, ['studio-builds'], `${label}: no open/closing animation class survives`);
    assert.equal(state.display, 'none', `${label}: CSS paints the plaque hidden`);
    assert.deepEqual(state.expanded, ['false', 'false'], `${label}: both plugin CTAs report it closed`);
  };

  assertClosed(await readPlaque(), 'cold TOOLS load with a #studio-builds hash');

  // A hash change or a persisted browser state never opens the plaque.
  await page.evaluate(() => {
    localStorage.setItem('studio-builds-open', '1');
    sessionStorage.setItem('studio-builds-open', '1');
    history.replaceState({ view: 'tools', builds: 'open' }, '', `${location.pathname}${location.search}#studio-builds`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    window.dispatchEvent(new PopStateEvent('popstate', { state: { view: 'tools', builds: 'open' } }));
  });
  await page.waitForTimeout(160);
  assertClosed(await readPlaque(), 'hash/popstate/storage noise');

  // Only the SOUL CTA opens it.
  await page.locator('[data-studio-builds-toggle]').click();
  await page.waitForTimeout(100);
  const opened = await readPlaque();
  assert.equal(opened.hidden, false, 'the SOUL CTA opens the plaque');
  assert.ok(opened.classes.includes('is-open'), 'the SOUL click runs the drop animation');
  assert.deepEqual(opened.expanded, ['true', 'false'], 'both CTAs track the shared open state');

  // Back-forward-cache lifecycle events put it straight back to closed.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await page.waitForTimeout(60);
  assertClosed(await readPlaque(), 'pagehide before bfcache freeze');

  await page.locator('[data-studio-builds-toggle]').click();
  await page.waitForTimeout(100);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.waitForTimeout(60);
  assertClosed(await readPlaque(), 'pageshow bfcache restore');

  // Leaving TOOLS while it is open and coming back resets it immediately and keeps it closed.
  await page.locator('[data-studio-builds-toggle]').click();
  await page.waitForTimeout(100);
  assert.equal((await readPlaque()).hidden, false, 'the plaque reopens for the route-change check');
  await page.locator('.site-nav__link', { hasText: 'FREE BEATS' }).click();
  await page.waitForTimeout(80);
  await page.locator('.site-nav__link', { hasText: 'TOOLS' }).click();
  await page.waitForTimeout(40);
  assertClosed(await readPlaque(), 'TOOLS re-entry');
  await page.waitForTimeout(1700);
  assertClosed(await readPlaque(), 'TOOLS after the drop animation window');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the app gate verifies the code and records the subscriber in Supabase', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const posts = [];
  const formspreePosts = [];
  // Force Supabase on for this page: the same verification service the beat
  // gates use, answered by local stubs so no real code or session is minted.
  await page.addInitScript(() => {
    window.KYROlll_SUPABASE = { url: 'https://verify.test', anonKey: 'test-publishable-key' };
    // A controllable clipboard so the PASTE control can be exercised without
    // a real permission prompt.
    window.__clip = '';
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { readText: async () => window.__clip, writeText: async () => {} },
      });
    } catch (error) { /* keep the real clipboard */ }
  });
  await stubStudioNetwork(page);
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, accept, apikey, authorization',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
  await page.route('https://verify.test/auth/v1/otp', (route) => route.fulfill({
    status: 200, contentType: 'application/json', headers: cors, body: '{}',
  }));
  await page.route('https://verify.test/auth/v1/verify', (route) => route.fulfill({
    status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify({
      access_token: 'token-123', refresh_token: 'refresh-123', expires_in: 3600,
      user: { email: 'fan@example.com', email_confirmed_at: '2026-12-13T00:00:00Z' },
    }),
  }));
  // Email is OTP-only now: the app gate must make no subscriber write. Record
  // every RPC so the test can prove only anonymous analytics left the page.
  await page.route('https://verify.test/rest/v1/rpc/**', (route) => {
    if (route.request().method() === 'POST') {
      try { posts.push({ url: route.request().url(), body: JSON.parse(route.request().postData() || '{}') }); }
      catch (error) { posts.push({ url: route.request().url(), body: {} }); }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: 'null' });
  });
  await page.route('https://formspree.io/**', (route) => {
    if (route.request().method() === 'POST') formspreePosts.push(route.request().postData() || '');
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{"ok":true}' });
  });
  await page.goto(`${base}/?view=tools&now=1796418060000`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.locator('[data-studio-builds-toggle]').click();
  await page.waitForTimeout(1750);
  await page.locator('[data-studio-build="macArm64"]').click();
  await page.waitForTimeout(80);
  await page.locator('#app-gate-email').fill('fan@example.com');
  // Enter on a live field advances the flow; it must never answer a valid
  // address with a refusal.
  await page.locator('#app-gate-email').press('Enter');
  // The send never flashes a refusal: sample the gate the moment the flow
  // advances, before the code step has had time to arrive.
  const advancing = await page.evaluate(() => {
    const err = document.querySelector('.app-gate #app-gate-error');
    return {
      errorVisible: !!err && !err.hidden,
      error: err ? err.textContent : '',
      hint: document.querySelector('.app-gate #app-gate-hint')?.textContent || '',
    };
  });
  assert.equal(advancing.errorVisible, false, 'advancing never flashes an invalid-email refusal');
  assert.doesNotMatch(advancing.error, /INVALID|VALID EMAIL/, 'no refusal rides along with the send');
  assert.doesNotMatch(advancing.hint, /INVALID|VALID EMAIL/, 'the hint never calls a valid address invalid');
  await page.waitForTimeout(220);
  const codeStep = await page.evaluate(() => {
    const box = document.querySelector('.app-gate .otp-box');
    const paste = document.querySelector('.app-gate [data-app-paste]');
    return {
      boxes: document.querySelectorAll('.app-gate .otp-box').length,
      title: document.querySelector('.app-gate #app-gate-title')?.textContent,
      error: document.querySelector('.app-gate #app-gate-error')?.textContent,
      errorVisible: !document.querySelector('.app-gate #app-gate-error')?.hidden,
      busy: document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading'),
      border: box ? getComputedStyle(box).borderRadius : '',
      paste: paste ? paste.textContent.trim() : '',
      pasteBg: paste ? getComputedStyle(paste).backgroundColor : '',
      pasteColor: paste ? getComputedStyle(paste).color : '',
      pasteWidth: paste ? paste.getBoundingClientRect().width : 0,
      boxWidth: box ? box.getBoundingClientRect().width : 0,
    };
  });
  assert.equal(codeStep.boxes, 6, 'the verified flow asks for the 6-digit code');
  assert.equal(codeStep.title, 'VERIFY YOUR EMAIL', 'the code stage names the verification');
  assert.equal(codeStep.errorVisible, false, 'a valid address carries no invalid-email message into the code step');
  assert.equal(codeStep.busy, false, 'no file moves before the code is verified');
  assert.equal(codeStep.border, '0px', 'the code tiles wear the store\'s sharp edges');
  assert.equal(codeStep.paste, 'PASTE', 'the code step offers a PASTE control');
  assert.equal(codeStep.pasteBg, 'rgb(255, 255, 255)', 'the PASTE control is white');
  assert.equal(codeStep.pasteColor, 'rgb(10, 10, 10)', 'the PASTE control reads dark on white');
  assert.ok(codeStep.pasteWidth > 0 && codeStep.pasteWidth < codeStep.boxWidth * 3,
    'the PASTE control is a small pill beside the tiles');

  // An empty clipboard says so and fills nothing.
  await page.locator('.app-gate [data-app-paste]').click();
  await page.waitForTimeout(80);
  const emptyPaste = await page.evaluate(() => ({
    error: document.querySelector('#app-gate-error')?.textContent,
    visible: !document.querySelector('#app-gate-error')?.hidden,
    code: [...document.querySelectorAll('.app-gate .otp-box')].map((box) => box.value).join(''),
    disabled: document.querySelector('.app-gate [data-app-verify]').disabled,
  }));
  assert.equal(emptyPaste.visible, true, 'an empty clipboard reports the miss');
  assert.match(emptyPaste.error, /CLIPBOARD EMPTY/, 'the fallback asks for the code by hand');
  assert.equal(emptyPaste.code, '', 'nothing is filled from an empty clipboard');
  assert.equal(emptyPaste.disabled, true, 'the code step stays locked');

  // A pasted code is cleaned to its digits and verified in place.
  await page.evaluate(() => { window.__clip = 'Your kyrolll code is 123456'; });
  await page.locator('.app-gate [data-app-paste]').click();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector('.app-gate'))), false,
    'a verified code closes the gate');
  assert.equal(await page.evaluate(() => document.querySelector('[data-studio-build="macArm64"]').classList.contains('is-downloading')), true,
    'the verified download starts');
  const subscriberPosts = posts.filter((post) => /subscribe_drop_subscriber|record_subscriber_interest|drop_subscribers/.test(post.url));
  const analyticsPosts = posts.filter((post) => /track_site_event/.test(post.url));
  assert.equal(subscriberPosts.length, 0, 'the verified address writes no subscriber row or interest');
  assert.ok(analyticsPosts.length >= 2, 'the build click and gate open record anonymous analytics');
  assert.equal(analyticsPosts.length, posts.length, 'only anonymous analytics left the page');
  for (const post of analyticsPosts) {
    assert.equal(post.body.p_email, undefined, 'analytics carries no email');
    assert.doesNotMatch(JSON.stringify(post.body), /@/, 'analytics carries no address');
  }
  assert.ok(analyticsPosts.some((post) => post.body.p_event === 'button_click'), 'the build row click is counted');
  assert.ok(analyticsPosts.some((post) => post.body.p_event === 'modal_open'), 'the gate open is counted');
  assert.equal(formspreePosts.length, 0, 'the app gate posts nothing to Formspree');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the tools catalog adopts a newer GitHub release without a site edit', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({
      app: { latestVersion: '1.0.18' },
      plugins: [{ id: 'kyrolll-soul', version: '1.5.0' }],
    }),
  }));
  await page.route('https://api.github.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({
      tag_name: 'v1.0.19',
      published_at: '2027-01-05T10:00:00Z',
      assets: [
        {
          name: 'KYROlll-MANAGER-1.0.19-arm64.dmg',
          size: 128000000,
          browser_download_url: 'https://github.com/KYROllll/KYROlll-MANAGER/releases/download/v1.0.19/KYROlll-MANAGER-1.0.19-arm64.dmg',
        },
        {
          name: 'KYROlll-MANAGER-1.0.19-x64.dmg',
          size: 133000000,
          browser_download_url: 'https://github.com/KYROllll/KYROlll-MANAGER/releases/download/v1.0.19/KYROlll-MANAGER-1.0.19-x64.dmg',
        },
        {
          name: 'KYROlll-MANAGER-Setup-1.0.19.exe',
          size: 118000000,
          browser_download_url: 'https://github.com/KYROllll/KYROlll-MANAGER/releases/download/v1.0.19/KYROlll-MANAGER-Setup-1.0.19.exe',
        },
      ],
    }),
  }));
  await page.route('https://github.com/**', (route) => route.fulfill({
    status: 200,
    headers: { 'content-disposition': 'attachment; filename="KYROlll-MANAGER-1.0.19.exe"' },
    body: 'test',
  }));
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, accept',
      'access-control-allow-methods': 'POST, OPTIONS',
    },
    body: '{"ok":true}',
  }));
  await page.goto(`${base}/?view=tools&now=1796418060000`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForFunction(() => document.querySelector('[data-studio-version]').textContent === '1.0.19');

  const synced = await page.evaluate(() => ({
    versions: [...document.querySelectorAll('[data-studio-version]')].map((node) => node.textContent),
    plugin: document.querySelector('[data-studio-plugin-version]').textContent,
    released: document.querySelector('[data-studio-released]').textContent,
    sizes: [...document.querySelectorAll('[data-studio-size]')].map((node) => node.textContent),
    files: [...document.querySelectorAll('[data-studio-build]')].map((row) => row.getAttribute('data-studio-file')),
  }));
  assert.ok(synced.versions.length > 0 && synced.versions.every((version) => version === '1.0.19'),
    'a newer release raises every app version');
  assert.equal(synced.plugin, '1.5.0', 'the repo catalog raises the plug-in version independently');
  assert.equal(synced.released, '05 JAN 2027', 'the release date follows the GitHub release');
  assert.deepEqual(synced.sizes, ['128 MB', '133 MB', '118 MB'],
    'the three build rows follow the release assets');
  assert.deepEqual(synced.files, [
    'KYROlll-MANAGER-1.0.19-arm64.dmg',
    'KYROlll-MANAGER-1.0.19-x64.dmg',
    'KYROlll-MANAGER-Setup-1.0.19.exe',
  ], 'the row file names follow the release assets');

  // A row hands the file over only after the email gate is passed.
  await page.locator('[data-studio-builds-toggle]').click();
  await page.waitForTimeout(1750);
  await page.locator('[data-studio-build="win"]').click();
  await page.waitForTimeout(80);
  await page.locator('#app-gate-email').fill('fan@example.com');
  await page.locator('[data-app-send]').click();
  await page.waitForTimeout(400);
  const target = await page.evaluate(() => document.querySelector('.studio-dl-frame')?.getAttribute('src'));
  assert.match(target, /releases\/download\/v1\.0\.19\/KYROlll-MANAGER-Setup-1\.0\.19\.exe$/,
    'the download button targets the newer release asset');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('kyrolll MELTDOWN lives in TOOLS, locked until the countdown lands', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  const downloads = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await stubStudioNetwork(page);

  const releaseAt = Date.parse('2026-12-25T00:00:00+02:00');
  const before = new Date(releaseAt - 60000).toISOString();
  await page.goto(`${base}/?view=releases&now=${encodeURIComponent(before)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForTimeout(200);

  const locked = await page.evaluate(() => {
    const section = document.querySelector('#yx-tools');
    const card = section.querySelector('[data-meltdown-card]');
    const art = section.querySelector('[data-meltdown-art]');
    const lock = section.querySelector('[data-meltdown-lock]');
    const toggle = section.querySelector('[data-meltdown-builds-toggle]');
    const plaque = document.querySelector('#studio-builds');
    return {
      url: location.search,
      active: document.querySelector('.site-nav__link.is-active').textContent.trim(),
      title: document.querySelector('#yx-tools-title').textContent,
      retiredReleases: Boolean(document.getElementById('yx-releases')),
      beatInGrid: document.querySelectorAll('#yx-grid [data-yx-beat="MT-201"], #yx-grid [data-yx-beat="meltdown"]').length,
      beatText: /MELTDOWN/i.test(document.querySelector('#yx-grid').innerText),
      lockedClass: card.classList.contains('is-locked'),
      lockedState: section.querySelector('[data-meltdown-status]').textContent,
      countdown: section.querySelector('[data-meltdown-countdown]').textContent,
      countdowns: section.querySelectorAll('[data-meltdown-countdown]').length,
      notifyButtons: section.querySelectorAll('[data-meltdown-notify]').length,
      calendarButtons: section.querySelectorAll('[data-meltdown-calendar]').length,
      reminderButtons: section.querySelectorAll('[data-meltdown-reminder]').length,
      artSrc: art.getAttribute('src'),
      artHidden: art.hidden,
      lockHidden: lock.hidden,
      toggleDisabled: toggle.disabled,
      ctaLabel: (section.querySelector('[data-meltdown-cta-label]') || {}).textContent || '',
      rows: section.querySelectorAll('[data-meltdown-download]').length,
      pluginPlaque: Boolean(document.querySelector('#meltdown-builds')),
      links: card.querySelectorAll('a[href]').length,
      audio: card.querySelectorAll('audio, .beat-preview, .yx-player').length,
      plaqueHidden: plaque.hidden,
    };
  });
  assert.match(locked.url, /view=tools/, 'the retired PLUGIN DROP route redirects to TOOLS');
  assert.equal(locked.active, 'TOOLS', 'TOOLS is the active category');
  assert.equal(locked.title, 'STUDIO TOOLS');
  assert.equal(locked.retiredReleases, false, 'the separate PLUGIN DROP section is gone');
  assert.equal(locked.beatInGrid, 0, 'MELTDOWN is not a FREE BEATS card');
  assert.equal(locked.beatText, false, 'the beat archive never lists MELTDOWN');
  assert.equal(locked.lockedClass, true, 'the card starts locked before the countdown lands');
  assert.equal(locked.lockedState, 'LOCKED');
  assert.match(locked.countdown, /^\d\d:\d\d:\d\d:\d\d$/, 'the locked card carries a D:H:M:S countdown');
  assert.equal(locked.countdowns, 1, 'the card carries one countdown, not a duplicate rail clock');
  assert.equal(locked.notifyButtons, 1, 'one clean registration CTA replaces the inline lock clutter');
  assert.match(locked.ctaLabel, /ADD TO CALENDAR/i, 'the locked CTA opens the calendar subscription');
  assert.equal(locked.calendarButtons, 0, 'the calendar action lives inside the registration modal, not inline');
  assert.equal(locked.reminderButtons, 0, 'the duplicate SET REMINDER button is gone');
  assert.equal(locked.artSrc, null, 'no real plugin artwork is loaded before unlock');
  assert.equal(locked.artHidden, true, 'the artwork image stays hidden before unlock');
  assert.equal(locked.lockHidden, false, 'the LOCKED overlay is visible');
  assert.equal(locked.toggleDisabled, false, 'the registration CTA is live before unlock');
  assert.equal(locked.rows, 0, 'no separate plugin download rows exist before unlock');
  assert.equal(locked.pluginPlaque, false, 'there is no standalone plugin-file build plaque');
  assert.equal(locked.links, 0, 'the locked card exposes no link');
  assert.equal(locked.audio, 0, 'the plugin drop has no beat player');
  assert.equal(locked.plaqueHidden, true, 'the build plaque stays closed while locked');

  await page.locator('[data-meltdown-notify]').click();
  await page.waitForSelector('.app-gate__sheet.notify-gate');
  await page.waitForTimeout(120);
  assert.equal(downloads.length, 0, 'the release CTA opens the subscription modal without downloading a one-off .ics');
  const dropModal = await page.evaluate(() => ({
    title: document.querySelector('#notify-gate-title')?.textContent,
    badge: document.querySelector('[data-notify-badge-id]')?.textContent,
    pass: Boolean(document.querySelector('.app-gate__sheet [data-notify-pass]')),
    passFile: document.querySelector('.notify-pass__foot span')?.textContent,
    form: Boolean(document.querySelector('.app-gate__sheet [data-notify-form]')),
    email: Boolean(document.querySelector('.app-gate__sheet #notify-gate-email')),
    optin: Boolean(document.querySelector('.app-gate__sheet #notify-gate-optin')),
    copy: document.querySelector('.app-gate__sheet .gate-panel__copy')?.textContent,
    note: document.querySelector('.app-gate__sheet .notify-gate__calendar-note')?.textContent.trim(),
    links: [...document.querySelectorAll('.app-gate__sheet [data-meltdown-calendar]')].map((el) => ({
      kind: el.getAttribute('data-meltdown-calendar'),
      label: el.textContent.trim(),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
    })),
    glass: getComputedStyle(document.querySelector('.app-gate__sheet')).backdropFilter,
  }));
  assert.equal(dropModal.badge, 'PLUGIN DROP // MT-201', 'the pass card carries the MT-201 drop identity');
  assert.equal(dropModal.title, 'CALENDAR SUBSCRIPTION', 'the card opens as a calendar subscription, not an email gate');
  assert.equal(dropModal.pass, true, 'the card renders the visual release pass');
  assert.equal(dropModal.passFile, 'kyrolll-calendar.ics', 'the pass names the calendar feed');
  assert.equal(dropModal.form, false, 'the MT-201 modal has no email form');
  assert.equal(dropModal.email, false, 'the MT-201 modal has no email field');
  assert.equal(dropModal.optin, false, 'the MT-201 modal has no marketing opt-in');
  assert.match(dropModal.copy, /RELEASE TO YOUR CALENDAR.*LOCKED.*NO EMAIL REQUIRED/i,
    'the card explains what happens next without asking for an email');
  assert.equal(dropModal.links.length, 2, 'the card offers two calendar subscription links');
  const appleLink = dropModal.links.find((link) => link.kind === 'apple');
  const googleLink = dropModal.links.find((link) => link.kind === 'google');
  assert.match(appleLink.label, /APPLE \/ IOS \/ MACOS/i);
  assert.equal(appleLink.href, 'webcal://cal.kyrolll.store/calendar.ics?channel=all');
  assert.match(googleLink.label, /GOOGLE CALENDAR/i);
  assert.match(googleLink.href, /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=/);
  assert.equal(decodeURIComponent(googleLink.href.split('cid=')[1]), appleLink.href, 'Google subscribes to the same feed');
  assert.equal(googleLink.target, '_blank');
  assert.match(dropModal.note, /EXTERNAL CALENDARS REFRESH PERIODICALLY/i, 'the card carries the one-line refresh note');
  assert.match(dropModal.glass, /blur/, 'the card wears the dark-glass sheet as the MANAGER gate');

  await page.locator('[data-notify-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.app-gate'));

  // Stand a few real seconds before the release: the page stays open, ticks to
  // zero and unlocks itself with the real artwork and release actions.
  const soon = new Date(releaseAt - 3500).toISOString();
  await page.goto(`${base}/?view=tools&now=${encodeURIComponent(soon)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.waitForFunction(() => !document.querySelector('[data-meltdown-card]').classList.contains('is-locked'), null, { timeout: 9000 });
  await page.waitForFunction(() => {
    const art = document.querySelector('[data-meltdown-art]');
    return art && art.getAttribute('src') && art.complete && art.naturalWidth > 0;
  }, null, { timeout: 9000 });

  const unlocked = await page.evaluate(() => {
    const section = document.querySelector('#yx-tools');
    const art = section.querySelector('[data-meltdown-art]');
    const toggle = section.querySelector('[data-meltdown-builds-toggle]');
    const plaque = document.querySelector('#studio-builds');
    return {
      lockedClass: section.querySelector('[data-meltdown-card]').classList.contains('is-locked'),
      artSrc: art.getAttribute('src'),
      artHidden: art.hidden,
      artWidth: art.naturalWidth,
      artAlt: art.getAttribute('alt'),
      lockHidden: section.querySelector('[data-meltdown-lock]').hidden,
      toggleDisabled: toggle.disabled,
      cta: toggle.textContent.replace(/\s+/g, ' ').trim(),
      ctaLogo: toggle.querySelector('.brand-logo__flower')?.getAttribute('src'),
      rows: [...document.querySelectorAll('#studio-builds [data-studio-build]')].map((row) => ({
        key: row.getAttribute('data-studio-build'),
        tag: row.tagName,
        href: row.getAttribute('href'),
        file: row.getAttribute('data-studio-file'),
      })),
      pluginPlaque: Boolean(document.querySelector('#meltdown-builds')),
      pluginRows: document.querySelectorAll('[data-meltdown-download]').length,
      plaqueHidden: plaque.hidden,
      plaqueTitle: document.querySelector('#studio-builds-title')?.textContent.trim(),
      toggleExpanded: toggle.getAttribute('aria-expanded'),
    };
  });
  assert.equal(unlocked.lockedClass, false, 'the countdown unlocks the card automatically');
  assert.match(unlocked.artSrc, /assets\/studio\/kyrolll-meltdown-plugin\.jpg/, 'the real MELTDOWN plugin image is revealed');
  assert.equal(unlocked.artHidden, false);
  assert.ok(unlocked.artWidth > 0, 'the real plugin image loaded');
  assert.match(unlocked.artAlt, /^kyrolll MELTDOWN/);
  assert.equal(unlocked.lockHidden, true, 'the LOCKED overlay departs');
  assert.equal(unlocked.toggleDisabled, false, 'the download CTA becomes live');
  assert.match(unlocked.cta, /GET IT IN\s*MANAGER/i, 'the unlocked CTA routes to kyrolll MANAGER');
  assert.match(unlocked.ctaLogo, /assets\/kyrolll-logo\.png/, 'the CTA wears the real brand logo component');
  assert.equal(unlocked.pluginPlaque, false, 'the separate MT-201 AU/VST3 plaque is gone');
  assert.equal(unlocked.pluginRows, 0, 'no standalone plugin-file rows survive');
  assert.equal(unlocked.plaqueTitle, 'MANAGER', 'the shared plaque is the kyrolll MANAGER build table');
  assert.deepEqual(unlocked.rows.map((row) => row.key), ['macArm64', 'macIntel', 'win'],
    'the shared MANAGER builds replace the plugin-file rows');
  assert.deepEqual(unlocked.rows.map((row) => row.tag), ['BUTTON', 'BUTTON', 'BUTTON'],
    'shared build rows are buttons, not outbound links');
  assert.ok(unlocked.rows.every((row) => !row.href), 'no row emits an href');
  assert.match(unlocked.rows[0].file, /KYROlll-MANAGER-1\.0\.18-arm64\.dmg$/);
  assert.match(unlocked.rows[1].file, /KYROlll-MANAGER-1\.0\.18-x64\.dmg$/);
  assert.match(unlocked.rows[2].file, /KYROlll-MANAGER-Setup-1\.0\.18\.exe$/);
  assert.equal(unlocked.plaqueHidden, true, 'the shared MANAGER plaque stays closed when the drop unlocks');
  assert.equal(unlocked.toggleExpanded, 'false', 'the unlocked CTA reports the shared plaque as closed');

  // The unlocked CTA opens and closes the same shared MANAGER plaque as SOUL.
  await page.locator('[data-meltdown-builds-toggle]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.querySelector('#studio-builds').hidden), false,
    'the MELTDOWN CTA opens the shared MANAGER plaque');
  await page.locator('[data-meltdown-builds-toggle]').click();
  await page.waitForFunction(() => document.querySelector('#studio-builds').hidden, null, { timeout: 2500 });
  assert.equal(await page.evaluate(() => document.querySelector('#studio-builds').hidden), true,
    'the MELTDOWN CTA closes the shared MANAGER plaque');

  // Leaving and re-entering TOOLS must not auto-open the shared plaque.
  await page.locator('.site-nav__link', { hasText: 'FREE BEATS' }).click();
  await page.waitForTimeout(120);
  await page.locator('.site-nav__link', { hasText: 'TOOLS' }).click();
  await page.waitForTimeout(260);
  assert.equal(await page.evaluate(() => document.querySelector('#studio-builds').hidden), true,
    're-entering TOOLS keeps the shared MANAGER plaque closed until a CTA is clicked');

  await page.locator('[data-meltdown-builds-toggle]').click();
  await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(() => document.querySelector('#studio-builds').hidden), false,
    'the MELTDOWN CTA reopens the shared MANAGER plaque');

  // A shared MANAGER row opens the exact same app gate as the SOUL CTA.
  await page.locator('#studio-builds [data-studio-build="macArm64"]').click();
  await page.waitForSelector('.app-gate');
  const gate = await page.evaluate(() => ({
    kicker: document.querySelector('.app-gate .gate-panel__kicker')?.textContent.trim(),
    kickerLogo: document.querySelector('.app-gate .gate-panel__kicker .brand-logo__flower')?.getAttribute('src'),
    title: document.querySelector('#app-gate-title')?.textContent,
    hasOptin: Boolean(document.querySelector('#app-gate-optin')),
    pluginRows: document.querySelectorAll('.app-gate [data-meltdown-download]').length,
  }));
  assert.match(gate.kicker, /MANAGER/, 'the gate kicker names kyrolll MANAGER beside the logo');
  assert.match(gate.kickerLogo, /assets\/kyrolll-logo\.png/, 'the gate wears the real brand logo component');
  assert.equal(gate.title, 'UNLOCK YOUR APP DOWNLOAD');
  assert.equal(gate.hasOptin, false, 'the gate asks for no marketing opt-in');
  assert.equal(gate.pluginRows, 0, 'the gate carries no standalone plugin-file rows');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a scheduled drop counts down and unlocks in place the second its clock lands', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  /* Stand a few real seconds before BEAT 0009's 21:00 drop. The `?now=` override
     is a fixed instant that then advances with real time, so the card genuinely
     counts down and flips without a reload — the behaviour this drop ships. */
  const dropAt = Date.parse('2026-11-16T21:00:00+02:00');
  const before = new Date(dropAt - 5000).toISOString();
  await page.goto(`${base}/?now=${encodeURIComponent(before)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid [data-yx-beat="beat-0009"]');

  const secondsLeft = () => page.evaluate(() => {
    const helpers = window.KYROlll_HELPERS;
    return Math.ceil(helpers.msUntilRelease(helpers.beatById('beat-0009')) / 1000);
  });
  const pending = await page.evaluate(() => {
    const card = document.querySelector('#yx-grid [data-yx-beat="beat-0009"]');
    const countdown = card.querySelector('[data-countdown]');
    return {
      pending: card.classList.contains('is-pending'),
      countdown: countdown ? countdown.textContent : '',
      label: (card.querySelector('.yx-card__flag') || {}).textContent || '',
      stamp: card.querySelectorAll('.yx-card__stamp').length,
    };
  });
  assert.equal(pending.pending, true, 'the scheduled record is locked before its clock lands');
  assert.equal(pending.stamp, 0, 'a scheduled drop is not treated as a claimed record');
  assert.match(pending.label, /DROPPING SOON/, 'the tile announces the drop without a clock hour');
  assert.match(pending.countdown, /^\d\d:\d\d:\d\d$/, 'the tile carries a live countdown');
  const first = await secondsLeft();
  await page.waitForTimeout(1200);
  const second = await secondsLeft();
  assert(second < first, 'the countdown is ticking, not a frozen label');

  await page.locator('#yx-grid [data-yx-beat="beat-0009"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const focused = await page.evaluate(() => ({
    status: document.querySelector('.yx-focus__status').innerText.replace(/\s+/g, ' ').trim(),
    countdown: document.querySelector('[data-focus-countdown]')?.textContent || '',
    packs: document.querySelectorAll('[data-yx-pack]').length,
    note: (document.querySelector('.yx-focus__closed') || {}).textContent || '',
    playerHidden: document.querySelector('[data-yx-player]').hidden,
    playerDisplay: getComputedStyle(document.querySelector('[data-yx-player]')).display,
    playerLock: (document.querySelector('[data-yx-player-lock]') || {}).textContent || '',
    playerLockHidden: document.querySelector('[data-yx-player-lock]').hidden,
    audioSrc: document.querySelector('[data-yx-audio]').getAttribute('src'),
    playDisabled: document.querySelector('[data-yx-play]').disabled,
  }));
  assert.match(focused.status, /DROPPING SOON/, 'the focused record carries the same countdown');
  assert.match(focused.countdown, /^\d\d:\d\d:\d\d$/, 'the focused countdown is live too');
  assert.equal(focused.packs, 0, 'no claim or download control exists before the drop');
  assert.match(focused.note, /THE PACKAGES OPEN THE MOMENT THIS RECORD LANDS/, 'the record says the packages arrive with the clock');
  assert.equal(focused.playerHidden, true, 'the preview player is withheld before the drop');
  assert.equal(focused.playerDisplay, 'none', 'the withdrawn player paints nothing');
  assert.equal(focused.playerLockHidden, false, 'a locked line stands where the player will appear');
  assert.match(focused.playerLock, /PLAYER UNLOCKS/, 'the line promises the unlock without a clock hour');
  assert.equal(focused.audioSrc, null, 'the preview file is never attached before the drop');
  assert.equal(focused.playDisabled, true, 'the play control cannot be used before the drop');

  const subscription = await page.evaluate(() => ({
    label: document.querySelector('#yx-focus [data-yx-calendar]')?.textContent.trim(),
    hidden: document.querySelector('#yx-focus [data-yx-calendar-sub]')?.hidden,
    links: [...document.querySelectorAll('#yx-focus [data-yx-calendar-sub] a')].map((el) => ({
      kind: el.hasAttribute('data-yx-calendar-apple') ? 'apple' : 'google',
      label: el.textContent.trim(),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
    })),
    note: document.querySelector('#yx-focus [data-yx-calendar-sub] .yx-calendar-sub__note')?.textContent.trim(),
  }));
  assert.match(subscription.label, /ADD TO CALENDAR/i, 'the scheduled record offers calendar subscription');
  assert.equal(subscription.hidden, true, 'the subscription chooser starts closed');
  assert.equal(subscription.links.length, 2, 'the chooser offers Apple and Google links');
  const appleSub = subscription.links.find((link) => link.kind === 'apple');
  const googleSub = subscription.links.find((link) => link.kind === 'google');
  assert.equal(appleSub.href, 'webcal://cal.kyrolll.store/calendar.ics?channel=all');
  assert.match(appleSub.label, /APPLE \/ IOS \/ MACOS/i);
  assert.equal(decodeURIComponent(googleSub.href.split('cid=')[1]), appleSub.href, 'Google subscribes to the same feed');
  assert.equal(googleSub.target, '_blank');
  assert.equal(googleSub.label, 'GOOGLE CALENDAR');
  assert.match(subscription.note, /EXTERNAL CALENDARS REFRESH PERIODICALLY/i, 'the one-line refresh note is shown');
  const chooserBefore = await page.evaluate(() => {
    const panel = document.querySelector('#yx-focus [data-yx-calendar-sub]');
    const style = getComputedStyle(panel);
    const body = document.querySelector('#yx-focus .yx-focus__body');
    return {
      transitionProperty: style.transitionProperty,
      transitionDuration: style.transitionDuration,
      bodyScroll: body.scrollTop,
      pageScroll: window.scrollY,
    };
  });
  assert.match(chooserBefore.transitionProperty, /height/, 'the calendar chooser eases its height open');
  assert.match(chooserBefore.transitionProperty, /opacity/, 'the calendar chooser eases its opacity in');
  assert.match(chooserBefore.transitionProperty, /transform/, 'the calendar chooser eases its translate in');
  assert.notEqual(chooserBefore.transitionDuration, '0s', 'the calendar chooser transition is animated');
  await page.evaluate(() => {
    window.__calendarScrollCalls = [];
    window.__calendarScrollSamples = [];
    const original = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function (...args) {
      const options = args[0];
      if (options && typeof options === 'object') {
        window.__calendarScrollCalls.push({ behavior: options.behavior, cls: String(this.className || '') });
      }
      return original.apply(this, args);
    };
    const body = document.querySelector('#yx-focus .yx-focus__body');
    body.addEventListener('scroll', () => {
      const panel = document.querySelector('#yx-focus [data-yx-calendar-sub]');
      window.__calendarScrollSamples.push({
        scrollTop: body.scrollTop,
        panelAuto: panel?.style.height === 'auto',
        panelOpen: panel?.classList.contains('is-open'),
      });
    });
  });
  await page.locator('#yx-focus [data-yx-calendar]').click();
  await page.waitForFunction(() => {
    const panel = document.querySelector('#yx-focus [data-yx-calendar-sub]');
    return panel && !panel.hidden && panel.classList.contains('is-open') && panel.style.height === 'auto';
  }, null, { timeout: 2000 });
  const earlyScroll = await page.evaluate(() => window.__calendarScrollSamples.slice());
  assert.ok(earlyScroll.some((sample) => sample.panelOpen && !sample.panelAuto && sample.scrollTop > 0),
    'the setup guide scrolls into view during the expansion, before the height lands on auto');
  await page.waitForFunction(() => {
    const body = document.querySelector('#yx-focus .yx-focus__body');
    const sync = document.querySelector('#yx-focus .yx-calendar-sync');
    if (!body || !sync) return false;
    const bodyBox = body.getBoundingClientRect();
    const syncBox = sync.getBoundingClientRect();
    return syncBox.top >= bodyBox.top - 1 && syncBox.top <= bodyBox.bottom - 1;
  }, null, { timeout: 3000 });
  const chooserOpen = await page.evaluate(() => {
    const panel = document.querySelector('#yx-focus [data-yx-calendar-sub]');
    const style = getComputedStyle(panel);
    const body = document.querySelector('#yx-focus .yx-focus__body');
    const sync = document.querySelector('#yx-focus .yx-calendar-sync');
    const bodyBox = body.getBoundingClientRect();
    const syncBox = sync.getBoundingClientRect();
    return {
      visible: !!panel.getClientRects().length,
      height: panel.getBoundingClientRect().height,
      opacity: style.opacity,
      transform: style.transform,
      expanded: document.querySelector('#yx-focus [data-yx-calendar]').getAttribute('aria-expanded'),
      bodyScroll: body.scrollTop,
      pageScroll: window.scrollY,
      syncInView: syncBox.top >= bodyBox.top - 1 && syncBox.top <= bodyBox.bottom - 1,
    };
  });
  assert.equal(chooserOpen.visible, true, 'the chooser opens inline');
  assert(chooserOpen.height > 0, 'the chooser opens to its content height');
  assert.equal(chooserOpen.opacity, '1', 'the opened chooser rests fully opaque');
  assert.match(chooserOpen.transform, /^(?:none|matrix\(1, 0, 0, 1, 0, 0\))$/, 'the opened chooser rests at its settled translate');
  assert.equal(chooserOpen.expanded, 'true');
  assert.ok(chooserOpen.bodyScroll > chooserBefore.bodyScroll, 'opening the chooser advances the sheet scroll');
  assert.equal(chooserOpen.pageScroll, chooserBefore.pageScroll, 'opening the chooser causes no page scroll jump');
  assert.equal(chooserOpen.syncInView, true, 'the expanded LIVE SYNC setup steps settle inside the focus sheet view');
  await page.locator('#yx-focus [data-yx-calendar]').click();
  assert.equal(await page.locator('#yx-focus [data-yx-calendar]').getAttribute('aria-expanded'), 'false');
  await page.waitForFunction(() => document.querySelector('#yx-focus [data-yx-calendar-sub]')?.hidden === true, null, { timeout: 2000 });
  assert.equal(await page.locator('#yx-focus [data-yx-calendar-sub]').isVisible(), false, 'a second press closes the chooser');
  const chooserAfter = await page.evaluate(() => {
    const body = document.querySelector('#yx-focus .yx-focus__body');
    return { bodyScroll: body.scrollTop, pageScroll: window.scrollY };
  });
  assert.equal(chooserAfter.bodyScroll, chooserBefore.bodyScroll, 'closing the chooser returns the compact sheet to its pre-open scroll position');
  assert.equal(chooserAfter.pageScroll, chooserBefore.pageScroll, 'closing the chooser causes no page scroll jump');

  // With reduced motion the same reveal lands instantly instead of animating.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    document.querySelector('#yx-focus .yx-focus__body').scrollTop = 0;
    window.__calendarScrollCalls = [];
  });
  await page.locator('#yx-focus [data-yx-calendar]').click();
  await page.waitForFunction(() => {
    const panel = document.querySelector('#yx-focus [data-yx-calendar-sub]');
    return panel && !panel.hidden && panel.classList.contains('is-open') && panel.style.height === 'auto';
  }, null, { timeout: 1000 });
  const reducedScrollCalls = await page.evaluate(() => window.__calendarScrollCalls.slice());
  assert.ok(reducedScrollCalls.some((call) => call.behavior === 'auto'),
    'reduced motion brings the setup guide into view without a smooth scroll');
  assert.equal(reducedScrollCalls.some((call) => call.behavior === 'smooth'), false,
    'reduced motion never asks the browser for a smooth scroll');
  await page.locator('#yx-focus [data-yx-calendar]').click();
  await page.waitForFunction(() => document.querySelector('#yx-focus [data-yx-calendar-sub]')?.hidden === true, null, { timeout: 1000 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  /* Even a scripted press on the locked control streams nothing: the audio
     element has no source and stays paused. */
  await page.evaluate(() => document.querySelector('[data-yx-play]').click());
  const silent = await page.evaluate(() => ({
    src: document.querySelector('[data-yx-audio]').getAttribute('src'),
    paused: document.querySelector('[data-yx-audio]').paused,
  }));
  assert.equal(silent.src, null, 'the locked player has no audio source');
  assert.equal(silent.paused, true, 'a scheduled drop makes no sound');

  /* No reload, no rebuild by hand: the store watch flips the tile and the open
     focused record the moment the clock reaches 21:00. */
  await page.waitForFunction(() => {
    const card = document.querySelector('#yx-grid [data-yx-beat="beat-0009"]');
    return card && !card.classList.contains('is-pending') && card.querySelectorAll('[data-countdown]').length === 0;
  }, null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('#yx-focus [data-yx-pack]').length > 0, null, { timeout: 5000 });
  const live = await page.evaluate(() => {
    const card = document.querySelector('#yx-grid [data-yx-beat="beat-0009"]');
    const pack = document.querySelector('#yx-focus [data-yx-pack]');
    return {
      pending: card.classList.contains('is-pending'),
      countdown: card.querySelectorAll('[data-countdown]').length,
      statusHidden: document.querySelector('.yx-focus__status').hidden,
      note: document.querySelectorAll('.yx-focus__closed').length,
      label: pack ? pack.querySelector('.yx-pack__name').textContent : '',
      disabled: pack ? pack.disabled : true,
      packs: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
      playerHidden: document.querySelector('[data-yx-player]').hidden,
      playerLockHidden: document.querySelector('[data-yx-player-lock]').hidden,
      audioSrc: document.querySelector('[data-yx-audio]').getAttribute('src'),
    };
  });
  assert.equal(live.pending, false, 'the tile leaves its scheduled state the second the drop lands');
  assert.equal(live.countdown, 0, 'the countdown is gone once the clock reaches zero');
  assert.equal(live.statusHidden, true, 'the DROPPING SOON status is cleared');
  assert.equal(live.note, 0, 'the waiting note is replaced by the live packages');
  assert.equal(live.packs, 1, 'the exclusive claim control appears automatically');
  assert.equal(live.label, '100% EXCLUSIVE OWNERSHIP', 'the claim control is the real exclusive license');
  assert.equal(live.disabled, false, 'the claim control is active, not a locked placeholder');
  assert.equal(live.playerHidden, false, 'the player returns the second the clock lands');
  assert.equal(live.playerLockHidden, true, 'the locked line is gone');
  assert.match(live.audioSrc, /^assets\/previews\//, 'the unlocked player holds the real preview file');

  await page.locator('#yx-focus [data-yx-pack]').first().click();
  await page.waitForSelector('.gate-panel');
  assert.equal(await page.locator('#gate-email').inputValue(), '', 'the unlocked control opens the real gate');

  /* The legacy ?beat= link folds into the same focused record: it replaces the
     URL with ?focus=<slug>, stays noindex, follow, and unlocks in place. */
  const detail = await context.newPage();
  detail.on('pageerror', (error) => errors.push(error.message));
  await detail.goto(`${base}/?beat=beat-0009&now=${encodeURIComponent(before)}`, { waitUntil: 'domcontentloaded' });
  await detail.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await detail.waitForFunction(() => /BEAT 0009/.test(document.querySelector('[data-yx-focus-title]')?.textContent || ''));
  const locked = await detail.evaluate(() => ({
    search: location.search,
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    beatPage: document.documentElement.classList.contains('beat-page'),
    legacyDetail: document.querySelectorAll('.beat-detail').length,
    main: getComputedStyle(document.querySelector('main')).display,
    status: document.querySelector('.yx-focus__status').innerText.replace(/\s+/g, ' ').trim(),
    countdown: document.querySelector('[data-focus-countdown]')?.textContent || '',
    packs: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
    playerHidden: document.querySelector('[data-yx-player]').hidden,
    playDisabled: document.querySelector('[data-yx-play]').disabled,
  }));
  assert.match(locked.search, /focus=beat-0009/, 'the legacy URL is replaced with the focus URL');
  assert.doesNotMatch(locked.search, /[?&]beat=/, 'the legacy beat parameter is removed from the address');
  assert.equal(locked.robots, 'noindex, follow', 'the legacy entry stays noindex, follow');
  assert.equal(locked.canonical, 'https://www.kyrolll.store/?focus=beat-0009', 'the legacy entry canonicalises to the focus URL');
  assert.equal(locked.beatPage, false, 'no legacy beat page class is set');
  assert.equal(locked.legacyDetail, 0, 'no legacy beat detail card is rendered');
  assert.equal(locked.main, 'none', 'the retired document stays hidden');
  assert.match(locked.status, /DROPPING SOON/, 'the focused record carries the drop countdown');
  assert.match(locked.countdown, /^\d\d:\d\d:\d\d$/, 'the focused countdown is live');
  assert.equal(locked.packs, 0, 'no package exists before the drop');
  assert.equal(locked.playerHidden, true, 'the player is withheld before the drop');
  assert.equal(locked.playDisabled, true, 'the play control is locked before the drop');

  await detail.waitForFunction(() => document.querySelectorAll('#yx-focus [data-yx-pack]').length > 0, null, { timeout: 15000 });
  const beatLive = await detail.evaluate(() => ({
    statusHidden: document.querySelector('.yx-focus__status').hidden,
    packs: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
    label: document.querySelector('#yx-focus [data-yx-pack] .yx-pack__name')?.textContent || '',
    playerHidden: document.querySelector('[data-yx-player]').hidden,
    audioSrc: document.querySelector('[data-yx-audio]').getAttribute('src'),
  }));
  assert.equal(beatLive.statusHidden, true, 'the legacy focused countdown clears once the clock lands');
  assert.equal(beatLive.packs, 1, 'the live package appears in place after landing');
  assert.equal(beatLive.label, '100% EXCLUSIVE OWNERSHIP', 'the package is the real exclusive license');
  assert.equal(beatLive.playerHidden, false, 'the player returns the second the clock lands');
  assert.match(beatLive.audioSrc, /^assets\/previews\//, 'the unlocked player holds the real preview file');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('choosing a record zooms it open in place and offers the packages', async () => {
  const { context, page } = await openHome({ viewport: { width: 1440, height: 900 } });
  await page.evaluate(() => window.scrollTo(0, 200));
  const archive = await page.evaluate(() => {
    const media = [...document.querySelectorAll('#yx-grid .yx-card__media')].map((node) => {
      const rect = node.getBoundingClientRect();
      return [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)];
    });
    return { scrollY: Math.round(scrollY), media, cards: document.querySelectorAll('#yx-grid .yx-card').length };
  });
  const cover = await page.locator('#yx-grid [data-yx-beat="white-night"] .yx-card__media').boundingBox();
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => {
    const focus = document.querySelector('#yx-focus');
    return focus && !focus.hidden;
  });
  // The zoom pins the cover with an inline `transition: none` for the FLIP's
  // first frame and releases it in the next one; wait for the release so the
  // measurement is of the sheet's own transition, not that pinned frame.
  await page.waitForFunction(() => !document.querySelector('.yx-focus__art').style.transition);
  const focus = await page.evaluate(() => {
    const sheet = document.querySelector('#yx-focus');
    const art = document.querySelector('.yx-focus__art');
    return {
      homeHidden: document.querySelector('.yx-home').classList.contains('is-behind'),
      homeVisibility: getComputedStyle(document.querySelector('.yx-home')).visibility,
      title: document.querySelector('[data-yx-focus-title]').textContent,
      type: document.querySelector('[data-yx-focus-type]').textContent,
      specs: document.querySelector('[data-yx-focus-specs]').textContent,
      packs: [...document.querySelectorAll('[data-yx-pack] .yx-pack__name')].map((node) => node.textContent),
      flower: document.querySelectorAll('.yx-focus__flower, .yx-focus__flower-wrap').length,
      sheet: { position: getComputedStyle(sheet).position, top: Math.round(sheet.getBoundingClientRect().top) },
      zooming: sheet.classList.contains('is-zooming'),
      artTransition: getComputedStyle(art).transitionProperty,
      artBox: Math.round(art.getBoundingClientRect().width),
      artHeight: Math.round(art.getBoundingClientRect().height),
      url: location.search,
    };
  });
  assert.equal(focus.homeHidden, true, 'the archive is out of the way while one record is focused');
  assert.equal(focus.homeVisibility, 'hidden', 'the archive is unseen but keeps its place in the page');
  assert.equal(focus.title, 'WHITE NIGHT', 'the focused record is the one that was chosen');
  assert.equal(focus.type, 'FUTURE TYPE BEAT', 'the type line is split from the title');
  assert.equal(focus.specs, '142 BPM / A', 'the specs stay minimal');
  assert.deepEqual(focus.packs, ['100% EXCLUSIVE OWNERSHIP'], 'the only package is the exclusive first-come license');
  assert.equal(focus.flower, 0, 'the focus view carries no extra flower');
  assert.equal(focus.sheet.position, 'fixed', 'the focused record is an in-place sheet, not a page');
  assert(focus.sheet.top > 0, 'the sheet starts under the sticky header');
  assert.equal(focus.zooming, true, 'the cover arrives by zooming from the chosen tile');
  assert.match(focus.artTransition, /transform/, 'the cover owns the zoom transition');
  assert(focus.artBox > cover.width, 'the focused cover is larger than the grid tile');
  assert(Math.abs(focus.artBox - focus.artHeight) <= 1,
    'the focused cover keeps the catalog tile\'s square frame, not a mismatched box');
  assert.match(focus.url, /focus=white-night/, 'the focused record is addressable');

  /* Sample the flying cover against its tile on every frame: the return must
     settle exactly on the card's own box, not near it. */
  await page.evaluate(() => {
    window.__flight = [];
    let seen = false;
    const tile = document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media');
    const tick = () => {
      const ghost = document.querySelector('.yx-ghost');
      if (!ghost) {
        if (!seen) requestAnimationFrame(tick);
        return;
      }
      seen = true;
      const g = ghost.getBoundingClientRect();
      const t = tile.getBoundingClientRect();
      window.__flight.push({
        dx: Math.round((g.left - t.left) * 10) / 10,
        dy: Math.round((g.top - t.top) * 10) / 10,
        dw: Math.round((g.width - t.width) * 10) / 10,
        dh: Math.round((g.height - t.height) * 10) / 10,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator('[data-yx-close]').first().click();
  /* Wait for the leave animation's first painted frame rather than a fixed
     delay: the fade's start is what "already fading" depends on. */
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#yx-focus')).opacity) < 1);
  const flight = await page.evaluate(() => {
    const ghost = document.querySelector('.yx-ghost');
    const sheet = document.querySelector('#yx-focus');
    const box = ghost && ghost.getBoundingClientRect();
    const header = document.querySelector('.site-header').getBoundingClientRect();
    return {
      ghost: Boolean(ghost) && Boolean(ghost.querySelector('img')),
      cover: ghost && ghost.querySelector('img').getAttribute('src'),
      box: box && [Math.round(box.width), Math.round(box.height)],
      homeHidden: document.querySelector('.yx-home').classList.contains('is-behind'),
      homeVisibility: getComputedStyle(document.querySelector('.yx-home')).visibility,
      leaving: sheet.classList.contains('is-leaving'),
      sheetFading: Number(getComputedStyle(sheet).opacity) < 1,
      scrollY: Math.round(scrollY),
      headerTop: Math.round(header.top),
    };
  });
  assert.equal(flight.ghost, true, 'closing flies a real cover home instead of cutting');
  assert.match(flight.cover, /white-night/i, 'the flying cover is the focused record\'s art');
  assert.equal(flight.homeHidden, false, 'the archive is back in sight for the landing');
  assert.equal(flight.homeVisibility, 'visible', 'the landing tile is already in its grid slot');
  assert.equal(flight.leaving, true, 'the sheet dissolves under the flying cover');
  assert.equal(flight.sheetFading, true, 'the sheet is already fading, not blinking away');
  assert.equal(flight.scrollY, archive.scrollY, 'closing never rescrolls the archive');
  assert.equal(flight.headerTop, 0, 'the header stays locked during the close transition');

  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden);
  await page.waitForFunction(() => !document.querySelector('.yx-ghost'));
  const flightSamples = await page.evaluate(() => window.__flight);
  assert(flightSamples.length > 8, 'the return is a multi-frame flight, not a cut');
  const landing = flightSamples[flightSamples.length - 1];
  assert(Math.abs(landing.dx) <= 1.5 && Math.abs(landing.dy) <= 1.5,
    'the return settles exactly on the chosen catalog slot');
  assert(Math.abs(landing.dw) <= 1.5 && Math.abs(landing.dh) <= 1.5,
    'the returning cover settles at the tile\'s own size');
  const back = await page.evaluate(() => ({
    homeHidden: document.querySelector('.yx-home').classList.contains('is-behind'),
    url: location.search,
    cards: document.querySelectorAll('#yx-grid .yx-card').length,
    scrollY: Math.round(scrollY),
    media: [...document.querySelectorAll('#yx-grid .yx-card__media')].map((node) => {
      const rect = node.getBoundingClientRect();
      return [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)];
    }),
    focused: document.activeElement && document.activeElement.classList.contains('yx-card'),
  }));
  assert.equal(back.homeHidden, false, 'ALL BEATS restores the archive');
  assert.equal(back.cards, 14, 'every record is back in the grid');
  assert.equal(back.scrollY, archive.scrollY, 'the archive keeps its place after the landing');
  assert.deepEqual(back.media, archive.media, 'no card reflowed or moved during open and close');
  assert.equal(back.focused, true, 'focus returns to the card that was chosen');
  assert(!back.url.includes('focus='), 'closing clears the focus parameter');
  await context.close();
});

test('the returning cover follows the archive when it scrolls mid-flight', async () => {
  const { context, page } = await openHome({ viewport: { width: 1440, height: 900 } });
  await page.evaluate(() => window.scrollTo(0, 80));
  await page.waitForTimeout(80);
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.waitForTimeout(140);
  await page.evaluate(() => {
    window.__flight = [];
    let seen = false;
    const tile = document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media');
    const tick = () => {
      const ghost = document.querySelector('.yx-ghost');
      if (!ghost) {
        if (!seen) requestAnimationFrame(tick);
        return;
      }
      seen = true;
      const g = ghost.getBoundingClientRect();
      const t = tile.getBoundingClientRect();
      window.__flight.push({
        dx: g.left - t.left, dy: g.top - t.top,
        dw: g.width - t.width, dh: g.height - t.height,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const tileTopBefore = await page.evaluate(() => Math.round(
    document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media').getBoundingClientRect().top
  ));
  await page.locator('[data-yx-close]').first().click();
  await page.waitForTimeout(130);
  /* The sheet is fixed, so the archive can still scroll under it. The flight
     must re-aim at the tile's new slot instead of a stale first reading. */
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForFunction(() => !document.querySelector('.yx-ghost'));
  const result = await page.evaluate(() => {
    const samples = window.__flight;
    const last = samples[samples.length - 1] || null;
    const tile = document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media').getBoundingClientRect();
    return {
      count: samples.length,
      last,
      scrollY: Math.round(scrollY),
      tileTop: Math.round(tile.top),
      tileWidth: Math.round(tile.width),
      focusHidden: document.querySelector('#yx-focus').hidden,
      ghost: Boolean(document.querySelector('.yx-ghost')),
    };
  });
  assert(Math.abs(result.tileTop - tileTopBefore) > 100,
    'the mid-flight scroll genuinely moved the landing slot');
  assert(result.count > 4, 'the mid-flight scroll still leaves a real flight to judge');
  assert(result.last, 'the flight produced samples');
  assert(Math.abs(result.last.dx) <= 1.5 && Math.abs(result.last.dy) <= 1.5,
    'the cover still lands exactly on the tile after the archive moved');
  assert(Math.abs(result.last.dw) <= 1.5 && Math.abs(result.last.dh) <= 1.5,
    'the landed cover matches the tile size');
  assert.equal(result.scrollY, 300, 'the return never snaps the archive scroll back');
  assert.equal(result.focusHidden, true, 'the sheet is gone after the landing');
  assert.equal(result.ghost, false, 'no stale cover artifact lingers after the return');
  await context.close();
});

test('the artwork collection opens in place as locked collector pieces', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 }, art: true });
  await page.evaluate(() => window.KYROlll_ARCHIVE.view('art'));
  await page.waitForTimeout(150);
  const gallery = await page.evaluate(() => {
    const section = document.querySelector('#yx-artwork');
    const cards = [...section.querySelectorAll('.yx-art-card')];
    return {
      url: location.search,
      active: document.querySelector('.site-nav__link.is-active')?.textContent.trim() || null,
      plugins: [...document.querySelectorAll('.site-nav__link')].some((node) => /PLUGINS/.test(node.textContent)),
      homeDisplay: getComputedStyle(document.querySelector('#catalog')).display,
      artDisplay: getComputedStyle(section).display,
      title: document.querySelector('#yx-art-title').textContent,
      cards: cards.length,
      pieces: cards.filter((node) => node.hasAttribute('data-yx-art')).length,
      placeholders: cards.filter((node) => node.classList.contains('is-placeholder')).length,
      columns: getComputedStyle(document.querySelector('#yx-art-grid')).gridTemplateColumns.split(' ').length,
      badge: cards[0].querySelector('.yx-art-card__badge').textContent.replace(/\s+/g, ' ').trim(),
      window: cards[0].querySelector('.yx-art-card__window').textContent,
      covers: cards.map((node) => node.querySelector('.yx-card__media img')?.getAttribute('src') || null),
      beatCards: section.querySelectorAll('[data-yx-beat]').length,
      count: document.querySelector('[data-yx-art-count]').textContent,
      slots: section.querySelector('[data-yx-art-slots]'),
      emptyCopy: /COMING SOON|ORIGINAL ARTWORK DROP|RESERVED/.test(section.innerText),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  assert.match(gallery.url, /view=artwork/, 'the collection is addressable');
  assert.equal(gallery.active, null, 'no top-level category is active while the collection is open');
  assert.equal(gallery.plugins, false, 'the plugins category is gone from the menu');
  assert.equal(gallery.homeDisplay, 'none', 'the beats grid yields to the collection');
  assert.equal(gallery.artDisplay, 'block', 'the collection is the page, not a new route');
  assert.equal(gallery.title, 'ARTWORK');
  assert.equal(gallery.cards, 1, 'the gallery holds only the drawn pieces');
  assert.equal(gallery.pieces, 1, 'the single registered hand-drawn piece is the whole gallery');
  assert.equal(gallery.placeholders, 0, 'no coming-soon placeholder slots survive');
  assert.equal(gallery.columns, 1, 'a single 1-of-1 is shown as one centred column');
  assert.equal(gallery.badge, 'COLLECTOR — LOCKED', 'the piece is a locked collector item');
  assert.match(gallery.window, /PRINTS · DROPS · APPAREL 2028–2029/, 'the badge names the 2028–2029 window');
  assert.deepEqual(
    gallery.covers,
    ['assets/artwork/pink-study-01.svg'],
    'the collection carries the original drawing and nothing else'
  );
  assert.equal(gallery.beatCards, 0, 'the gallery never borrows a beat card');
  assert.equal(gallery.count, '01');
  assert.equal(gallery.slots, null, 'the reserved-slot counter is gone');
  assert.equal(gallery.emptyCopy, false, 'nothing in the gallery reads coming soon or reserved');
  assert.equal(gallery.overflow, 0, 'the collection never scrolls sideways');

  const before = await page.evaluate(() => ({
    scrollY: Math.round(scrollY),
    media: [...document.querySelectorAll('#yx-art-grid .yx-card__media')].map((node) => {
      const rect = node.getBoundingClientRect();
      return [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)];
    }),
  }));
  const cover = await page.locator('#yx-art-grid [data-yx-art] .yx-card__media').boundingBox();
  await page.locator('#yx-art-grid .yx-art-card').first().click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const focus = await page.evaluate(() => {
    const sheet = document.querySelector('#yx-focus');
    return {
      url: location.search,
      title: document.querySelector('[data-yx-focus-title]').textContent,
      type: document.querySelector('[data-yx-focus-type]').textContent,
      specs: document.querySelector('[data-yx-focus-specs]').textContent,
      art: document.querySelector('[data-yx-focus-art]').getAttribute('src'),
      kicker: document.querySelector('[data-yx-focus-kicker]').textContent,
      back: document.querySelector('[data-yx-focus-back]').textContent,
      isArt: sheet.classList.contains('is-art'),
      collector: document.querySelector('[data-yx-collector]'),
      collectorHidden: document.querySelector('[data-yx-collector]').hidden,
      badge: document.querySelector('.yx-collector__badge').textContent.replace(/\s+/g, ' ').trim(),
      note: document.querySelector('.yx-collector__note').textContent,
      rows: [...document.querySelectorAll('.yx-collector__rows div')].map((node) => node.innerText.replace(/\n/g, ' / ')),
      player: getComputedStyle(document.querySelector('.yx-player')).display,
      packs: document.querySelectorAll('[data-yx-pack]').length,
      behind: document.querySelector('#yx-artwork').classList.contains('is-behind'),
      visibility: getComputedStyle(document.querySelector('#yx-artwork')).visibility,
      zooming: sheet.classList.contains('is-zooming'),
      artBox: Math.round(document.querySelector('.yx-focus__art').offsetWidth),
      headerTop: Math.round(document.querySelector('.site-header').getBoundingClientRect().top),
      sheetTop: Math.round(sheet.getBoundingClientRect().top),
    };
  });
  assert.match(focus.url, /artwork=pink-study-01/, 'the piece is addressable without leaving the page');
  assert.equal(focus.title, 'PINK STUDY 01');
  assert.equal(focus.type, 'ORIGINAL HAND-DRAWN COVER — WHITE NIGHT');
  assert.equal(focus.specs, 'ORIGINAL 1 / 1');
  assert.equal(focus.art, 'assets/artwork/pink-study-01.svg', 'the sheet shows the drawing, not the beat cover');
  assert.equal(focus.kicker, 'COLLECTOR PIECE');
  assert.equal(focus.back, 'ALL ARTWORK', 'the return control names the collection');
  assert.equal(focus.isArt, true, 'the same sheet carries the artwork state');
  assert.equal(focus.collectorHidden, false, 'the collector record replaces the player and packages');
  assert.equal(focus.badge, 'COLLECTOR PIECE — LOCKED');
  assert.match(focus.note, /PHYSICAL PRINTS, LIMITED DROPS AND APPAREL INTEGRATION OPEN IN 2028–2029/);
  assert.deepEqual(focus.rows, [
    'EDITION / ORIGINAL 1 / 1',
    'MEDIUM / INK & MARKER ON PAPER',
    'ACCESS / LOCKED — 2028–2029',
  ]);
  assert.equal(focus.player, 'none', 'a locked print offers no preview');
  assert.equal(focus.packs, 0, 'a locked print offers no packages');
  assert.equal(focus.behind, true, 'the collection stays laid out behind the sheet');
  assert.equal(focus.visibility, 'hidden');
  assert.equal(focus.zooming, true, 'the cover zooms from the gallery tile');
  assert(focus.artBox > cover.width, 'the focused artwork is larger than its tile');
  assert.equal(focus.headerTop, 0);
  assert(focus.sheetTop > 0, 'the sheet still docks under the pinned header');

  await page.locator('[data-yx-close]').first().click();
  await page.waitForTimeout(60);
  const flight = await page.evaluate(() => ({
    ghost: Boolean(document.querySelector('.yx-ghost')),
    cover: document.querySelector('.yx-ghost img')?.getAttribute('src'),
    visibility: getComputedStyle(document.querySelector('#yx-artwork')).visibility,
    leaving: document.querySelector('#yx-focus').classList.contains('is-leaving'),
    url: location.search,
  }));
  assert.equal(flight.ghost, true, 'closing flies the artwork home instead of cutting');
  assert.match(flight.cover, /assets\/artwork\/pink-study-01\.svg/);
  assert.equal(flight.visibility, 'visible', 'the collection is already back in place for the landing');
  assert.equal(flight.leaving, true);
  assert.match(flight.url, /view=artwork/, 'closing returns to the collection, not the beats grid');

  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden);
  await page.waitForFunction(() => !document.querySelector('.yx-ghost'));
  const landed = await page.evaluate(() => ({
    url: location.search,
    active: document.querySelector('.site-nav__link.is-active')?.textContent.trim() || null,
    homeDisplay: getComputedStyle(document.querySelector('#catalog')).display,
    artDisplay: getComputedStyle(document.querySelector('#yx-artwork')).display,
    scrollY: Math.round(scrollY),
    media: [...document.querySelectorAll('#yx-art-grid .yx-card__media')].map((node) => {
      const rect = node.getBoundingClientRect();
      return [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)];
    }),
    focusedCard: Boolean(document.activeElement && document.activeElement.classList.contains('yx-art-card')),
  }));
  assert.equal(landed.active, null, 'the collection stays open without a top-level category');
  assert.equal(landed.homeDisplay, 'none', 'the beats grid did not replace the collection');
  assert.equal(landed.artDisplay, 'block');
  assert.equal(landed.scrollY, before.scrollY, 'closing never rescrolls the collection');
  assert.deepEqual(landed.media, before.media, 'no artwork tile reflowed during open and close');
  assert.equal(landed.focusedCard, true, 'focus returns to the chosen piece');
  assert(!/artwork=/.test(landed.url), 'closing clears the focused piece');

  await page.locator('[data-yx-view="beats"]').click();
  await page.waitForTimeout(100);
  const beats = await page.evaluate(() => ({
    url: location.search,
    active: document.querySelector('.site-nav__link.is-active').textContent.trim(),
    cards: document.querySelectorAll('#yx-grid .yx-card').length,
    artHidden: document.querySelector('#yx-artwork').hidden,
  }));
  assert.equal(beats.active, 'FREE BEATS');
  assert.equal(beats.cards, 14);
  assert.equal(beats.artHidden, true);
  assert(!/view=artwork/.test(beats.url), 'the menu switches back to the beats archive');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a package opens the real gate, and the preview plays', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  /* The two newest records are scheduled drops (TEXAS TAPE tonight, then
     BEAT 0009), which are still locked at the test clock. Open a live record
     for the gate and player checks. */
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);

  await page.locator('[data-yx-play]').click();
  await page.waitForFunction(() => {
    const audio = document.querySelector('[data-yx-audio]');
    return audio && !audio.paused && audio.currentTime > 0.2;
  }, null, { timeout: 10000 });
  const audio = await page.evaluate(() => ({
    playing: !document.querySelector('[data-yx-audio]').paused,
    label: document.querySelector('[data-yx-play]').getAttribute('aria-label'),
    time: document.querySelector('[data-yx-time]').textContent,
    pitch: document.querySelectorAll('[data-deck-pitch], [data-pitch], .room-deck__pitch').length,
  }));
  assert.equal(audio.playing, true, 'the focused record streams');
  assert.equal(audio.label, 'Pause preview', 'the control reflects playback');
  assert.match(audio.time, /^\d+:\d\d \/ \d+:\d\d$/, 'the timeline is live');
  assert.equal(audio.pitch, 0, 'there is no pitch control anywhere in the archive');

  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.gate-panel');
  await page.waitForFunction(() => document.querySelector('[data-gate-host].is-open'));
  const gate = await page.evaluate(() => {
    const panel = document.querySelector('.gate-panel');
    const host = document.querySelector('#yx-focus [data-gate-host].is-open');
    const row = host && host.closest('[data-yx-pack-row]');
    return {
      /* The panel lives in the chosen row's own slot, not in a slot under the
         package list. */
      inRow: !!(row && row.classList.contains('is-selected')),
      rowHost: !!(row && row.querySelector('[data-gate-host]') === host),
      email: document.querySelector('#gate-email').value,
      hasOptin: Boolean(document.querySelector('#gate-optin')),
      /* The gate is part of the sheet, not a window over it: no backdrop, no
         dialog role, no fixed overlay, no page lock. */
      insideFocus: host.contains(panel),
      backdrops: document.querySelectorAll('.gate-panel__backdrop, .gate-panel__backdrop--static').length,
      dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
      fixedPanels: [...document.querySelectorAll('.gate-panel')].filter((el) => getComputedStyle(el).position === 'fixed').length,
      pageLocked: getComputedStyle(document.body).position === 'fixed',
      sheetOverflow: getComputedStyle(document.documentElement).overflowY,
      selected: document.querySelectorAll('.yx-pack.is-selected').length,
      tiers: document.querySelectorAll('[data-package]').length,
    };
  });
  assert.equal(gate.email, '', 'the gate always starts empty');
  assert.equal(gate.hasOptin, false, 'the gate asks for no marketing opt-in');
  assert(gate.tiers >= 0, 'the gate renders');
  assert.equal(gate.insideFocus, true, 'the gate expands inside the focus sheet, not over it');
  assert.equal(gate.inRow, true, 'the gate expands in the exact package row that was chosen');
  assert.equal(gate.rowHost, true, 'the chosen row owns the slot the form grows in');
  assert.equal(gate.backdrops, 0, 'there is no backdrop any more');
  assert.equal(gate.dialogs, 0, 'no modal dialog is opened for a package');
  assert.equal(gate.fixedPanels, 0, 'the gate is never a fixed overlay');
  assert.equal(gate.pageLocked, false, 'the page keeps scrolling around the inline gate');
  assert.equal(gate.sheetOverflow, 'visible', 'nothing locks the page while a gate is open');
  assert.equal(gate.selected, 1, 'the chosen package row reads as the one that unfolded');

  /* The email step hands the SAME slot to the license stage — still inline. */
  await page.locator('#gate-email').fill('inline-buyer@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');
  const sign = await page.evaluate(() => ({
    inSheet: !!(document.querySelector('.yx-pack.is-selected [data-gate-host] .gate-panel__card--sign')),
    terms: document.querySelectorAll('.sign-terms').length,
    name: document.querySelectorAll('#sign-name').length,
    pad: document.querySelectorAll('.sign-pad__canvas').length,
    modal: document.querySelectorAll('.gate-panel[style*="position: fixed"]').length,
  }));
  assert.equal(sign.inSheet, true, 'the license terms, the name field and the pad render in the sheet');
  assert.equal(sign.terms, 1, 'the terms scroll is inline');
  assert.equal(sign.name, 1, 'the typed-name field is inline');
  assert.equal(sign.pad, 1, 'the signature pad is inline');
  assert.equal(sign.modal, 0, 'nothing is pinned over the page');

  await page.locator('.yx-pack.is-selected [data-gate-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.gate-panel'));
  const closed = await page.evaluate(() => ({
    hostHidden: [...document.querySelectorAll('#yx-focus [data-gate-host]')].every((host) => host.hidden),
    selected: document.querySelectorAll('.yx-pack.is-selected').length,
    open: document.documentElement.classList.contains('gate-open'),
  }));
  assert.equal(closed.hostHidden, true, 'cancelling collapses the slot');
  assert.equal(closed.selected, 0, 'the package list returns to rest');
  assert.equal(closed.open, false, 'the gate state is cleared');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('signing in the sheet unlocks the files in the same row, with no redirect', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  /* The one POST the flow makes. Kept off the network so the run never touches
     the live form; the files must appear whether or not it answers. */
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('inline-flow@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  /* Entering REVIEW & SIGN brings the form and its action row into clear view
     on its own — the visitor never has to hunt for the pad or SIGN & UNLOCK —
     and the pad is labelled as the box where they sign to agree. */
  await page.waitForTimeout(800);
  const signView = await page.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    return {
      label: (document.querySelector('.sign-sheet__label') || {}).textContent || '',
      prompt: (document.querySelector('.sign-pad__prompt') || {}).textContent || '',
      name: box(document.querySelector('#sign-name')),
      pad: box(document.querySelector('.sign-pad__canvas')),
      actions: box(document.querySelector('.gate-panel__card--sign .gate-panel__actions')),
      viewport: window.innerHeight,
    };
  });
  assert.match(signView.label, /SIGN IN THE BOX TO AGREE/, 'the pad is labelled as the box to sign in');
  assert.equal(signView.prompt, 'SIGN HERE', 'an empty pad prompts the visitor to sign');
  for (const part of ['name', 'pad', 'actions']) {
    assert(signView[part].top >= 0 && signView[part].bottom <= signView.viewport + 2,
      `${part} is scrolled into clear view on entering the sign stage`);
  }

  /* The whole REVIEW & SIGN stage is in that same row: the terms pane, the full
     name and the pad, with nothing pinned over the page. */
  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => {
    const terms = document.querySelector('.sign-terms');
    terms.scrollTop = terms.scrollHeight;
  });
  await page.waitForTimeout(150);
  /* Draw through real pointer events dispatched on the canvas. Coordinates are
     recomputed from the live rect on every event, so a reflow mid-stroke (the
     hint line changing as the drawing registers) cannot move the pen off the
     pad. */
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({
      clientX: rect.left + rect.width * fx,
      clientY: rect.top + rect.height * fy,
    });
    const fire = (type, fx, fy, extra = {}) => {
      const p = at(fx, fy);
      const ev = new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
        ...extra,
      });
      canvas.dispatchEvent(ev);
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) {
      fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    }
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(14 / 2) * 0.2);
  });
  /* The first stroke hides the pad's empty-state prompt — the ink is never read
     through a label. */
  await page.waitForTimeout(250);
  const padState = await page.evaluate(() => ({
    inked: document.querySelector('[data-sign-pad]').classList.contains('has-ink'),
    promptOpacity: getComputedStyle(document.querySelector('.sign-pad__prompt')).opacity,
  }));
  assert.equal(padState.inked, true, 'the signed pad leaves its empty state');
  assert.equal(padState.promptOpacity, '0', 'the SIGN HERE prompt clears once the pad is inked');

  /* Re-pin the terms pane at the bottom after the stroke reflowed the card,
     so `termsRead` stays true no matter what the hint line did to the height. */
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  const before = page.url();
  await page.locator('[data-sign-submit]').click();

  /* The flow never leaves the record: the same row turns into the files shelf,
     with the serial and the license beside it. */
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });
  const unlocked = await page.evaluate(() => {
    const host = document.querySelector('.yx-pack.is-selected [data-gate-host]');
    const panel = document.querySelector('.gate-panel__card--files');
    const first = document.querySelector('[data-gate-file="0"]');
    return {
      inRow: !!(host && host.contains(panel)),
      rowSelected: document.querySelectorAll('.yx-pack.is-selected').length,
      sheetOpen: !document.querySelector('#yx-focus').hidden,
      files: document.querySelectorAll('[data-gate-file]').length,
      serial: (document.querySelector('.gate-serial__id') || {}).textContent || '',
      pdf: document.querySelectorAll('[data-gate-license]').length,
      fileName: first ? first.querySelector('.gate-file__name').textContent : '',
      fixed: [...document.querySelectorAll('.gate-panel')].filter((el) => getComputedStyle(el).position === 'fixed').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  assert.equal(page.url(), before, 'the flow never navigates away from the record');
  assert.equal(unlocked.sheetOpen, true, 'the focused record is still on screen after the signature');
  assert.equal(unlocked.inRow, true, 'the files open inside the package row that was signed');
  assert.equal(unlocked.rowSelected, 1, 'the row stays the selected one');
  assert(unlocked.files >= 1, 'the unlocked files are listed inline');
  assert.match(unlocked.serial, /^kyrolll-\d{4}-/, 'the license serial is shown inline');
  assert.equal(unlocked.pdf, 1, 'the license PDF is offered inline');
  assert.match(unlocked.fileName, /^kyrolll - /, 'the file carries its studio name');
  assert.equal(unlocked.fixed, 0, 'the files are never a fixed overlay');
  assert.equal(unlocked.overflow, 0, 'the inline shelf never scrolls sideways');

  /* CLOSE collapses the row's slot; because this was the completed exclusive
     flow, the record itself is released in the same transition — the files were
     the last step, so the archive comes back with the retired tile stamped. */
  await page.locator('.yx-pack.is-selected [data-gate-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.gate-panel'));
  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden, null, { timeout: 15000 });
  const closed = await page.evaluate(() => ({
    panels: document.querySelectorAll('.gate-panel').length,
    selected: document.querySelectorAll('.yx-pack.is-selected').length,
    open: document.documentElement.classList.contains('gate-open'),
    search: location.search,
    stamped: !!document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__stamp'),
  }));
  assert.equal(closed.panels, 0, 'closing the files removes the panel');
  assert.equal(closed.selected, 0, 'the package list returns to rest');
  assert.equal(closed.open, false, 'the gate state is cleared');
  assert(!/[?&]focus=/.test(closed.search), 'the finished claim leaves the record');
  assert.equal(closed.stamped, true, 'the retired tile carries its stamp');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a claimed record\'s files shelf closes itself, leaves the record and repaints it as owned', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('auto-close@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => { const terms = document.querySelector('.sign-terms'); terms.scrollTop = terms.scrollHeight; });
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({ clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy });
    const fire = (type, fx, fy) => {
      const p = at(fx, fy);
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
      }));
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(7) * 0.2);
  });
  await page.evaluate(() => { const terms = document.querySelector('.sign-terms'); terms.scrollTop = terms.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  await page.locator('[data-sign-submit]').click();

  /* The claim lands, the shelf opens, and the shelf is only a confirmation: it
     closes on its own (after the idle window) and, because the exclusive flow is
     finished, the record it was opened from leaves too. Nothing is left open —
     the archive returns with the retired tile already stamped. */
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });
  const claimed = await page.evaluate((id) => window.KYROlll_HELPERS.isExclusiveLocked(id), 'white-night');
  assert.equal(claimed, true, 'the signature claims the exclusive record');
  await page.waitForFunction(() => !document.querySelector('.gate-panel'), null, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden, null, { timeout: 15000 });

  const settled = await page.evaluate(() => {
    const tile = document.querySelector('[data-yx-beat="white-night"]');
    return {
      open: document.documentElement.classList.contains('gate-open'),
      panels: document.querySelectorAll('.gate-panel').length,
      selected: document.querySelectorAll('.yx-pack.is-selected').length,
      sheetOpen: !document.querySelector('#yx-focus').hidden,
      homeBehind: document.querySelector('.yx-home').classList.contains('is-behind'),
      search: location.search,
      locked: tile.classList.contains('is-locked'),
      stamp: (tile.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
      kicker: (tile.querySelector('.yx-card__stamp .yx-stamp__kicker') || {}).textContent || '',
    };
  });
  assert.equal(settled.open, false, 'the shelf clears the gate state when it closes itself');
  assert.equal(settled.panels, 0, 'no files panel survives the flow');
  assert.equal(settled.selected, 0, 'no package row is left selected');
  assert.equal(settled.sheetOpen, false, 'the finished claim leaves the record — nothing stays open');
  assert.equal(settled.homeBehind, false, 'the archive is handed back in place');
  assert(!/[?&]focus=/.test(settled.search), 'the closed record is dropped from the URL');
  assert.equal(settled.locked, true, 'the retired tile is stamped in the archive');
  assert.equal(settled.stamp, 'OWNED // YOURS', 'the buyer\'s tile wears the private-master stamp');
  assert.equal(settled.kicker, 'PRIVATE MASTER');

  /* The buyer still keeps their files: re-entering the retired record carries
     the YOUR FILES row, which reopens the same shelf without a gate. */
  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.waitForSelector('#yx-focus [data-yx-owned-files]', { timeout: 15000 });
  const owned = await page.evaluate(() => ({
    status: (document.querySelector('.yx-focus__status .yx-stamp__line') || {}).textContent || '',
    rows: document.querySelectorAll('[data-yx-pack]').length,
    yourFiles: (document.querySelector('[data-yx-owned-files] .yx-pack__name') || {}).textContent || '',
  }));
  assert.match(owned.status, /OWNED/, 'the focused record wears the buyer\'s own stamp');
  assert.equal(owned.rows, 0, 'the retired record offers no package rows');
  assert.equal(owned.yourFiles, 'YOUR FILES', 'the buyer\'s files stay one tap away');

  /* The owned shelf is a re-open, not a claim: CLOSE collapses it and leaves
     the record focused exactly where the buyer was. */
  await page.locator('[data-yx-owned-files]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });
  await page.locator('.yx-pack.is-selected [data-gate-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.gate-panel'));
  const reopened = await page.evaluate(() => ({
    sheetOpen: !document.querySelector('#yx-focus').hidden,
    selected: document.querySelectorAll('.yx-pack.is-selected').length,
    hostHidden: [...document.querySelectorAll('#yx-focus [data-gate-host]')].every((host) => host.hidden),
  }));
  assert.equal(reopened.sheetOpen, true, 'an owned re-open keeps the record focused');
  assert.equal(reopened.selected, 0, 'the owned row returns to rest');
  assert.equal(reopened.hostHidden, true, 'the owned shelf slot is collapsed');

  /* The claim is durable: a reload lands on the stamped archive and the
     buyer's own record still opens with YOUR FILES and no package gate. */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-focus [data-yx-owned-files]', { timeout: 15000 });
  const reloaded = await page.evaluate((id) => {
    const tile = document.querySelector(`[data-yx-beat="${id}"]`);
    return {
      locked: !!tile && tile.classList.contains('is-locked'),
      stamp: (tile && tile.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
      ownedRow: !!document.querySelector('#yx-focus [data-yx-owned-files]'),
      packages: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
    };
  }, 'white-night');
  assert.equal(reloaded.locked, true, 'the claim survives the reload');
  assert.equal(reloaded.stamp, 'OWNED // YOURS', 'the buyer keeps their ownership stamp');
  assert.equal(reloaded.ownedRow, true, 'the buyer keeps their files row on a cold load');
  assert.equal(reloaded.packages, 0, 'no package gate reopens on a claimed record');

  /* A clean home load is the archive, never a relic of an earlier flow. */
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  const clean = await page.evaluate(() => ({
    sheetHidden: document.querySelector('#yx-focus').hidden,
    homeBehind: document.querySelector('.yx-home').classList.contains('is-behind'),
    panels: document.querySelectorAll('.gate-panel').length,
    open: document.documentElement.classList.contains('gate-open'),
  }));
  assert.equal(clean.sheetHidden, true, 'a fresh load starts on the archive');
  assert.equal(clean.homeBehind, false, 'the archive is in front');
  assert.equal(clean.panels, 0, 'no panel survives a reload');
  assert.equal(clean.open, false, 'no gate state survives a reload');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('GREEN FLESH claims, closes and locks exactly like every other beat', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  await page.locator('#yx-grid [data-yx-beat="a4acc928-410a-4200-8463-13bd9258058d"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('green-flesh@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({ clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy });
    const fire = (type, fx, fy) => {
      const p = at(fx, fy);
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
      }));
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(7) * 0.2);
  });
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  const before = page.url();
  await page.locator('[data-sign-submit]').click();

  const GREEN_ID = 'a4acc928-410a-4200-8463-13bd9258058d';
  const GREEN_TILE = `#yx-grid [data-yx-beat="${GREEN_ID}"]`;

  /* A launch-day test beat is not exempt from the register: signing for its
     exclusive license hands over the files and records the claim at once. */
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });
  const unlocked = await page.evaluate((beatId) => ({
    files: document.querySelectorAll('[data-gate-file]').length,
    pdf: document.querySelectorAll('[data-gate-license]').length,
    serial: (document.querySelector('.gate-serial__id') || {}).textContent || '',
    sheetOpen: !document.querySelector('#yx-focus').hidden,
    locked: window.KYROlll_HELPERS.isExclusiveLocked(beatId),
    owned: window.KYROlll_HELPERS.isExclusiveOwned(beatId),
  }), GREEN_ID);
  assert.equal(page.url(), before, 'the beat never bounces out of the flow');
  assert.equal(unlocked.sheetOpen, true, 'the record stays focused after the signature');
  assert(unlocked.files >= 1, 'the beat hands over its files');
  assert.equal(unlocked.pdf, 1, 'the license download is offered');
  assert.match(unlocked.serial, /^kyrolll-\d{4}-/, 'the serial is minted for the beat');
  assert.equal(unlocked.locked, true, 'the claim is recorded the moment the signature lands');
  assert.equal(unlocked.owned, true, 'the claim belongs to this browser');

  /* The shelf is a confirmation, not a destination: CLOSE settles it into the
     same state the idle window would, and the finished claim leaves the record
     with its archive already repainted as owned. */
  await page.locator('.yx-pack.is-selected [data-gate-cancel]').click();
  await page.waitForFunction(() => !document.querySelector('.gate-panel'));
  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden, null, { timeout: 15000 });
  const shelfSettled = await page.evaluate((beatId) => {
    const tile = document.querySelector(`[data-yx-beat="${beatId}"]`);
    return {
      open: document.documentElement.classList.contains('gate-open'),
      sheetOpen: !document.querySelector('#yx-focus').hidden,
      selected: document.querySelectorAll('.yx-pack.is-selected').length,
      panels: document.querySelectorAll('.gate-panel').length,
      search: location.search,
      locked: !!tile && tile.classList.contains('is-locked'),
      stamp: (tile && tile.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
      stored: !!JSON.parse(localStorage.getItem('kyrolll_exclusive_claims') || '{}').claims?.[beatId],
    };
  }, GREEN_ID);
  assert.equal(shelfSettled.open, false, 'closing the shelf clears the gate state');
  assert.equal(shelfSettled.panels, 0, 'no files panel is left behind');
  assert.equal(shelfSettled.sheetOpen, false, 'the finished claim leaves the record — nothing stays open');
  assert.equal(shelfSettled.selected, 0, 'the package list returns to rest');
  assert(!/[?&]focus=/.test(shelfSettled.search), 'the closed record is dropped from the URL');
  assert.equal(shelfSettled.locked, true, 'the beat is repainted as claimed, like every other beat');
  assert.equal(shelfSettled.stamp, 'OWNED // YOURS', 'the buyer\'s tile wears the private-master stamp');
  assert.equal(shelfSettled.stored, true, 'the claim is recorded durably');

  /* The retired record refuses a second claim even when the API is called
     directly: no gate, no second license, no state to re-enter. */
  await page.evaluate((beatId) => window.KYROlll_DOWNLOADS.start(beatId, 'exclusive', { inline: true }), GREEN_ID);
  await page.waitForTimeout(250);
  const reClaim = await page.evaluate(() => ({
    panels: document.querySelectorAll('.gate-panel').length,
    open: document.documentElement.classList.contains('gate-open'),
  }));
  assert.equal(reClaim.panels, 0, 'a retired beat opens no second gate');
  assert.equal(reClaim.open, false, 'a retired beat leaves the gate state clear');

  /* The lock survives a reload, and the buyer keeps their files row while the
     package list stays gone. */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector(GREEN_TILE);
  const reloaded = await page.evaluate((beatId) => {
    const tile = document.querySelector(`[data-yx-beat="${beatId}"]`);
    return {
      locked: !!tile && tile.classList.contains('is-locked'),
      stamp: (tile && tile.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
    };
  }, GREEN_ID);
  assert.equal(reloaded.locked, true, 'the claim survives the reload');
  assert.equal(reloaded.stamp, 'OWNED // YOURS', 'the buyer keeps their ownership stamp');
  await page.locator(GREEN_TILE).click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.waitForSelector('#yx-focus [data-yx-owned-files]', { timeout: 15000 });
  assert.equal(await page.locator('#yx-focus [data-yx-pack]').count(), 0,
    'no package gate reopens on the claimed record');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a gate that loses the claim to a faster device is refused and repainted as sold out', async () => {
  const { context, page, errors } = await openHome({ viewport: { width: 1440, height: 900 } });
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  const FLESH_ID = await page.evaluate(() => window.KYROlll_HELPERS.beatById('flesh').id);
  await page.locator(`#yx-grid [data-yx-beat="${FLESH_ID}"]`).click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('race@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  /* Another device secures the beat while this gate is open. The local register
     learns about it (here through the record itself, in production through the
     bus), and the signature must not issue a second exclusive license. */
  await page.evaluate((beatId) => window.KYROlll_HELPERS.lockExclusive(beatId, { ownerId: 'buyer-other' }), FLESH_ID);

  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({ clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy });
    const fire = (type, fx, fy) => {
      const p = at(fx, fy);
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
      }));
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(7) * 0.2);
  });
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  await page.locator('[data-sign-submit]').click();

  /* Nothing is handed over: no files shelf, no license, no second claim. The
     record stays open on its sold-out state. */
  await page.waitForFunction(() => !document.querySelector('.gate-panel'), null, { timeout: 15000 });
  const refused = await page.evaluate((beatId) => ({
    files: document.querySelectorAll('.gate-panel__card--files').length,
    panels: document.querySelectorAll('.gate-panel').length,
    open: document.documentElement.classList.contains('gate-open'),
    owned: window.KYROlll_HELPERS.isExclusiveOwned(beatId),
    locked: window.KYROlll_HELPERS.isExclusiveLocked(beatId),
    packages: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
  }), FLESH_ID);
  assert.equal(refused.files, 0, 'a lost claim never reaches the files view');
  assert.equal(refused.panels, 0, 'the refused gate collapses instead of lingering');
  assert.equal(refused.open, false, 'the refused gate leaves no open state');
  assert.equal(refused.owned, false, 'the later signer never owns the beat');
  assert.equal(refused.locked, true, 'the earlier claim stays the only one');
  await page.waitForFunction(() => document.querySelectorAll('#yx-focus [data-yx-pack]').length === 0,
    null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => document.querySelectorAll('#yx-focus [data-yx-pack]').length), 0,
    'the record repaints as retired, with no package gate to try again');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a claim started from a ?focus= deep link closes back to the stamped archive', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  await page.goto(`${homeUrl}&focus=adll`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.locator('[data-yx-pack]').first().click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('deep-link@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({ clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy });
    const fire = (type, fx, fy) => {
      const p = at(fx, fy);
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
      }));
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(7) * 0.2);
  });
  await page.evaluate(() => { const t = document.querySelector('.sign-terms'); t.scrollTop = t.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  await page.locator('[data-sign-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });

  /* CLOSE ends the visit: the deep-linked record, its row and its shelf all
     leave together, and the archive comes back on a clean URL. */
  await page.locator('.yx-pack.is-selected [data-gate-cancel]').click();
  await page.waitForFunction(() => document.querySelector('#yx-focus').hidden, null, { timeout: 15000 });
  const closed = await page.evaluate(() => {
    const tile = document.querySelector('#yx-grid [data-yx-beat="adll"]');
    return {
      search: location.search,
      panels: document.querySelectorAll('.gate-panel').length,
      open: document.documentElement.classList.contains('gate-open'),
      selected: document.querySelectorAll('.yx-pack.is-selected').length,
      locked: !!tile && tile.classList.contains('is-locked'),
      stamp: (tile && tile.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
      homeBehind: document.querySelector('.yx-home').classList.contains('is-behind'),
    };
  });
  assert.match(closed.search, /[?&]now=/, 'the archive keeps its own query');
  assert(!/[?&]focus=/.test(closed.search), 'the deep-linked record is dropped from the URL');
  assert.equal(closed.panels, 0, 'no files panel survives');
  assert.equal(closed.open, false, 'no gate state survives');
  assert.equal(closed.selected, 0, 'no row is left selected');
  assert.equal(closed.homeBehind, false, 'the archive is front and centre again');
  assert.equal(closed.locked, true, 'the claimed deep-linked record is retired in the grid');
  assert.equal(closed.stamp, 'OWNED // YOURS', 'and it belongs to this browser');

  /* A fresh direct link to the retired record is the buyer's own archive: the
     OWNED stamp and YOUR FILES, never a package gate. */
  await page.goto(`${homeUrl}&focus=adll`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-focus [data-yx-owned-files]', { timeout: 15000 });
  const revisit = await page.evaluate(() => ({
    status: (document.querySelector('.yx-focus__status .yx-stamp__line') || {}).textContent || '',
    row: (document.querySelector('[data-yx-owned-files] .yx-pack__name') || {}).textContent || '',
    packages: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
    triggers: document.querySelectorAll('#yx-focus [data-download-trigger]').length,
  }));
  assert.equal(revisit.status, 'OWNED // YOURS', 'the buyer still owns the record after a reload');
  assert.equal(revisit.row, 'YOUR FILES', 'the files row is the record\'s only acquisition control');
  assert.equal(revisit.packages, 0, 'a claimed record offers no package gate');
  assert.equal(revisit.triggers, 0, 'and no download trigger');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('a claimed record keeps its cover vivid and wears the locked stamp', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  /* Seed a claim by another buyer into the same register the store reads, then
     reload so the record is retired on the way in. */
  const claimedId = await page.evaluate(async () => {
    const seed = await (await fetch('data/exclusive-claims.json')).json();
    const beat = window.KYROlll_CATALOG[0];
    localStorage.setItem('kyrolll_exclusive_claims', JSON.stringify({
      version: 2,
      generation: seed.generation,
      buyerId: 'test-buyer',
      claims: {
        [beat.id]: { at: new Date().toISOString(), ownerId: 'another-buyer', msgId: 'test-claim', nonce: 'n1' },
      },
      outbox: [],
    }));
    return beat.id;
  });
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  const claimed = await page.evaluate((id) => {
    const card = document.querySelector(`[data-yx-beat="${id}"]`);
    const img = card.querySelector('.yx-card__media img');
    const style = getComputedStyle(img);
    return {
      locked: card.classList.contains('is-locked'),
      filter: style.filter,
      opacity: style.opacity,
      stamp: (card.querySelector('.yx-card__stamp .yx-stamp__line') || {}).textContent || '',
      stampKicker: (card.querySelector('.yx-card__stamp .yx-stamp__kicker') || {}).textContent || '',
      stampOverArt: !!card.querySelector('.yx-card__media .yx-card__stamp'),
      flag: card.querySelectorAll('.yx-card__flag').length,
    };
  }, claimedId);
  assert.equal(claimed.locked, true, 'the claimed record is marked as retired');
  assert.equal(claimed.filter, 'none', 'the claimed cover keeps its colour — no grayscale filter');
  assert.equal(claimed.opacity, '1', 'the claimed cover keeps full contrast');
  assert.equal(claimed.stampOverArt, true, 'the stamp is painted over the cover, not instead of it');
  assert.equal(claimed.stamp, 'CLAIMED // SOLD OUT', 'another buyer sees the public sold-out stamp');
  assert.equal(claimed.stampKicker, 'EXCLUSIVE RIGHTS', 'the stamp names the retired rights');
  assert.equal(claimed.flag, 0, 'no dim grey flag row is used for a claimed record');

  /* The focused view of the same record wears the same stamp. */
  await page.locator(`[data-yx-beat="${claimedId}"]`).click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const focus = await page.evaluate(() => ({
    artFilter: getComputedStyle(document.querySelector('[data-yx-focus-art]')).filter,
    status: (document.querySelector('.yx-focus__status .yx-stamp__line') || {}).textContent || '',
    packs: document.querySelectorAll('[data-yx-pack]').length,
    stampOverStatus: !!document.querySelector('.yx-focus__status .yx-stamp'),
  }));
  assert.equal(focus.artFilter, 'none', 'the focused cover is vivid too');
  assert.equal(focus.status, 'CLAIMED // SOLD OUT', 'the focus view wears the locked stamp');
  assert.equal(focus.stampOverStatus, true, 'the focus stamp is the same plate as the tile');
  assert.equal(focus.packs, 0, 'a retired record offers no package rows');
  await context.close();
});

test('focus deep links work and a beat link folds into the focus view', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/?now=${encodeURIComponent(NOW)}&focus=gunna-type`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const focus = document.querySelector('#yx-focus');
    return focus && !focus.hidden;
  });
  const deep = await page.evaluate(() => ({
    title: document.querySelector('[data-yx-focus-title]').textContent,
    home: document.querySelector('.yx-home').classList.contains('is-behind'),
    search: location.search,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'),
  }));
  assert.equal(deep.title, 'VVS MOTION', 'a focus link lands on its record');
  assert.equal(deep.home, true, 'the archive is out of the way');
  assert.match(deep.canonical, /\?focus=gunna-type$/, 'the canonical is the current focus URL');
  assert.match(deep.robots, /^index, follow/, 'a direct focus link stays indexable');
  assert.doesNotMatch(deep.search, /[?&]beat=/, 'a direct focus link carries no legacy beat parameter');

  await page.goto(`${base}/?now=${encodeURIComponent(NOW)}&focus=not-a-follower`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const numbered = await page.evaluate(() => {
    const type = document.querySelector('[data-yx-focus-type]');
    return {
      title: document.querySelector('[data-yx-focus-title]')?.textContent.trim(),
      type: type?.textContent || '',
      typeHidden: !!type?.hidden,
      typeDisplay: type ? getComputedStyle(type).display : '',
      pageTitle: document.title,
    };
  });
  assert.equal(numbered.title, 'NOT A FOLLOWER.', 'the scheduled record opens in focus by slug');
  assert.equal(numbered.type, '', 'the redundant BEAT 14 subtitle is empty in focus');
  assert.equal(numbered.typeHidden, true, 'the empty subtitle line is hidden');
  assert.equal(numbered.typeDisplay, 'none', 'no blank subtitle row remains under the title');
  assert.doesNotMatch(numbered.pageTitle, /BEAT 14/, 'the focus head copy carries no redundant BEAT 14');

  await page.goto(`${base}/?beat=white-night`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const beat = await page.evaluate(() => ({
    homeDisplay: getComputedStyle(document.querySelector('.yx-home')).display,
    behind: document.querySelector('.yx-home').classList.contains('is-behind'),
    detail: document.querySelectorAll('.beat-detail').length,
    beatPage: document.documentElement.classList.contains('beat-page'),
    title: document.querySelector('[data-yx-focus-title]')?.textContent.trim(),
    search: location.search,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'),
    canvas: document.querySelectorAll('canvas').length,
    header: !!document.querySelector('.site-header'),
    flower: !!document.querySelector('.site-header__flower img'),
  }));
  assert.notEqual(beat.homeDisplay, 'none', 'the current archive stays laid out behind the sheet');
  assert.equal(beat.behind, true, 'the archive is visually behind the focused record');
  assert.equal(beat.detail, 0, 'the retired beat detail card is gone');
  assert.equal(beat.beatPage, false, 'the legacy beat page class is never applied');
  assert.match(beat.title, /WHITE NIGHT/, 'the legacy link opens the requested record');
  assert.match(beat.search, /focus=white-night/, 'the legacy URL is replaced with the focus URL');
  assert.doesNotMatch(beat.search, /[?&]beat=/, 'the legacy beat parameter is removed from the address');
  assert.equal(beat.canonical, 'https://www.kyrolll.store/?focus=white-night', 'the legacy link canonicalises to the focus URL');
  assert.equal(beat.robots, 'noindex, follow', 'the legacy link stays noindex, follow');
  assert.equal(beat.canvas, 0, 'the falling-petal canvas is gone from every route');
  assert.equal(beat.header, true, 'the category menu remains available');
  assert.equal(beat.flower, true, 'the spinning flower persists across the whole site');

  await page.goto(`${base}/?beat=no-such-beat`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => location.pathname === '/' && !/[?&]beat=/.test(location.search));
  await page.waitForSelector('#yx-grid .yx-card');
  const missing = await page.evaluate(() => ({
    search: location.search,
    focusHidden: document.querySelector('#yx-focus').hidden,
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
  }));
  assert.equal(missing.search, '', 'an unknown legacy beat link falls back to the archive root');
  assert.equal(missing.focusHidden, true, 'no focus sheet opens for an unknown beat');
  assert.equal(missing.robots, 'noindex, follow', 'the unknown legacy entry stays noindex, follow');
  assert.equal(missing.canonical, 'https://www.kyrolll.store/', 'the unknown legacy entry canonicalises to the archive root');
  await context.close();
});

test('a phone fits the grid and the focused packages without sideways scroll', async () => {
  const { context, page } = await openHome({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await page.evaluate(() => ({
    columns: getComputedStyle(document.querySelector('#yx-grid')).gridTemplateColumns.split(' ').length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    nav: document.querySelector('.site-nav').getBoundingClientRect(),
    card: Math.round(document.querySelector('.yx-card').getBoundingClientRect().width),
    dock: (() => {
      const header = document.querySelector('.site-header').getBoundingClientRect();
      const home = document.querySelector('#catalog');
      const head = home.querySelector('.yx-home__head').getBoundingClientRect();
      return {
        height: Math.round(header.height),
        padTop: Math.round(parseFloat(getComputedStyle(home).paddingTop)),
        firstInk: Math.round(head.top),
      };
    })(),
  }));
  assert.equal(phone.columns, 2, 'phones get two compact columns');
  assert.equal(phone.overflow, 0, 'the archive never scrolls sideways on a phone');
  assert(phone.nav.left >= 0 && phone.nav.right <= 390, 'the category menu stays on screen');
  assert(phone.card > 150 && phone.card < 200, 'the covers stay compact on a phone');
  assert.equal(phone.dock.padTop, phone.dock.height, 'the two-row phone bar is offset by its own measured height');
  assert.equal(phone.dock.firstInk, phone.dock.height, 'the phone catalog docks flush under the bar');

  await page.locator('#yx-grid [data-yx-beat="white-night"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const focus = await page.evaluate(() => {
    const card = document.querySelector('.yx-focus__card').getBoundingClientRect();
    const pack = document.querySelector('.yx-pack').getBoundingClientRect();
    return {
      card: { left: Math.round(card.left), right: Math.round(card.right) },
      packRight: Math.round(pack.right),
      packs: document.querySelectorAll('[data-yx-pack]').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      closeVisible: document.querySelector('[data-yx-close]').getBoundingClientRect().height > 0,
    };
  });
  assert(focus.card.left >= 0 && focus.card.right <= 390, 'the focused card fits the phone');
  assert(focus.packRight <= 390, 'the package row fits the phone');
  assert.equal(focus.packs, 1, 'the single exclusive license is offered');
  assert.equal(focus.overflow, 0, 'the focused view never scrolls sideways');
  assert.equal(focus.closeVisible, true, 'ALL BEATS is reachable');

  // The phone sheet keeps the grid tile's square cover: one uniform zoom in,
  // one uniform flight home, no wide letterbox frame in between.
  const phoneArt = await page.evaluate(() => {
    const art = document.querySelector('.yx-focus__art').getBoundingClientRect();
    const img = document.querySelector('.yx-focus__art img');
    return {
      width: Math.round(art.width),
      height: Math.round(art.height),
      fit: getComputedStyle(img).objectFit,
      card: Math.round(document.querySelector('.yx-focus__card').getBoundingClientRect().width),
    };
  });
  assert(Math.abs(phoneArt.width - phoneArt.height) <= 1,
    'the phone sheet keeps the catalog tile\'s square cover');
  assert.equal(phoneArt.fit, 'cover', 'the phone cover fills its square frame instead of letterboxing');
  assert(phoneArt.width < phoneArt.card, 'the phone cover is a capped square, not a full-width slab');

  const phoneScroll = await page.evaluate(() => Math.round(scrollY));
  await page.evaluate(() => {
    window.__phoneFlight = [];
    let seen = false;
    const tile = document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media');
    const tick = () => {
      const ghost = document.querySelector('.yx-ghost');
      if (!ghost) {
        if (!seen) requestAnimationFrame(tick);
        return;
      }
      seen = true;
      const g = ghost.getBoundingClientRect();
      const t = tile.getBoundingClientRect();
      window.__phoneFlight.push({
        dx: g.left - t.left, dy: g.top - t.top,
        dw: g.width - t.width, dh: g.height - t.height,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator('[data-yx-close]').first().click();
  await page.waitForFunction(() => !document.querySelector('.yx-ghost'));
  const phoneBack = await page.evaluate(() => {
    const samples = window.__phoneFlight;
    return {
      count: samples.length,
      last: samples[samples.length - 1] || null,
      scrollY: Math.round(scrollY),
      hidden: document.querySelector('#yx-focus').hidden,
      ghost: Boolean(document.querySelector('.yx-ghost')),
    };
  });
  assert(phoneBack.count > 5, 'the phone return is a real flight, not a cut');
  assert(phoneBack.last, 'the phone flight produced samples');
  assert(Math.abs(phoneBack.last.dx) <= 1.5 && Math.abs(phoneBack.last.dy) <= 1.5,
    'the phone cover lands exactly on its catalog slot');
  assert(Math.abs(phoneBack.last.dw) <= 1.5 && Math.abs(phoneBack.last.dh) <= 1.5,
    'the phone cover lands at the tile\'s own size');
  assert.equal(phoneBack.scrollY, phoneScroll, 'the phone return keeps the archive scroll');
  assert.equal(phoneBack.hidden, true, 'the phone sheet leaves after the landing');
  assert.equal(phoneBack.ghost, false, 'no stale cover stays on a phone after the return');
  await context.close();
});

test('a cover turns the brand flower on pure black until its art arrives, then fades cleanly', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/assets/white-night.webp*', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  await page.waitForFunction(() => document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media')?.classList.contains('is-loading'));

  const read = () => page.evaluate(() => {
    const media = document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media');
    const img = media.querySelector('img');
    const spinner = media.querySelector('.flower-spinner');
    const flower = spinner && spinner.querySelector('.flower-spinner__flower');
    const box = media.getBoundingClientRect();
    const icon = flower && flower.getBoundingClientRect();
    return {
      loading: media.classList.contains('is-loading'),
      loaded: media.classList.contains('is-loaded'),
      busy: media.getAttribute('aria-busy'),
      spinner: !!spinner,
      plate: spinner && getComputedStyle(spinner).backgroundColor,
      imgOpacity: Number(getComputedStyle(img).opacity),
      animation: flower && getComputedStyle(flower).animationName,
      icon: flower && getComputedStyle(flower).backgroundImage,
      cover: { width: Math.round(box.width), height: Math.round(box.height) },
      centerX: icon && Math.round(icon.left + icon.width / 2 - (box.left + box.width / 2)),
      centerY: icon && Math.round(icon.top + icon.height / 2 - (box.top + box.height / 2)),
      flowerSmall: icon ? icon.width < box.width : null,
    };
  });

  const loading = await read();
  assert.equal(loading.loading, true, 'the cover reports its wait');
  assert.equal(loading.busy, 'true', 'the cover is marked busy to assistive tech');
  assert.equal(loading.spinner, true, 'the brand flower is mounted on the cover');
  assert.equal(loading.plate, 'rgb(0, 0, 0)', 'the indicator sits on a pure black plate');
  assert.equal(loading.imgOpacity, 0, 'the unpainted cover stays hidden beneath the flower');
  assert.equal(loading.animation, 'flowerSpinnerTurn', 'the flower turns while the cover loads');
  assert.match(loading.icon, /kyrolll-logo-original\.png/, 'the indicator is the original flat logo mark');
  assert(loading.centerX >= -1 && loading.centerX <= 1, 'the flower is centred horizontally on the cover');
  assert(loading.centerY >= -1 && loading.centerY <= 1, 'the flower is centred vertically on the cover');
  assert.equal(loading.flowerSmall, true, 'the flower stays a quiet mark, not a full-bleed image');

  release();
  await page.waitForFunction(() => document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media')?.classList.contains('is-loaded'));
  await page.waitForFunction(() => !document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media .flower-spinner'));
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#yx-grid [data-yx-beat="white-night"] .yx-card__media img')).opacity) === 1);
  const settled = await read();
  assert.equal(settled.loading, false, 'the wait clears when the art arrives');
  assert.equal(settled.spinner, false, 'a settled card carries no idle animation');
  assert.equal(settled.imgOpacity, 1, 'the cover is fully painted');
  assert.deepEqual(settled.cover, loading.cover, 'the reserved square never moves: zero layout shift');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the focused cover also waits behind the branded flower on a cold deep link', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/assets/white-night.webp*', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(`${base}/?now=${encodeURIComponent(NOW)}&focus=white-night`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  await page.waitForFunction(() => document.querySelector('.yx-focus__art')?.classList.contains('is-loading'));

  const loading = await page.evaluate(() => {
    const frame = document.querySelector('.yx-focus__art');
    const img = frame.querySelector('img');
    const spinner = frame.querySelector('.flower-spinner');
    const flower = spinner && spinner.querySelector('.flower-spinner__flower');
    return {
      loading: frame.classList.contains('is-loading'),
      spinner: !!spinner,
      plate: spinner && getComputedStyle(spinner).backgroundColor,
      imgOpacity: Number(getComputedStyle(img).opacity),
      animation: flower && getComputedStyle(flower).animationName,
      icon: flower && getComputedStyle(flower).backgroundImage,
    };
  });
  assert.equal(loading.loading, true, 'the focused cover reports its wait too');
  assert.equal(loading.spinner, true, 'the zoom view mounts the same branded indicator');
  assert.equal(loading.plate, 'rgb(0, 0, 0)', 'the focused placeholder is pure black');
  assert.equal(loading.imgOpacity, 0, 'the cold focused cover stays hidden until it is decoded');
  assert.equal(loading.animation, 'flowerSpinnerTurn', 'the focused flower turns while it waits');
  assert.match(loading.icon, /kyrolll-logo-original\.png/, 'the focused indicator is the original flat logo mark');

  release();
  await page.waitForFunction(() => document.querySelector('.yx-focus__art')?.classList.contains('is-loaded'));
  await page.waitForFunction(() => !document.querySelector('.yx-focus__art .flower-spinner'));
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.yx-focus__art img')).opacity) === 1);
  const settled = await page.evaluate(() => ({
    loading: document.querySelector('.yx-focus__art').classList.contains('is-loading'),
    spinner: !!document.querySelector('.yx-focus__art .flower-spinner'),
    imgOpacity: Number(getComputedStyle(document.querySelector('.yx-focus__art img')).opacity),
  }));
  assert.equal(settled.loading, false, 'the focused wait clears when the cover lands');
  assert.equal(settled.spinner, false, 'the focused cover carries no idle indicator');
  assert.equal(settled.imgOpacity, 1, 'the focused cover is fully painted');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('reduced motion holds the flower and skips the zoom', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid .yx-card');
  await page.locator('#yx-grid .yx-card').first().click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);
  const motion = await page.evaluate(() => ({
    flower: getComputedStyle(document.querySelector('.site-header__flower img')).animationName,
    zoom: document.querySelector('#yx-focus').classList.contains('is-zooming'),
    artTransition: getComputedStyle(document.querySelector('.yx-focus__art')).transitionDuration,
    transition: getComputedStyle(document.querySelector('.yx-card')).transitionDuration,
    titleGlitch: getComputedStyle(document.querySelector('.yx-title')).animationName,
    navGlitch: getComputedStyle(document.querySelector('.site-nav__link.is-active')).animationName,
  }));
  assert.equal(motion.flower, 'none', 'the flower holds its pose under reduced motion');
  assert.equal(motion.titleGlitch, 'none', 'the view title holds its clean state under reduced motion');
  assert.equal(motion.navGlitch, 'none', 'the category menu never tears under reduced motion');
  assert.equal(motion.zoom, false, 'the cover does not zoom under reduced motion');
  assert.equal(motion.artTransition, '0s', 'the cover never animates under reduced motion');
  assert.equal(motion.transition, '0s', 'the archive does not fade under reduced motion');
  await context.close();
});

test('the brand keeps its own lettering and the category headers glitch on a slow cycle', async () => {
  const { context, page } = await openHome({ viewport: { width: 1440, height: 900 } });
  const type = await page.evaluate(() => {
    const style = (selector) => getComputedStyle(document.querySelector(selector));
    const brandImg = document.querySelector('.site-brand img');
    const footerImg = document.querySelector('.site-footer__brand img');
    return {
      brandMark: brandImg ? brandImg.getAttribute('src') : null,
      brandText: document.querySelector('.site-brand').textContent.trim(),
      brandMarkHeight: brandImg ? Math.round(brandImg.getBoundingClientRect().height) : 0,
      footerMark: footerImg ? footerImg.getAttribute('src') : null,
      footerText: document.querySelector('.site-footer__brand').textContent.trim(),
      footerMarkHeight: footerImg ? Math.round(footerImg.getBoundingClientRect().height) : 0,
      brandLogos: [...document.querySelectorAll('.brand-logo')].map((el) => ({
        transform: getComputedStyle(el).textTransform,
        flower: el.querySelector('.brand-logo__flower')?.getAttribute('src'),
        wordmark: el.querySelector('.brand-logo__wordmark')?.getAttribute('src'),
      })),
      titleFont: style('.yx-title').fontFamily,
      titleAnimation: style('.yx-title').animationName,
      titleDuration: style('.yx-title').animationDuration,
      navFont: style('.site-nav__link.is-active').fontFamily,
      navAnimation: style('.site-nav__link.is-active').animationName,
    };
  });
  assert.match(type.brandMark, /assets\/kyrolll-wordmark\.png/, 'the header renders the official wordmark graphic');
  assert.equal(type.brandText, '', 'no typeset wordmark is left in the header');
  assert(type.brandMarkHeight >= 10 && type.brandMarkHeight <= 20, 'the header mark stays a small bar signature');
  assert.match(type.footerMark, /assets\/kyrolll-wordmark\.png/, 'the footer wears the same official graphic');
  assert.equal(type.footerText, '', 'no typeset wordmark is left in the footer');
  assert(type.footerMarkHeight >= 12 && type.footerMarkHeight <= 22, 'the footer signature keeps its size');
  assert(type.brandLogos.length >= 4, 'every brand mark renders the real logo component');
  assert(type.brandLogos.every((logo) => /assets\/kyrolll-logo\.png/.test(logo.flower)),
    'every brand mark carries the flower emblem');
  assert(type.brandLogos.every((logo) => /assets\/kyrolll-wordmark\.png/.test(logo.wordmark)),
    'every brand mark carries the official wordmark graphic');
  assert(type.brandLogos.every((logo) => logo.transform === 'none'),
    'the logo keeps the lowercase kyrolll identity');
  assert.match(type.titleFont, /mono/i, 'the category title is set in the code monospace');
  assert.match(type.navFont, /mono/i, 'the category menu is set in the code monospace');
  assert.equal(type.titleAnimation, 'yxGlitchTitle', 'the view title runs the glitch cycle');
  assert.equal(type.navAnimation, 'yxGlitchNav', 'the active category runs the glitch cycle');
  assert.equal(type.titleDuration, '7s', 'the glitch is a slow, quiet cycle');

  // Seek the cycle: the burst frame paints a red/cyan split, and the rest of the
  // cycle is clean — the tear is brief, not a permanent tint.
  const frames = await page.evaluate(() => {
    const title = document.querySelector('.yx-title');
    const animation = title.getAnimations()[0];
    animation.pause();
    animation.currentTime = 0;
    const rest = getComputedStyle(title);
    const restShadow = rest.textShadow;
    const restTransform = rest.transform;
    animation.currentTime = 7000 * 0.72;
    const burst = getComputedStyle(title);
    return { restShadow, restTransform, burstShadow: burst.textShadow, burstTransform: burst.transform };
  });
  assert.equal(frames.restShadow, 'none', 'the header rests clean');
  assert.equal(frames.restTransform, 'matrix(1, 0, 0, 1, 0, 0)', 'the header does not sit displaced between bursts');
  assert.match(frames.burstShadow, /rgba?\(255, 0, 64/, 'the burst paints the red half of the split');
  assert.match(frames.burstShadow, /rgba?\(0, 229, 255/, 'the burst paints the cyan half of the split');
  assert.notEqual(frames.burstTransform, 'none', 'the burst jitters the header horizontally');
  await context.close();
});

test('the TEXAS TAPE gate delivers the audio, its stems and the license, never the cover', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://formspree.io/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '{"ok":true}',
  }));
  /* Just past the drop's 23:00 clock, so the record is live and the packages
     are available without waiting for the real release. */
  const live = '2026-11-23T23:00:01+02:00';
  await page.goto(`${base}/?now=${encodeURIComponent(live)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-grid [data-yx-beat="texas-tape"]');
  await page.locator('#yx-grid [data-yx-beat="texas-tape"]').click();
  await page.waitForFunction(() => !document.querySelector('#yx-focus').hidden);

  const opened = await page.evaluate(() => ({
    title: document.querySelector('.yx-focus__title').textContent,
    art: document.querySelector('.yx-focus__art img').getAttribute('src'),
    packs: document.querySelectorAll('#yx-focus [data-yx-pack]').length,
  }));
  assert.equal(opened.title, 'TEXAS TAPE');
  assert.match(opened.art, /texas-tape\.webp$/, 'the supplied artwork is the record cover');
  assert.equal(opened.packs, 1, 'the live drop carries its exclusive package');

  await page.locator('#yx-focus [data-yx-pack]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel');
  await page.locator('#gate-email').fill('texas-tape@example.com');
  await page.locator('[data-gate-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--sign');

  const terms = await page.evaluate(() => document.querySelector('.sign-terms').innerText.replace(/\s+/g, ' '));
  assert.match(terms, /MANDATORY PRODUCER CREDIT/);
  assert.match(terms, /PROD\. kyrolll/, 'the rendered credit is the brand wordmark');
  assert.doesNotMatch(terms, /PROD\. kyrolll X/, 'the sampled artist is not a co-producer');
  assert.match(terms, /SOURCE RECORD WHITEHEAD BROS - LOVE GOES ON/,
    'the license names the source record as the sample credit');
  assert.match(terms, /IN THE TRACK AND RELEASE CREDITS ON EVERY PLATFORM/,
    'the credit is described as a platform credit, not a title format');

  await page.locator('#sign-name').fill('Jordan Vega');
  await page.evaluate(() => {
    const pane = document.querySelector('.sign-terms');
    pane.scrollTop = pane.scrollHeight;
  });
  await page.evaluate(() => {
    const canvas = document.querySelector('.sign-pad__canvas');
    const rect = canvas.getBoundingClientRect();
    const at = (fx, fy) => ({ clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy });
    const fire = (type, fx, fy) => {
      const p = at(fx, fy);
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType: 'mouse', isPrimary: true,
        clientX: p.clientX, clientY: p.clientY, buttons: type === 'pointerup' ? 0 : 1,
      }));
    };
    fire('pointerdown', 0.16, 0.5);
    for (let i = 0; i <= 14; i += 1) fire('pointermove', 0.16 + i * 0.045, 0.5 + Math.sin(i / 2) * 0.2);
    fire('pointerup', 0.16 + 14 * 0.045, 0.5 + Math.sin(14 / 2) * 0.2);
  });
  await page.evaluate(() => { const pane = document.querySelector('.sign-terms'); pane.scrollTop = pane.scrollHeight; });
  await page.waitForFunction(() => {
    const submit = document.querySelector('[data-sign-submit]');
    return submit && !submit.disabled;
  }, null, { timeout: 15000 });
  await page.locator('[data-sign-submit]').click();
  await page.waitForSelector('.yx-pack.is-selected .gate-panel__card--files', { timeout: 15000 });

  const shelf = await page.evaluate(() => ({
    files: [...document.querySelectorAll('.gate-panel__card--files .gate-file')].map((row) => ({
      label: row.querySelector('.gate-file__label').textContent,
      name: row.querySelector('.gate-file__name').textContent,
    })),
    license: document.querySelectorAll('.gate-panel__card--files [data-gate-license]').length,
    hint: document.querySelector('.gate-panel__card--files .gate-panel__hint').textContent,
    handover: window.KYROlll_HELPERS.deliverablesFor('texas-tape', 'exclusive').map((item) => item.file),
  }));
  assert.equal(shelf.files.length, 3, 'the shelf hands over exactly the audio and stems');
  assert.deepEqual(shelf.files.map((row) => row.label), ['UNTAGGED MP3', 'HIGH-QUALITY WAV', 'TRACKED STEMS']);
  assert.match(shelf.files[0].name, /kyrolll - TEXAS TAPE \(119 BPM - D\)\.mp3$/);
  assert.match(shelf.files[1].name, /kyrolll - TEXAS TAPE \(119 BPM - D\)\.wav$/);
  assert.match(shelf.files[2].name, /kyrolll - TEXAS TAPE \(119 BPM - D\) - TRACKED STEMS\.zip$/);
  assert.equal(shelf.license, 1, 'the PDF license sits beside the files');
  assert.deepEqual(shelf.handover, [
    'assets/previews/love-goes-on.mp3',
    'https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on.wav',
    'https://github.com/KYROllll/KYROlll/releases/download/media-v1/love-goes-on-stems.zip',
  ], 'the delivered paths are the audio, the WAV and the stems archive only');
  shelf.files.forEach((row) => assert.doesNotMatch(row.name, /\.(png|jpe?g|webp|gif|svg)$/i,
    `${row.name} is not the artwork`));
  assert.doesNotMatch(shelf.hint, /ORIGINAL COVER ART INCLUDED/, 'no cover-art hand-over is promised');

  /* The generated license carries the same files, the producer credit and the
     sample credit on its own metadata line, still on one page. */
  const [licenseDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.gate-panel__card--files [data-gate-license]').click(),
  ]);
  const pdf = await fs.readFile(await licenseDownload.path(), 'latin1');
  assert.match(licenseDownload.suggestedFilename(), /^kyrolll - LICENSE - TEXAS TAPE /,
    'the license is named for the beat');
  assert.equal(pdf.slice(0, 5), '%PDF-');
  assert(pdf.includes('(kyrolll) Tj'), 'the certificate prints the producer credit');
  assert.equal(pdf.includes('PROD. kyrolll'), false, 'the credit carries no title prefix');
  assert.equal(pdf.includes('kyrolll X'), false, 'the sampled artist is not a co-producer');
  assert(pdf.includes('SPELLING NOTE: kyrolll IS SPELLED WITH THREE LOWERCASE L \\(lll\\), NOT THREE UPPERCASE I \\(III\\).'),
    'the certificate spells out the three lowercase ells');
  assert(pdf.includes('SAMPLE CREDIT'), 'the certificate labels the sample credit');
  assert(pdf.includes('WHITEHEAD BROS - LOVE GOES ON'), 'the certificate names the source record');
  assert(pdf.includes('PAGE 1 OF 1'), 'the sample line still fits one page');
  assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1, 'the certificate is a single page');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the license stays one page and carries the kyrolll credit, serial and note for every beat type', async () => {
  const page = await browser.newPage({ acceptDownloads: true, reducedMotion: 'reduce', viewport: { width: 1024, height: 900 } });
  const now = '2026-12-10T12:00:00Z';
  const cases = [
    { slug: 'flesh', credit: 'kyrolll', note: 'THE BEAT IS ORIGINAL' },
    { slug: 'no-cap', credit: 'kyrolll X nickzbeatz', note: 'CREDIT THE LOOP' },
    { slug: 'beat-0009', credit: 'kyrolll', note: 'COVER ART LICENSE' },
  ];
  for (const entry of cases) {
    await page.goto(`${base}/download.html?beat=${entry.slug}&package=exclusive&t=test&sign=Jordan%20Vega&now=${encodeURIComponent(now)}`, { waitUntil: 'domcontentloaded' });
    const serial = await page.locator('#license-serial').innerText();
    assert.match(serial, /^kyrolll-\d{4}-/, `${entry.slug}: the id starts with kyrolll`);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-license-pdf]').click(),
    ]);
    const pdf = (await fs.readFile(await download.path())).toString('latin1');
    assert(pdf.includes('PAGE 1 OF 1'), `${entry.slug}: the certificate is one page`);
    assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 1, `${entry.slug}: a single page object`);
    assert(pdf.includes(serial), `${entry.slug}: the page serial is printed in the PDF`);
    assert(pdf.includes(entry.credit), `${entry.slug}: the credit is printed`);
    assert.equal(pdf.includes('PROD. ' + entry.credit), false, `${entry.slug}: the credit has no title prefix`);
    assert(pdf.includes(entry.note), `${entry.slug}: the credit note matches the beat type`);
    assert(pdf.includes('THREE LOWERCASE L \\(lll\\), NOT THREE UPPERCASE I \\(III\\)'),
      `${entry.slug}: the spelling note is printed`);
    /* Clause 2.0 carries the credit on its own heading baseline, right-aligned,
       instead of dropping it onto a separate line below the heading. */
    const headingRun = pdf.split('\n').find((line) => line.includes('(2.0    MANDATORY PRODUCER CREDIT) Tj'));
    assert(headingRun, `${entry.slug}: clause 2.0 carries its heading`);
    const headingBox = headingRun.match(/ ([\d.]+) ([\d.]+) Td \(2\.0/);
    const creditRun = pdf.split('\n').find((line) => line.includes('(' + entry.credit + ') Tj') &&
      new RegExp(' ' + headingBox[2] + ' Td').test(line));
    assert(creditRun, `${entry.slug}: the credit prints beside the clause 2.0 heading, not below it`);
    assert(Number(creditRun.match(/ ([\d.]+) [\d.]+ Td /)[1]) > Number(headingBox[1]),
      `${entry.slug}: the credit sits to the right of the heading`);
    /* The frame is expanded to the page, so the certificate is not a narrow
       strip floating in wide black side margins. */
    const frame = pdf.match(/([\d.]+) [\d.]+ ([\d.]+) [\d.]+ re S/);
    assert(frame && Number(frame[1]) <= 40 && Number(frame[2]) >= 500,
      `${entry.slug}: the certificate frame fills the page`);
  }
  await page.close();
});

test('the entry screen greets the club, then lifts and leaves the store free', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });

  /* The veil is the first paint: emblem, official wordmark graphic, club line. */
  const first = await page.evaluate(() => {
    const screen = document.getElementById('entry-screen');
    const img = screen && screen.querySelector('.entry-screen__flower img');
    const wordmark = screen && screen.querySelector('.entry-screen__wordmark');
    const tagline = screen && screen.querySelector('.entry-screen__tagline');
    return {
      present: !!screen,
      parts: screen ? screen.querySelectorAll('.entry-screen__inner > *').length : 0,
      wordmark: wordmark ? wordmark.getAttribute('src') : null,
      wordmarkTag: wordmark ? wordmark.tagName : null,
      wordmarkAlt: wordmark ? wordmark.getAttribute('alt') : null,
      wordmarkWidth: wordmark ? Math.round(wordmark.getBoundingClientRect().width) : 0,
      wordmarkLoaded: !!(wordmark && wordmark.complete && wordmark.naturalWidth > 0),
      note: screen ? !!screen.querySelector('.entry-screen__note') : false,
      rule: screen ? !!screen.querySelector('.entry-screen__rule') : false,
      tagline: tagline ? tagline.textContent.trim() : null,
      fade: screen ? parseFloat(getComputedStyle(screen).transitionDuration) : 0,
      position: screen ? getComputedStyle(screen).position : null,
      z: screen ? Number(getComputedStyle(screen).zIndex) : null,
      pointer: screen ? getComputedStyle(screen).pointerEvents : null,
      background: screen ? getComputedStyle(screen).backgroundImage : null,
      opacity: screen ? Number(getComputedStyle(screen).opacity) : null,
      img: img ? img.getAttribute('src') : null,
      imgFilter: img ? getComputedStyle(img).filter : null,
      imgLoaded: !!(img && img.complete && img.naturalWidth > 0),
      scrollLocked: getComputedStyle(document.documentElement).overflowY === 'hidden',
      armed: document.documentElement.classList.contains('preloader-armed'),
      width: screen ? Math.round(screen.getBoundingClientRect().width) : null,
      height: screen ? Math.round(screen.getBoundingClientRect().height) : null,
    };
  });
  assert.equal(first.present, true, 'the entry screen is painted on arrival');
  assert.equal(first.parts, 3, 'the veil holds only the flower, the wordmark and the club line');
  assert.equal(first.wordmarkTag, 'IMG', 'the wordmark is the official graphic, not typeset text');
  assert.match(first.wordmark, /assets\/kyrolll-wordmark\.png/, 'the veil wears the supplied wordmark cut');
  assert.equal(first.wordmarkLoaded, true, 'the wordmark graphic is in hand for the first paint');
  assert.equal(first.wordmarkAlt, '', 'the veil is decorative and already hidden from assistive tech');
  assert(first.wordmarkWidth >= 150, 'the wordmark reads at display size');
  assert.equal(first.note, false, 'the helper note under the wordmark is gone');
  assert.equal(first.rule, false, 'no extra divider crowds the veil');
  assert.equal(first.tagline, 'BUILT FOR YOUR WORLD', 'the club line is printed');
  assert(first.fade >= 1.2, 'the veil dissolves slowly and elegantly, not with a blink');
  assert.equal(first.position, 'fixed', 'the veil covers the viewport');
  assert.equal(first.width, 1440, 'the veil spans the viewport');
  assert.equal(first.height, 900, 'the veil covers the whole screen');
  assert(first.z >= 60 && first.z < 1000000, 'the veil paints above the header and below the dialogs');
  assert.match(first.background, /radial-gradient/, 'the veil is the store\'s own deep dark field');
  assert.equal(first.opacity, 1, 'the veil arrives fully opaque');
  assert.match(first.img, /assets\/kyrolll-logo\.png/, 'the flower emblem is the supplied flat brand mark');
  assert.equal(first.imgFilter, 'none', 'the emblem keeps its own pixels');
  assert.equal(first.imgLoaded, true, 'the emblem is in hand for the first paint');
  assert.equal(first.pointer, 'none', 'the veil can never take a click');
  assert.equal(first.scrollLocked, false, 'the veil never locks the page scroll');
  assert.equal(first.armed, false, 'the entry screen arms no scroll-freezing class');

  /* While it is still on screen the page scrolls underneath it. */
  const scrolled = await page.evaluate(() => {
    window.scrollTo(0, 600);
    return Math.round(window.scrollY);
  });
  assert(scrolled > 0, 'a wheel or scroll under the veil still moves the archive');
  await page.evaluate(() => window.scrollTo(0, 0));

  /* It fades by itself once the page has loaded, then leaves the DOM. */
  await page.waitForSelector('#entry-screen.is-done', { state: 'attached', timeout: 6000 });
  // The class lands one frame before the fade starts, so wait for the fade itself.
  await page.waitForFunction(
    () => {
      const screen = document.getElementById('entry-screen');
      return !!screen && Number(getComputedStyle(screen).opacity) < 1;
    },
    null,
    { timeout: 2000 },
  );
  const leaving = await page.evaluate(() => {
    const screen = document.getElementById('entry-screen');
    return {
      opacity: Number(getComputedStyle(screen).opacity),
      pointer: getComputedStyle(screen).pointerEvents,
      visibility: getComputedStyle(screen).visibility,
    };
  });
  assert(leaving.opacity < 1, 'the veil is on its way out');
  assert.equal(leaving.pointer, 'none', 'the fading veil still takes no pointer');
  await page.waitForFunction(() => !document.getElementById('entry-screen'), null, { timeout: 4000 });
  assert.equal(await page.evaluate(() => document.querySelectorAll('.entry-screen').length), 0,
    'the veil is removed from the page entirely');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY === 'hidden'), false,
    'nothing is left locked after the veil');

  /* And the store underneath is a normal, interactive page from that point on. */
  await page.locator('#yx-grid [aria-label="Focus FLESH"]').click();
  await page.waitForSelector('#yx-focus:not([hidden])');
  const open = await page.evaluate(() => ({
    title: document.querySelector('[data-yx-focus-title]').textContent.trim(),
    packs: document.querySelectorAll('#yx-focus [data-yx-pack-row]').length,
  }));
  assert.equal(open.title, 'FLESH', 'a record opens after the veil');
  assert.equal(open.packs, 1, 'its exclusive package is reachable');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the entry screen lifts on its own when a slow script never lets the page finish loading', async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Hold one ordinary secondary script past the veil's hard cap so `load` never
  // fires in time: the safe fallback, not the load event, has to lift the veil.
  await page.route('**/seo.js*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    try { await route.continue(); } catch { /* the page has already moved on */ }
  });
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => !!document.getElementById('entry-screen')), true,
    'the veil waits while the page is still loading');
  await page.waitForFunction(() => !document.getElementById('entry-screen'), null, { timeout: 6000 });
  assert.equal(await page.evaluate(() => document.getElementById('entry-screen')), null,
    'the hard cap lifts the veil even though the page never finished loading');
  // The archive itself already rendered: the veil only covered it.
  assert.equal(await page.evaluate(() => document.querySelectorAll('#yx-grid .yx-card').length > 0), true,
    'the store underneath is ready when the veil leaves');
  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});

test('the sitemap lists only unified focus URLs and robots keeps legacy links crawlable', async () => {
  const sitemap = await fs.readFile(new URL('./sitemap.xml', import.meta.url), 'utf8');
  const robots = await fs.readFile(new URL('./robots.txt', import.meta.url), 'utf8');
  assert.doesNotMatch(sitemap, /[?&]beat=/, 'the sitemap carries no legacy ?beat= URL');
  assert.match(sitemap, /\?focus=flesh/, 'the sitemap lists the current focus URL');
  assert.doesNotMatch(robots, /Disallow:[^\n]*beat/i, 'legacy ?beat= URLs stay crawlable so noindex is seen');
});

test('the plugin drop notify gate is calendar-only and records anonymous analytics', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.KYROlll_SUPABASE = { url: 'https://verify.test', anonKey: 'test-publishable-key' };
  });
  const posts = [];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, accept, apikey, authorization',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
  await page.route('https://verify.test/rest/v1/rpc/**', (route) => {
    if (route.request().method() === 'POST') {
      try { posts.push({ url: route.request().url(), body: JSON.parse(route.request().postData() || '{}') }); }
      catch (error) { posts.push({ url: route.request().url(), body: {} }); }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: 'null' });
  });
  await stubStudioNetwork(page);

  // The MELTDOWN drop carries MT-201, its release date and a drop-only opt-in.
  await page.goto(`${base}/?view=tools&now=${encodeURIComponent(NOW)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  await page.locator('[data-meltdown-notify]').click();
  await page.waitForSelector('.app-gate__sheet');
  const dropGate = await page.evaluate(() => ({
    kicker: document.querySelector('.app-gate__sheet .gate-panel__kicker')?.textContent.trim(),
    kickerLogo: document.querySelector('.app-gate__sheet .gate-panel__kicker .brand-logo__flower')?.getAttribute('src'),
    badge: document.querySelector('[data-notify-badge-id]')?.textContent,
    badgeNote: document.querySelector('[data-notify-badge-note]')?.textContent,
    title: document.querySelector('#notify-gate-title')?.textContent,
    copy: document.querySelector('.app-gate__sheet .gate-panel__copy')?.textContent,
    form: Boolean(document.querySelector('.app-gate__sheet [data-notify-form]')),
    input: Boolean(document.querySelector('.app-gate__sheet #notify-gate-email')),
    optin: Boolean(document.querySelector('.app-gate__sheet #notify-gate-optin')),
    note: document.querySelector('.app-gate__sheet .notify-gate__calendar-note')?.textContent.trim(),
    links: [...document.querySelectorAll('.app-gate__sheet [data-meltdown-calendar]')].map((el) => ({
      kind: el.getAttribute('data-meltdown-calendar'),
      label: el.textContent.trim(),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
    })),
  }));
  assert.match(dropGate.kicker, /MELTDOWN.*MT-201/i, 'the drop card names the product and drop id');
  assert.match(dropGate.kickerLogo, /assets\/kyrolll-logo\.png/, 'the drop card header wears the real brand logo component');
  assert.equal(dropGate.badge, 'PLUGIN DROP // MT-201', 'the drop badge is the MT-201 plugin drop');
  assert.match(dropGate.badgeNote, /25 DEC 2026/, 'the drop badge shows the release date');
  assert.equal(dropGate.title, 'CALENDAR SUBSCRIPTION');
  assert.match(dropGate.copy, /RELEASE TO YOUR CALENDAR.*LOCKED.*NO EMAIL REQUIRED/i,
    'the card explains the next step with no email ask');
  assert.equal(dropGate.form, false, 'the MT-201 modal has no email form');
  assert.equal(dropGate.input, false, 'the MT-201 modal has no email input');
  assert.equal(dropGate.optin, false, 'the MT-201 modal has no marketing opt-in');
  assert.equal(dropGate.links.length, 2, 'the modal offers the Apple and Google subscription helpers');
  assert.equal(dropGate.links.find((link) => link.kind === 'apple')?.href,
    'webcal://cal.kyrolll.store/calendar.ics?channel=all');
  assert.match(dropGate.links.find((link) => link.kind === 'google')?.href || '',
    /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2Fcal\.kyrolll\.store%2Fcalendar\.ics%3Fchannel%3Dall$/);
  assert.match(dropGate.note, /EXTERNAL CALENDARS REFRESH PERIODICALLY/i);

  await page.waitForTimeout(120);
  assert.ok(posts.length >= 2, 'the click records button and modal events');
  for (const post of posts) {
    assert.match(post.url, /track_site_event$/, 'the MT-201 flow posts only anonymous analytics, never a subscriber');
    assert.equal(post.body.p_email, undefined, 'analytics carries no email field');
    assert.doesNotMatch(JSON.stringify(post.body), /@/, 'analytics carries no email address');
  }
  const events = posts.map((post) => post.body.p_event);
  assert.ok(events.includes('button_click'), 'the CTA click is counted');
  assert.ok(events.includes('modal_open'), 'the modal open is counted');
  assert.equal(events.includes('ics_download'), false, 'opening the modal downloads nothing');

  await page.evaluate(() => {
    const link = document.querySelector('.app-gate__sheet [data-meltdown-calendar="apple"]');
    link.addEventListener('click', (event) => event.preventDefault(), { once: true, capture: true });
    link.click();
  });
  await page.waitForTimeout(80);
  const icsPost = posts.find((post) => post.body.p_event === 'ics_download');
  assert.ok(icsPost, 'choosing the Apple subscription records one anonymous event');
  assert.equal(icsPost.body.p_category, 'app_and_drops');
  assert.equal(icsPost.body.p_item_slug, 'meltdown-mt-201');
  assert.equal(icsPost.body.p_metadata.dropId, 'MT-201');
  assert.equal(icsPost.body.p_metadata.method, 'apple');
  assert.equal(icsPost.body.p_metadata.channel, 'all');
  assert.match(icsPost.body.p_metadata.feed, /\/calendar\.ics\?channel=all$/);

  await page.evaluate(() => {
    const link = document.querySelector('.app-gate__sheet [data-meltdown-calendar="google"]');
    link.addEventListener('click', (event) => event.preventDefault(), { once: true, capture: true });
    link.click();
  });
  await page.waitForTimeout(80);
  assert.equal(posts.filter((post) => post.body.p_event === 'ics_download').length, 2,
    'each subscription pick bumps the ics_download counter');
  await page.locator('[data-notify-cancel]').click();

  // MELTDOWN is the only notify gate inside TOOLS; SOUL carries none.
  await page.goto(`${base}/?view=tools&now=${encodeURIComponent('2026-11-10T12:00:00Z')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#yx-tools:not([hidden])');
  const toolsNotify = await page.evaluate(() => ({
    meltdown: document.querySelectorAll('#yx-tools [data-meltdown-notify]').length,
    soul: document.querySelectorAll('#yx-tools [data-studio-notify]').length,
    copy: /NOTIFY ME ON UPDATES/i.test(document.querySelector('#yx-tools').innerText),
  }));
  assert.equal(toolsNotify.meltdown, 1, 'MELTDOWN exposes the release notify button inside TOOLS');
  assert.equal(toolsNotify.soul, 0, 'the SOUL card exposes no notify button');
  assert.equal(toolsNotify.copy, false, 'the SOUL update prompt is gone');
  const beforeReload = posts.length;
  await page.waitForTimeout(80);
  assert.equal(posts.length, beforeReload, 'the tools view writes nothing more');

  for (const failure of errors) assert.fail(`page error: ${failure}`);
  await context.close();
});
