'use strict';

// Optional browser audit. Use an existing Playwright installation and axe-core
// bundle (see docs/audits/client-care-seo-2026-12-19.md). No application APIs.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const axePath = process.env.AXE_PATH || require.resolve('axe-core/axe.min.js');
const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file));
const site = 'https://www.flooringhubnc.com';
const { rewrites, redirects } = JSON.parse(read('vercel.json'));
const routes = new Map([['/', '/index.html'], ...rewrites.map(r => [r.source, r.destination])]);
for (const file of fs.readdirSync(root).filter(f => f.endsWith('.html'))) {
  if (![...routes.values()].includes('/' + file)) routes.set('/' + file, '/' + file);
}

const discovery = ['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt', '/.well-known/mcp.json'];
const mime = {
  html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', ico: 'image/x-icon',
  jpg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', txt: 'text/plain', xml: 'application/xml',
  json: 'application/json', webmanifest: 'application/manifest+json'
};

// Only serve the public static files, including the exact /services rewrites.
const files = new Set([...routes.values(), ...discovery, '/styles.css', '/site.webmanifest',
  ...fs.readdirSync(root).filter(f => /\.(png|ico)$/.test(f)).map(f => '/' + f)]);
// Include only browser scripts referenced by the public HTML, not every module in lib/.
for (const file of routes.values()) {
  for (const [, src] of read(file).toString().matchAll(/<script\b[^>]*\ssrc=["']\/?((?:lib\/)?[\w-]+\.js)["']/gi)) {
    files.add('/' + src);
  }
}
for (const dir of ['assets', 'share']) {
  for (const file of fs.readdirSync(path.join(root, dir))) {
    if (/\.(webp|jpg|png|mp4)$/.test(file)) files.add('/' + dir + '/' + file);
  }
}
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, site);
  const redirect = redirects.find(r => r.source === pathname);
  if (redirect) return res.writeHead(308, { Location: redirect.destination }).end();
  const file = routes.get(pathname) || pathname;
  if (req.method !== 'GET' || !files.has(file) || !fs.existsSync(path.join(root, file))) {
    return res.writeHead(404, { 'Content-Type': 'text/html' }).end(read('404.html'));
  }
  const body = read(file);
  res.writeHead(200, { 'Content-Type': mime[file.split('.').pop()], 'Content-Length': body.length }).end(body);
});

const errors = [];
const check = (ok, problem) => { if (!ok) errors.push(problem); };
const ids = new Map();
const urls = new Set(discovery);
const fragments = new Set();
const schemaIds = new Set();
const imageSpecs = [];
const titles = new Set();
const descriptions = new Set();
let links = 0;
let metadata = 0;

function collect(raw, route, targets = fragments) {
  const url = new URL(raw, site + route);
  if (url.origin !== site || url.pathname.startsWith('/_vercel/')) return;
  urls.add(url.pathname);
  if (url.hash) targets.add(url.pathname + url.hash);
}

function inspectDocument() {
  const meta = {};
  for (const tag of document.querySelectorAll('meta[name], meta[property]')) {
    const name = tag.name || tag.getAttribute('property');
    meta[name] = name in meta ? null : tag.content;
  }
  const refs = [];
  const images = [...document.images].map(img => [
    img.getAttribute('src') || img.dataset.src, Number(img.getAttribute('width')), Number(img.getAttribute('height'))
  ]);
  const candidates = [];
  for (const attr of ['href', 'src', 'data-src']) {
    for (const el of document.querySelectorAll('[' + attr + ']')) refs.push(el.getAttribute(attr));
  }
  for (const attr of ['srcset', 'data-srcset', 'imagesrcset']) {
    for (const el of document.querySelectorAll('[' + attr + ']')) {
      for (const candidate of el.getAttribute(attr).split(',')) {
        const [url, width] = candidate.trim().split(/\s+/);
        refs.push(url);
        candidates.push([url, width?.endsWith('w') ? parseInt(width, 10) : null]);
      }
    }
  }
  const schema = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map(el => JSON.parse(el.textContent));
  for (const name of ['og:url', 'og:image', 'og:video', 'og:video:secure_url', 'twitter:image']) {
    if (meta[name]) refs.push(meta[name]);
  }
  return {
    title: document.title, meta, refs, schema, images, candidates,
    links: [...document.links].map(el => el.getAttribute('href')),
    canonicals: [...document.querySelectorAll('link[rel=canonical]')].map(el => el.href),
    ids: [...document.querySelectorAll('[id]')].map(el => el.id),
    headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(el => Number(el.tagName[1]))
  };
}

