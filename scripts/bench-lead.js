'use strict';

// node scripts/bench-lead.js [path-to-trusted-baseline-checkout]
// Measure the real POST handler, not the speed of external services. Never
// inherit provider configuration, and intercept every fetch before loading it.
const assert = require('node:assert/strict');
const path = require('node:path');
const { Worker, isMainThread, workerData } = require('node:worker_threads');

if (isMainThread) {
  const roots = [path.join(__dirname, '..')];
  if (process.argv[2]) roots.unshift(path.resolve(process.argv[2]));
  new Worker(__filename, { env: {}, workerData: roots });
} else {
  run();
}

async function run() {
  const rounds = 9;
  const batchSize = 500;
  let deliveries = 0;
  global.fetch = async () => {
    deliveries++;
    return { ok: true, status: 200, text: async () => '{"success":true}' };
  };
  console.info = () => {};
  const targets = workerData.map(root => ({
    core: require(path.join(root, 'lib/lead-core')),
    handler: require(path.join(root, 'api/lead'))
  }));
  const lead = { firstName: 'Sample', lastName: 'Visitor', email: 'test@example.invalid', service: 'lvp' };
  const body = JSON.stringify(lead);
  const req = {
    method: 'POST',
    headers: {},
    on(event, cb) {
      if (event === 'data') cb(body);
      if (event === 'end') cb();
    }
  };
  const res = { setHeader() {}, end(body) { this.body = body; } };
  const visitor = i => '2001:db8::' + i.toString(16);
  let now = 0;
  Date.now = () => now;

  // Keep the population steady: one new visitor replaces one expired lead
  // per request. Seed both windows outside the timed region.
  async function sample({ core, handler }, size, requests) {
    core.resetCaches();
    deliveries = 0;
    // The last millisecond of the window is still live.
    const timeAt = i => Math.floor(i * (core.DEDUPE_WINDOW_MS + 1) / size);
    const payload = core.createLeadPayload(lead, req);
    for (let i = 0; i < size; i++) {
      now = timeAt(i);
      const id = visitor(i);
      if (timeAt(size) - now <= core.RATE_WINDOW_MS) core.isRateLimited(id);
      core.rememberLead(core.dedupeKeyFor(payload, id), payload);
    }

    await new Promise(resolve => setImmediate(resolve));
    const start = performance.now();
    for (let i = 0; i < requests; i++) {
      now = timeAt(size + i);
      req.headers['x-forwarded-for'] = visitor(size + i);
      await handler(req, res);
      assert.equal(res.statusCode, 200);
    }
    const elapsed = performance.now() - start;
    assert.equal(deliveries, requests);
    assert.equal(JSON.parse(res.body).duplicate, false);
    core.resetCaches();
    return elapsed * 1000 / requests;
  }

  for (const target of targets) await sample(target, 100, 2000);
  console.log(`${process.version}: median µs per accepted POST (${rounds} × ${batchSize}, mocked delivery)`);
  const comparing = targets.length === 2;
  const rows = [];
  for (const size of [10, 100, 1000, 10000, 20000]) {
    const samples = targets.map(() => []);
    for (let i = 0; i < rounds; i++) {
      // Alternate order so neither checkout always runs first.
      const order = comparing && i % 2 ? [1, 0] : [...targets.keys()];
      for (const j of order) samples[j].push(await sample(targets[j], size, batchSize));
    }
    const medians = samples.map(values => values.sort((a, b) => a - b)[Math.floor(rounds / 2)]);
    const current = medians.at(-1);
    const row = { recentLeads: size };
    if (comparing) row.baseline = medians[0].toFixed(2);
    row.current = current.toFixed(2);
    if (comparing) row.speedup = (medians[0] / current).toFixed(2) + '×';
    rows.push(row);
  }
  console.table(rows);
}
