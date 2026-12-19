'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://www.flooringhubnc.com';
const rewrites = JSON.parse(read('vercel.json')).rewrites;
const pages = fs.readdirSync(root).filter(file => file.endsWith('.html'));
const route = file => file === 'index.html' ? '/' :
  rewrites.find(r => r.destination === '/' + file)?.source ?? '/' + file;
const home = read('index.html');
const jsonLd = file => Array.from(
  read(file).matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  match => JSON.parse(match[1])
);
const [business, faq] = jsonLd('index.html');

test('every JSON-LD block is JSON with a known page schema, not a self-rating or price claim', () => {
  for (const file of [...pages, 'admin/jobber.html']) {
    const blocks = jsonLd(file);
    const types = [];
    for (const block of blocks) {
      assert.equal(block['@context'], 'https://schema.org', file);
      for (const entity of block['@graph'] ?? [block]) types.push(entity['@type']);
      assert.doesNotMatch(JSON.stringify(block), /"(?:aggregateRating|review|ratingValue|priceRange)"/i, file);
    }
    const expected = file === 'index.html' ? ['HomeAndConstructionBusiness', 'FAQPage'] :
      route(file).startsWith('/services') ? ['Service', 'BreadcrumbList'] : [];
    assert.deepEqual(types, expected, file);
  }
});

test('both catalogs identify the same services, provider, and canonical URLs as the detail pages', () => {
  assert.equal(business.url, origin + '/');
  assert.equal(business['@id'], business.url + '#business');
  const services = new Map();
  for (const { source, destination } of rewrites) {
    const [block] = jsonLd(destination.slice(1));
    const service = block['@graph'].find(entry => entry['@type'] === 'Service');
    for (const field of ['@id', '@type', 'name', 'url', 'telephone', 'address']) {
      assert.deepEqual(service.provider[field], business[field], source + ': ' + field);
    }
    assert.equal(service['@id'], origin + source + '#service');
    services.set(service.url, service);
  }
  const overview = services.get(origin + '/services');
  services.delete(overview.url);
  for (const catalog of [business.hasOfferCatalog, overview.hasOfferCatalog]) {
    assert.equal(catalog['@type'], 'OfferCatalog');
    assert.equal(catalog.itemListElement.length, services.size);
    const urls = new Set();
    for (const { '@type': type, itemOffered } of catalog.itemListElement) {
      assert.equal(type, 'Offer');
      assert.equal(itemOffered['@type'], 'Service');
      const service = services.get(itemOffered.url);
      assert.ok(service, itemOffered.url);
      assert.equal(itemOffered['@id'], service['@id']);
      assert.equal(itemOffered.name.replace(' (LVP)', ''), service.name);
      urls.add(itemOffered.url);
    }
    assert.deepEqual(urls, new Set(services.keys()));
  }
});

test('FAQPage contains exactly the questions and answers visitors can expand', () => {
  const text = html => html.replace(/<[^>]+>/g, '').replace(/&mdash;/g, '—')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const questions = [...home.matchAll(/<button class="faq-question"[^>]*aria-controls="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.equal(questions.length, 6);
  assert.equal(faq['@id'], origin + '/#faq');
  assert.deepEqual(faq.mainEntity, questions.map(([, id, question]) => {
    const answer = home.match(new RegExp('<div class="faq-answer" id="' + id + '"[^>]*>([\\s\\S]*?)</div>'));
    assert.ok(answer, id);
    return { '@type': 'Question', name: text(question), acceptedAnswer: { '@type': 'Answer', text: text(answer[1]) } };
  }));
});

test('sitemap lists each indexable canonical once', () => {
  const canonical = [];
  for (const file of pages) {
    const html = read(file);
    const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
    assert.equal(noindex, ['404.html', 'thank-you.html'].includes(file), file);
    if (!noindex) canonical.push(origin + route(file));
    assert.doesNotMatch(html, /href="\/?index\.html(?:#|")/, file);
  }
  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(listed.sort(), canonical.sort());
  assert.ok(read('robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'));
});

test('every public page has a skip destination, ordered headings and unambiguous control targets', () => {
  for (const file of pages) {
    const html = read(file);
    assert.match(html, /<a\b[^>]*class="skip-link"[^>]*href="#main"/, file);
    assert.match(html, /<main\b[^>]*id="main"[^>]*tabindex="-1"/, file);
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map(match => Number(match[1]));
    assert.equal(levels[0], 1, file);
    assert.equal(levels.filter(level => level === 1).length, 1, file);
    assert.ok(levels.every((level, i) => !i || level <= levels[i - 1] + 1), file);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, file + ': duplicate IDs');
    for (const [, references] of html.matchAll(/\saria-(?:controls|labelledby|describedby)="([^"]+)"/g)) {
      for (const id of references.split(/\s+/)) assert.ok(ids.includes(id), file + ': missing #' + id);
    }
  }
});