function checkDocument(route, doc) {
  const { title, meta, canonicals, headings } = doc;
  const before = errors.length;
  check(title && !titles.has(title) && meta.description && !descriptions.has(meta.description), route + ': title/description');
  titles.add(title);
  descriptions.add(meta.description);
  check(/noindex/i.test(meta.robots) === ['/404.html', '/thank-you.html'].includes(route), route + ': robots');
  if (route === '/404.html') {
    check(!canonicals.length && !meta['og:url'], '404 should not claim an indexable URL');
  } else {
    check(canonicals.length === 1 && canonicals[0] === site + route && meta['og:url'] === site + route, route + ': canonical');
    check(meta['og:type'] === 'website' && meta['og:site_name'] === 'Flooring Hub' && meta['og:image:type'] === 'image/jpeg' &&
      meta['twitter:card'] === 'summary_large_image' && meta['og:image']?.startsWith(site + '/') &&
      meta['og:image:alt'] && meta['og:title'] === title && meta['og:description'] === meta.description &&
      ['title', 'description', 'image', 'image:alt'].every(k => meta['og:' + k] === meta['twitter:' + k]), route + ': social tags');
  }
  if (before === errors.length) metadata++;
  check(headings.filter(n => n === 1).length === 1 && headings[0] === 1 &&
    headings.every((n, i) => !i || n <= headings[i - 1] + 1), route + ': heading order');
  ids.set(route, new Set(doc.ids));
  check(ids.get(route).size === doc.ids.length, route + ': duplicate ID');
  links += doc.links.filter(raw => new URL(raw, site + route).origin === site).length;
  for (const url of doc.refs) collect(url, route);
  for (const [url, w, h] of doc.images.concat(doc.candidates)) {
    imageSpecs.push({ file: new URL(url, site + route).pathname, w, h });
  }
  if (meta['og:image']) imageSpecs.push({
    file: new URL(meta['og:image']).pathname, w: Number(meta['og:image:width']), h: Number(meta['og:image:height']), og: true
  });
  // An @id describes an entity, not a user-facing link. Count it separately.
  for (const url of JSON.stringify(doc.schema).match(/https:\/\/[^"\s]+/g) || []) collect(url, route, schemaIds);
}

async function checkImages(page) {
  // Decode each unqualified URL: naturalWidth on a responsive <img> is density-corrected.
  const files = [...new Set(imageSpecs.map(spec => spec.file))];
  const sizes = await page.evaluate(async paths => {
    const sizes = {};
    for (const file of paths) {
      const img = new Image();
      img.src = file;
      await img.decode();
      sizes[file] = [img.naturalWidth, img.naturalHeight];
    }
    return sizes;
  }, files);
  const images = imageSpecs.filter(i => !i.og && i.h !== undefined);
  const candidates = imageSpecs.filter(i => i.h === undefined && i.w !== null);
  const wrong = candidates.filter(i => sizes[i.file][0] !== i.w);
  for (const { file, w, h, og } of imageSpecs) {
    const [width, height] = sizes[file];
    if (og) check(w === width && h === height, file + ': social dimensions');
    else if (h !== undefined) check(Math.abs(w * height / (h * width) - 1) <= 0.01, file + ': missing dimensions or bad ratio');
  }
  for (const { file } of wrong) check(false, file + ': wrong width descriptor');
  console.log('Images sized=' + images.filter(i => i.w && i.h).length + '/' + images.length +
    ' width descriptors=' + candidates.length + ' wrong=' + wrong.length + ' decoded=' + files.length);
}

async function crawl(origin) {
  ids.set('/index.html', ids.get('/'));
  for (const file of discovery) {
    for (const url of read(file).toString().match(/https:\/\/[^"\s<]+/g) || []) collect(url.replace(/\.$/, ''), file);
  }
  for (const icon of JSON.parse(read('site.webmanifest')).icons) collect(icon.src, '/');
  for (const [, url] of read('styles.css').toString().matchAll(/url\(['"]?(assets\/[^'")]+)/g)) collect(url, '/');
  const before = errors.length;
  const paths = new Set([...routes.keys(), ...urls]);
  const okRoutes = [];
  for (const url of paths) {
    const response = await fetch(origin + url, { redirect: 'manual' });
    check(response.status === 200, url + ': HTTP ' + response.status);
    if (routes.has(url) && response.status === 200) okRoutes.push(url);
    await response.arrayBuffer();
  }
  for (const ref of fragments) {
    const [url, id] = ref.split('#');
    check(ids.get(url)?.has(decodeURIComponent(id)), 'missing fragment: ' + ref);
  }
  console.log('HTTP 200: ' + okRoutes.join(' '));
  console.log('HTTP routes=' + routes.size + ' unique paths=' + paths.size +
    ' internal anchors=' + links + ' distinct fragments=' + fragments.size + ' broken=' + (errors.length - before));
  console.log('Metadata + indexing policy=' + metadata + '/' + routes.size + ' (404: noindex, no canonical)');
  const mapped = [...schemaIds].filter(ref => {
    const [url, id] = ref.split('#');
    return ids.get(url)?.has(id);
  });
  console.log('JSON-LD fragment identifiers with matching DOM targets=' + mapped.length + '/' + schemaIds.size);
  const missing = await fetch(origin + '/not-a-page', { redirect: 'manual' });
  check(missing.status === 404 && (await missing.text()).includes('noindex'), 'missing route should return noindex 404');
  for (const { source, destination } of rewrites) {
    const response = await fetch(origin + destination, { redirect: 'manual' });
    check(response.status === 308 && response.headers.get('location') === source, destination + ': alias redirect');
  }
}

async function checkKeyboard(page, width) {
  const press = key => page.keyboard.press(key);
  const focused = selector => page.evaluate(s => document.activeElement.matches(s), selector);
  const focus = selector => page.locator(selector).first().focus();
  const before = errors.length;
  if (width < 1025) {
    await focus('#navToggle');
    await press('Tab');
    check(!await focused('#navLinks a'), 'closed menu in tab order');
    await focus('#navToggle');
    await press('Enter');
    await press('Tab');
    check(await focused('#navLinks a'), 'open menu not reachable');
    await press('Escape');
    check(await focused('#navToggle'), 'Escape did not return focus');
  }
  await focus('.hero-actions a');
  await press('Enter');
  check(await focused('#free-estimate'), 'estimate focus');
  await press('Tab');
  check(await focused('#firstName'), 'estimate first field');
  await focus('#faq-q-quote');
  await press('Tab');
  check(await focused('#faq-q-install'), 'collapsed FAQ still focusable');
  await focus('#faq-q-quote');
  await press('Space');
  await press('Tab');
  check(await focused('#faq-answer-quote a'), 'expanded FAQ not reachable');
  await focus('.ba-handle');
  for (const [key, value] of [['Home', 0], ['ArrowRight', 4], ['ArrowUp', 8], ['End', 100], ['ArrowDown', 96]]) {
    await press(key);
    check(await page.locator('.ba-handle').getAttribute('aria-valuenow') === String(value), 'slider: ' + key);
  }
  await focus('.g-pill[data-filter="carpet"]');
  await press('Enter');
  check(await page.locator('.g-tile:visible').evaluateAll(tiles => tiles.length > 0 &&
    tiles.every(tile => tile.dataset.cat === 'carpet')), 'gallery filter');
  return errors.length - before;
}

async function checkMotion(page) {
  check(await page.locator('.hero-trust').evaluate(e => getComputedStyle(e).opacity !== '0'), 'invisible trust links');
  const buttons = await page.locator('.motion-toggle:visible').all();
  check(buttons.length === 3, 'missing motion controls');
  for (const button of buttons) {
    await button.press('Space');
    check(await button.evaluate(b => {
      const region = document.getElementById(b.getAttribute('aria-controls'));
      const track = region.querySelector('.t-track, .trust-track');
      return b.getAttribute('aria-label').startsWith('Resume ') && !region.classList.contains('is-running') &&
        (!track || (region.tabIndex === 0 && getComputedStyle(region).overflowX === 'auto' &&
          getComputedStyle(track).animationName === 'none'));
    }), 'motion did not stop or strip not reachable');
    await button.press('Space');
    check((await button.getAttribute('aria-label')).startsWith('Pause '), 'motion did not resume');
  }
}

async function localPage(browser, origin, width, options) {
  const page = await browser.newPage({ viewport: { width, height: width < 1000 ? 844 : 960 },
    reducedMotion: 'reduce', serviceWorkers: 'block', ...options });
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET' || url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
    if (url.pathname.startsWith('/_vercel/')) return route.fulfill({ status: 204 });
    return route.continue();
  });
  page.on('pageerror', e => errors.push('page error: ' + e.name));
  return page;
}

async function checkFallback(browser, origin, javaScriptEnabled) {
  const page = await localPage(browser, origin, 390, { reducedMotion: 'no-preference', javaScriptEnabled });
  const mode = javaScriptEnabled ? 'Blocked main.js' : 'JavaScript disabled';
  if (javaScriptEnabled) await page.route('**/main.js', route => route.abort());
  await page.goto(origin);
  if (javaScriptEnabled) {
    await page.locator('#navToggle').press('Enter');
    check(await page.locator('#navToggle').getAttribute('aria-expanded') === 'true', 'navigation needs main.js');
  } else {
    check(await page.locator('#navLinks a').evaluateAll(links => links.length > 0 && links.every(e =>
      e.offsetHeight && e.getBoundingClientRect().right <= innerWidth && getComputedStyle(e).visibility === 'visible')),
    'navigation needs JavaScript');
  }
  const result = await page.evaluate(() => ({
    answers: [...document.querySelectorAll('.faq-answer')].filter(e => e.clientHeight && getComputedStyle(e).visibility === 'visible').length,
    hidden: [...document.querySelectorAll('.fade-up,.fade-right')].filter(e => getComputedStyle(e).opacity === '0').length
  }));
  check(result.answers === 6 && !result.hidden, mode + ': hidden content');
  console.log(mode + ': FAQ answers=' + result.answers + '/6 hidden reveals=' + result.hidden);
  await page.close();
}

function assetBytes() {
  return performance.getEntriesByType('resource')
    .filter(r => r.name.startsWith(location.origin + '/assets/')).reduce((sum, r) => sum + r.encodedBodySize, 0);
}

async function run(browser, origin) {
  console.log('Chromium ' + browser.version() + ' / Playwright ' + require('playwright/package.json').version);
  for (const width of [320, 390, 1440]) {
    const page = await localPage(browser, origin, width);
    const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    let overflow = 0, homeBytes = 0, serviceBytes = 0, keyboardErrors = 0;
    for (const route of routes.keys()) {
      const response = await page.goto(origin + route);
      check(response.status() === 200, route + ': navigation');
      await page.evaluate(() => document.fonts.ready);
      if (width === 320) checkDocument(route, await page.evaluate(inspectDocument));
      // Give near-viewport lazy loading a consistent sampling window on photo pages.
      if (route === '/' || route.startsWith('/services')) await page.waitForTimeout(600);
      const bytes = await page.evaluate(assetBytes);
      await page.addScriptTag({ path: axePath });
      const result = await page.evaluate(async () => {
        const overflow = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth;
        const { violations } = await axe.run();
        return { overflow, version: axe.version, violations: violations.map(v => [v.id, v.impact, v.nodes.length]) };
      });
      if (route === '/') {
        homeBytes = bytes;
        if (width === 320) console.log('axe-core ' + result.version + ' (default rules, counts by affected node)');
      }
      if (route.startsWith('/services')) serviceBytes += bytes;
      if (result.overflow > 0) {
        overflow++;
        errors.push(width + ' ' + route + ': overflow ' + result.overflow + 'px');
      }
      for (const [rule, impact, count] of result.violations) {
        counts[impact] += count;
        if (impact === 'critical' || impact === 'serious') errors.push(width + ' ' + route + ': ' + rule + ' x' + count);
      }
      if (route === '/') keyboardErrors = await checkKeyboard(page, width);
    }
    console.log(width + 'px pages=' + routes.size + ' overflow=' + overflow + ' axe=' + JSON.stringify(counts) +
      ' initial image bytes: home=' + homeBytes + ' services(sum)=' + serviceBytes);
    // Reduced motion masks layout bugs caused by offscreen reveal transforms.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    let motionOverflow = 0, motionBytes = 0;
    for (const route of routes.keys()) {
      await page.goto(origin + route);
      await page.evaluate(() => document.fonts.ready);
      const extra = await page.evaluate(() =>
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
      if (extra > 0) {
        motionOverflow++;
        errors.push(width + ' ' + route + ': normal motion overflow ' + extra + 'px');
      }
      if (route === '/') {
        // Fixed sampling point: after initial lazy loads, before the first rotation.
        await page.waitForTimeout(600);
        motionBytes = await page.evaluate(assetBytes);
        await checkMotion(page);
      }
    }
    console.log(width + 'px keyboard errors=' + keyboardErrors + ' normal motion overflow=' + motionOverflow +
      ' normal motion home image bytes=' + motionBytes);
    if (width === 320) await checkImages(page);
    await page.close();
  }
  await checkFallback(browser, origin, true);
  await checkFallback(browser, origin, false);
  await crawl(origin);
  console.log('Errors=' + errors.length);
  if (errors.length) {
    console.error([...new Set(errors)].join('\n'));
    process.exitCode = 1;
  }
}

server.listen(0, '127.0.0.1', async () => {
  let browser;
  try {
    browser = await chromium.launch();
    await run(browser, 'http://127.0.0.1:' + server.address().port);
  } finally {
    server.close();
    await browser?.close();
  }
});
