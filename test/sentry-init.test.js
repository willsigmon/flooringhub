'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const sentryInit = require('../lib/sentry-init.js');

const HTML_PAGES = [
  'index.html',
  '404.html',
  'services.html',
  'hardwood-flooring.html',
  'lvp-flooring.html',
  'hardwood-refinishing.html',
  'laminate-flooring.html',
  'carpet-installation.html',
  'privacy.html',
  'terms.html',
  'thank-you.html',
  'admin/jobber.html'
];

const LOADER_SRC = 'https://js.sentry-cdn.com/fd004099542dd537732a0ea827cb4405.min.js';

describe('sentry-init', () => {
  it('resolves environment from hostname', () => {
    assert.equal(sentryInit.resolveEnvironment('flooringhubnc.com'), 'production');
    assert.equal(sentryInit.resolveEnvironment('www.flooringhubnc.com'), 'production');
    assert.equal(sentryInit.resolveEnvironment('flooringhub-git-main.vercel.app'), 'preview');
    assert.equal(sentryInit.resolveEnvironment('localhost'), 'development');
    assert.equal(sentryInit.resolveEnvironment('127.0.0.1'), 'development');
    assert.equal(sentryInit.resolveEnvironment(''), 'development');
  });

  it('drops local hosts and bot user agents in beforeSend', () => {
    const sampleEvent = { event_id: 'abc' };

    for (const host of ['localhost', '127.0.0.1', 'dev.local']) {
      const cfg = sentryInit.createSentryConfig(host, 'Mozilla/5.0');
      assert.equal(cfg.beforeSend(sampleEvent), null, `should drop ${host}`);
    }

    for (const ua of [
      'Googlebot/2.1',
      'Mozilla/5.0 Chrome-Lighthouse',
      'HeadlessChrome/120.0.0.0',
      'Prerender',
      'Mozilla/5.0 (compatible; crawler)'
    ]) {
      const cfg = sentryInit.createSentryConfig('www.flooringhubnc.com', ua);
      assert.equal(cfg.beforeSend(sampleEvent), null, `should drop UA ${ua}`);
    }

    const prodCfg = sentryInit.createSentryConfig(
      'www.flooringhubnc.com',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
    );
    assert.equal(prodCfg.beforeSend(sampleEvent), sampleEvent);
  });

  it('registers window.sentryOnLoad and initializes Sentry with expected options', () => {
    let received = null;
    const windowObj = {
      location: { hostname: 'www.flooringhubnc.com' },
      Sentry: {
        init(opts) {
          received = opts;
        }
      }
    };
    const sandbox = vm.createContext({
      window: windowObj,
      navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' },
      module: undefined
    });

    vm.runInContext(read('lib/sentry-init.js'), sandbox, { filename: 'sentry-init.js' });
    assert.equal(typeof windowObj.sentryOnLoad, 'function');

    windowObj.sentryOnLoad();
    assert.ok(received);
    assert.equal(received.environment, 'production');
    assert.equal(received.sampleRate, 1.0);
    assert.equal(received.tracesSampleRate, 0.1);
    assert.equal(received.replaysSessionSampleRate, 0);
    assert.equal(received.replaysOnErrorSampleRate, 0);
    assert.equal(received.sendDefaultPii, false);
    assert.deepEqual(JSON.parse(JSON.stringify(received.initialScope)), {
      tags: { client: 'flooring-hub', tier: '2' }
    });
    assert.ok(Array.isArray(received.ignoreErrors) && received.ignoreErrors.length >= 9);
    assert.ok(Array.isArray(received.denyUrls) && received.denyUrls.length >= 7);
    assert.equal(typeof received.beforeSend, 'function');
  });

  it('does not throw if window.Sentry is absent when sentryOnLoad runs', () => {
    const windowObj = { location: { hostname: 'www.flooringhubnc.com' } };
    const sandbox = vm.createContext({
      window: windowObj,
      navigator: { userAgent: 'Mozilla/5.0' },
      module: undefined
    });
    vm.runInContext(read('lib/sentry-init.js'), sandbox, { filename: 'sentry-init.js' });
    assert.doesNotThrow(() => windowObj.sentryOnLoad());
  });

  it('loads cleanly in the same global scope as other lib scripts', () => {
    const sandbox = vm.createContext({ window: {}, navigator: { userAgent: '' }, module: undefined });
    assert.doesNotThrow(() => {
      vm.runInContext(read('lib/sentry-init.js'), sandbox, { filename: 'sentry-init.js' });
      vm.runInContext(read('lib/lead-form-validate.js'), sandbox, { filename: 'lead-form-validate.js' });
      vm.runInContext(read('lib/nav-a11y.js'), sandbox, { filename: 'nav-a11y.js' });
      vm.runInContext(read('lib/gallery-filter.js'), sandbox, { filename: 'gallery-filter.js' });
    });
  });

  it('loads sentry-init.js and Sentry loader once in head before other scripts on every HTML page', () => {
    for (const file of HTML_PAGES) {
      const head = read(file).split('</head>')[0];
      const initTag = '<script src="/lib/sentry-init.js"></script>';
      const loaderTag = `<script src="${LOADER_SRC}" crossorigin="anonymous"></script>`;

      assert.equal(head.split(initTag).length - 1, 1, `${file}: sentry-init tag count`);
      assert.equal(head.split(loaderTag).length - 1, 1, `${file}: loader tag count`);

      const initIdx = head.indexOf(initTag);
      const loaderIdx = head.indexOf(loaderTag);
      const vaIdx = head.indexOf('window.va=');
      assert.ok(initIdx < loaderIdx, `${file}: sentry-init must precede loader`);
      assert.ok(loaderIdx < vaIdx, `${file}: loader must precede other head scripts`);
    }
  });

  it('allows Sentry loader and ingest in vercel.json CSP', () => {
    const config = JSON.parse(read('vercel.json'));
    const rootHeaders = config.headers.find(h => h.source === '/(.*)').headers;
    const csp = rootHeaders.find(h => h.key === 'Content-Security-Policy').value;

    const scriptSrc = csp.match(/script-src ([^;]+)/)[1];
    const connectSrc = csp.match(/connect-src ([^;]+)/)[1];

    assert.ok(scriptSrc.includes('https://js.sentry-cdn.com'));
    assert.ok(scriptSrc.includes('https://browser.sentry-cdn.com'));
    assert.ok(connectSrc.includes('https://*.ingest.us.sentry.io'));
  });
});