test('both LLM guides and the read-only WebMCP tools agree with public business data', async () => {
  const mcp = JSON.parse(read('.well-known/mcp.json'));
  assert.equal(mcp.url + '/', business.url);
  assert.deepEqual(mcp.contact, { phone: business.telephone, email: business.email });
  assert.equal(mcp.estimateRequest.url, origin + '/#quote');
  assert.equal(mcp.webmcp.readOnly, true);
  const tools = [];
  const document = { readyState: 'loading', addEventListener() {}, modelContext: { registerTool: tool => tools.push(tool) } };
  const context = vm.createContext({ window: {}, document });
  vm.runInContext(read('lib/site-config.js'), context);
  document.readyState = 'complete';
  vm.runInContext(read('webmcp.js'), context);
  assert.deepEqual(tools.map(tool => tool.name), mcp.webmcp.tools.map(tool => tool.name));
  const data = {};
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    data[tool.name] = JSON.parse((await tool.execute()).content[0].text);
  }
  assert.equal(data.get_business_info.estimateFormUrl, mcp.estimateRequest.url);
  assert.equal(data.get_business_info.phone.replace(/\D/g, ''), business.telephone.slice(-10));
  assert.deepEqual(data.list_service_area.cities, business.areaServed.map(city => city.name));
  assert.deepEqual(data.list_services.services, business.hasOfferCatalog.itemListElement.map(o => o.itemOffered.name));
  for (const file of ['llms.txt', 'llms-full.txt']) {
    const doc = read(file);
    assert.ok(Object.values(mcp.documentation).includes(origin + '/' + file));
    assert.ok(doc.includes(mcp.estimateRequest.url) && doc.includes(business.email), file);
    const urls = doc.match(/https:\/\/\S+/g);
    for (const { source } of rewrites) assert.ok(urls.includes(origin + source), file + ': ' + source);
  }
});

test('images reserve space and only the active hero gets a matching high-priority preload', () => {
  const attr = (tag, name) => tag.match(new RegExp('\\s' + name + '="([^"]*)"'))?.[1];
  for (const file of pages) {
    const html = read(file);
    const images = html.match(/<img\b[^>]*>/g) || [];
    const preloads = html.match(/<link\b[^>]*as="image"[^>]*>/g) || [];
    const hero = file === 'index.html' || route(file).startsWith('/services');
    assert.equal(preloads.length, hero ? 1 : 0, file);
    assert.equal(images.filter(img => img.includes('hero-feature-img is-active')).length, preloads.length, file);
    for (const img of images) {
      const label = file + ': ' + (attr(img, 'src') || attr(img, 'data-src'));
      assert.ok(Number(attr(img, 'width')) > 0 && Number(attr(img, 'height')) > 0, label);
      assert.notEqual(attr(img, 'alt'), undefined, label);
      const active = img.includes('hero-feature-img is-active');
      assert.equal(attr(img, 'loading'), active || img.includes('logo-mark') ? 'eager' : 'lazy', label);
      assert.equal(attr(img, 'fetchpriority') === 'high', active, label);
      if (!active) continue;
      assert.ok(attr(img, 'alt') && attr(img, 'srcset') && attr(img, 'sizes'), label);
      assert.equal(attr(preloads[0], 'fetchpriority'), 'high', label);
      assert.equal(attr(preloads[0], 'href'), attr(img, 'src'), label);
      assert.equal(attr(preloads[0], 'imagesrcset'), attr(img, 'srcset'), label);
      assert.equal(attr(preloads[0], 'imagesizes'), attr(img, 'sizes'), label);
    }
  }
});
