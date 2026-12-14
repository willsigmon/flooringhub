'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const main = fs.readFileSync(require.resolve('../main.js'), 'utf8');

function loadPage(withCta) {
  const listeners = [];
  const writes = [];
  // add/remove rewrite the class attribute even when the tokens don't change.
  function element() {
    const classes = new Set();
    const classList = {
      add(name) { classes.add(name); writes.push('+' + name); },
      remove(name) { classes.delete(name); writes.push('-' + name); },
      toggle(name, force) {
        if (classes.has(name) === force) return;
        if (force) this.add(name);
        else this.remove(name);
      }
    };
    return { classes, classList };
  }
  const nav = element();
  const mobileCta = withCta ? element() : null;
  const window = {
    innerHeight: 1000,
    addEventListener(name, callback, options) {
      if (name === 'scroll') {
        assert.equal(options.passive, true);
        listeners.push(callback);
      }
    }
  };
  const document = {
    documentElement: { scrollTop: 0 },
    addEventListener(name, callback) { if (name === 'DOMContentLoaded') callback(); },
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: id => ({ nav, mobileCta })[id] || null
  };
  vm.runInNewContext(main, { document, window, IntersectionObserver: function () {} });
  return {
    writes,
    scroll(y, height = 1000) {
      window.pageYOffset = y;
      window.innerHeight = height;
      listeners.forEach(callback => callback());
      assert.equal(nav.classes.has('scrolled'), y > 80);
      if (mobileCta) assert.equal(mobileCta.classes.has('visible'), y > height * 0.6);
    }
  };
}

test('scrolling only rewrites the nav and mobile CTA at threshold crossings', () => {
  const { scroll, writes } = loadPage(true);
  for (const y of [0, 80, 81, 120, 600, 601, 700, 601]) scroll(y);
  scroll(601, 1200);
  scroll(80);
  assert.deepEqual(writes, ['+scrolled', '+visible', '-visible', '-scrolled']);
});

test('service pages scroll without a mobile CTA', () => {
  const { scroll, writes } = loadPage(false);
  for (const y of [81, 700, 0]) scroll(y);
  assert.deepEqual(writes, ['+scrolled', '-scrolled']);
});
