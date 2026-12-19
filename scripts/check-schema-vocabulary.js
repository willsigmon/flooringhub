'use strict';

// Offline check for the compact Schema.org objects and @graphs used here.
// Pass the official schemaorg-current-https.jsonld download, then an optional site root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [vocabulary, root = '.'] = process.argv.slice(2);
assert.ok(vocabulary, 'Expected a local schemaorg-current-https.jsonld file');
const graph = JSON.parse(fs.readFileSync(vocabulary, 'utf8'))['@graph'];
const terms = new Map(graph.map(term => [term['@id'], term]));
const ids = refs => [refs || []].flat().map(ref => ref['@id']);
const matches = (type, allowed) => allowed.includes(type) ||
  ids(terms.get(type)?.['rdfs:subClassOf']).some(parent => matches(parent, allowed));

let scripts = 0, objects = 0, properties = 0, ratings = 0;

function validate(value, location, allowed) {
  if (Array.isArray(value)) {
    assert.ok(value.length, location + ': empty list');
    return value.forEach((item, i) => validate(item, location + '[' + i + ']', allowed));
  }
  if (typeof value !== 'object' || !value) {
    const text = typeof value === 'string' && value.trim();
    const number = (typeof value === 'number' || text) ? Number(value) : NaN;
    if (allowed.includes('schema:Text') && text) return;
    if (allowed.includes('schema:Integer') && Number.isInteger(number)) return;
    if (allowed.includes('schema:Number') && Number.isFinite(number)) return;
    // e.g. ListItem.item refers to the page by URL rather than an inline Thing.
    assert.ok(text && (allowed.includes('schema:URL') || allowed.includes('schema:Thing')) &&
      URL.canParse(text), location + ': unexpected literal');
    return;
  }
  const type = 'schema:' + value['@type'];
  assert.ok([terms.get(type)?.['@type']].flat().includes('rdfs:Class'), location + ': unknown ' + type);
  if (allowed) assert.ok(matches(type, allowed), location + ': unexpected ' + type);
  if (value['@id']) assert.ok(URL.canParse(value['@id']), location + ': invalid @id');
  objects++;
  if (type === 'schema:AggregateRating') ratings++;
  for (const [field, content] of Object.entries(value)) {
    if (field.startsWith('@')) continue;
    const property = terms.get('schema:' + field);
    const label = location + '.' + field;
    assert.ok(property && matches(type, ids(property['schema:domainIncludes'])), label + ': invalid on ' + type);
    properties++;
    validate(content, label, ids(property['schema:rangeIncludes']));
  }
}

const pages = [...fs.readdirSync(root).filter(f => f.endsWith('.html')), 'admin/jobber.html'];
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const [, json] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const block = JSON.parse(json);
    assert.equal(block['@context'], 'https://schema.org', page);
    validate(block['@graph'] ?? block, page);
    scripts++;
  }
}
console.log('Schema.org terms=' + terms.size + ' HTML=' + pages.length + ' JSON-LD=' + scripts +
  ' typed objects=' + objects + ' properties=' + properties + ' invalid domains/ranges=0 aggregates=' + ratings);
