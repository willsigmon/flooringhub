'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('client-care 2026-12-05: home CTAs, LCP, and NWFA links', () => {
  const home = read('index.html');
  const hardwood = read('hardwood-flooring.html');

  it('links hero and post-services "Get a free estimate" buttons to #free-estimate and exposes the five service links', () => {
    assert.match(home, /id="free-estimate"/);
    assert.match(home, /<a href="#free-estimate"[^>]*data-cta="hero-primary"[^>]*>Get a free estimate<\/a>/);
    assert.match(home, /<a href="#free-estimate"[^>]*data-cta="services-free-estimate"[^>]*>Get a free estimate<\/a>/);

    const servicesFooter = home.match(/<div class="services-footer[\s\S]*?<\/div>\s*<\/div>\s*<\/section>/);
    assert.ok(servicesFooter, 'services-footer block should exist in #services');
    for (const route of ['/services/hardwood', '/services/lvp', '/services/laminate', '/services/refinishing', '/services/carpet']) {
      assert.ok(servicesFooter[0].includes(`href="${route}"`), `services-footer links to ${route}`);
    }
  });

  it('tracks #free-estimate taps as Estimate Tap in site-config.js', () => {
    const events = [];
    const listeners = {};
    const window = {
      location: { href: 'https://www.flooringhubnc.com/', origin: 'https://www.flooringhubnc.com' },
      va: (...args) => events.push(JSON.parse(JSON.stringify(args)))
    };
    const document = {
      readyState: 'loading',
      addEventListener: (name, fn, capture) => { listeners[name] = { fn, capture }; }
    };
    vm.runInNewContext(read('lib/site-config.js'), { window, document, URL });
    const link = {
      getAttribute: () => '#free-estimate',
      hasAttribute: () => true,
      closest: (selector) => (selector === '#hero' ? {} : null)
    };
    listeners.click.fn({ target: { closest: () => link } });
    assert.deepEqual(events, [['event', { name: 'Estimate Tap', data: { location: 'hero' } }]]);
  });

  it('optimizes home LCP image, nav icon, fonts, and defers non-critical JS', () => {
    assert.match(home, /<link rel="preload" as="style" href="https:\/\/fonts\.googleapis\.com\/css2/);
    assert.match(home, /<link rel="preload" as="image" href="assets\/stairs-after-640w\.webp"[^>]*imagesrcset="[^"]*stairs-after-480w\.webp 480w[^"]*stairs-after-768w\.webp 768w[^"]*"[^>]*fetchpriority="high"/);
    assert.match(home, /<img class="hero-feature-img is-active"[\s\S]*?src="assets\/stairs-after-640w\.webp"[\s\S]*?width="1024" height="768"[\s\S]*?fetchpriority="high"/);

    for (const asset of ['assets/stairs-after-480w.webp', 'assets/stairs-after-640w.webp', 'assets/stairs-after-768w.webp', 'assets/icon-112w.webp']) {
      assert.ok(fs.existsSync(path.join(root, asset)), `${asset} exists`);
    }

    for (const script of ['lib/site-config.js', 'lib/lead-form-validate.js', 'lib/nav-a11y.js', 'lib/gallery-filter.js', 'main.js']) {
      assert.match(home, new RegExp(`<script defer src="${script.replace('.', '\\.')}"><\\/script>`), `${script} is deferred`);
    }
  });

  it('surfaces NWFA Member linked to the verified Hardwood Floors Magazine mention on home and hardwood page', () => {
    const nwfaUrl = 'https://hardwoodfloorsmag.com/2026/01/08/nwfa-welcomes-new-members-2/';
    assert.ok(home.includes(`href="${nwfaUrl}"`), 'home links to NWFA mention');
    assert.match(home, new RegExp(`href="${nwfaUrl}"[^>]*><span>NWFA Member<\\/span><\\/a>`));
    assert.ok(hardwood.includes(`href="${nwfaUrl}"`), 'hardwood page links to NWFA mention');
    assert.match(hardwood, new RegExp(`href="${nwfaUrl}"[^>]*><span>NWFA Member<\\/span><\\/a>`));
  });
});
