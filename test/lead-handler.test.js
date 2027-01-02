'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { resetCaches } = require('../lib/lead-core');
const handler = require('../api/lead');

const validBody = {
  firstName: 'Tom',
  lastName: 'Smith',
  email: 'homeowner@example.com',
  phone: '3305730370',
  service: 'hardwood',
  details: 'Kitchen'
};

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key] = value;
    },
    end(payload) {
      this.body = payload;
    }
  };
}

function mockReq({ method = 'POST', body = validBody, headers = {}, ip = '198.51.100.20' } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    method,
    headers: { 'x-forwarded-for': ip, host: 'www.flooringhubnc.com', ...headers },
    socket: { remoteAddress: ip },
    on(event, cb) {
      if (event === 'data') cb(raw);
      if (event === 'end') cb();
    }
  };
}

function parsed(res) {
  return JSON.parse(res.body);
}

describe('POST /api/lead', () => {
  const previousFetch = global.fetch;
  const envKeys = ['RESEND_API_KEY', 'LEAD_FROM_EMAIL', 'RESEND_FROM_EMAIL', 'LEAD_WEBHOOK_URL', 'JOBBER_WEBHOOK_URL', 'LEAD_TO_EMAIL', 'ADMIN_EMAIL', 'FORMSUBMIT_ENDPOINT'];
  const previousEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  const previousConsole = { info: console.info, warn: console.warn, error: console.error };
  let fetchCalls;
  let logged;

  beforeEach(() => {
    resetCaches();
    fetchCalls = [];
    logged = [];
    for (const level of Object.keys(previousConsole)) {
      console[level] = (...args) => { logged.push({ level, args }); };
    }
    envKeys.forEach(key => { delete process.env[key]; });
    // Legacy destinations must not intercept an email inquiry.
    process.env.LEAD_WEBHOOK_URL = 'https://example.test/lead-webhook';
    process.env.JOBBER_WEBHOOK_URL = 'https://example.test/jobber-webhook';
    process.env.LEAD_TO_EMAIL = 'wrong@example.test';
    process.env.ADMIN_EMAIL = 'admin@example.test';
    process.env.FORMSUBMIT_ENDPOINT = 'https://example.test/wrong-endpoint';
    global.fetch = async (url, options) => {
      fetchCalls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true })
      };
    };
  });

  afterEach(() => {
    global.fetch = previousFetch;
    Object.assign(console, previousConsole);
    envKeys.forEach(key => {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    });
    resetCaches();
  });

  it('rejects non-POST methods and invalid JSON', async () => {
    const getRes = mockRes();
    await handler(mockReq({ method: 'GET' }), getRes);
    assert.equal(getRes.statusCode, 405);

    const badRes = mockRes();
    await handler(mockReq({ body: '{' }), badRes);
    assert.equal(badRes.statusCode, 400);
    assert.equal(parsed(badRes).message, 'Invalid JSON body.');
  });

  it('blocks honeypot and missing fields before delivery', async () => {
    const hpRes = mockRes();
    await handler(mockReq({ body: { ...validBody, hp: 'bot' } }), hpRes);
    assert.equal(hpRes.statusCode, 400);
    assert.equal(parsed(hpRes).message, 'Submission blocked.');

    const missingRes = mockRes();
    await handler(mockReq({ body: { firstName: 'Tom' } }), missingRes);
    assert.equal(missingRes.statusCode, 400);
    assert.ok(parsed(missingRes).errors.includes('email is required.'));
    assert.equal(fetchCalls.length, 0);
  });

  it('delivers a valid lead once and remembers it only after success', async () => {
    const first = mockRes();
    await handler(mockReq(), first);
    assert.equal(first.statusCode, 200);
    assert.equal(parsed(first).ok, true);
    assert.equal(parsed(first).duplicate, false);
    assert.equal('integration' in parsed(first), false);
    assert.equal('id' in parsed(first), false);
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, 'https://formsubmit.co/ajax/tsmith%40flooringhubnc.com');
    const emailBody = new URLSearchParams(fetchCalls[0].options.body);
    assert.equal(emailBody.get('_replyto'), validBody.email);
    assert.equal(emailBody.get('details'), validBody.details);

    const second = mockRes();
    await handler(mockReq(), second);
    assert.equal(second.statusCode, 200);
    assert.equal(parsed(second).duplicate, true);
    assert.equal(fetchCalls.length, 1);
  });

  it('allows a retry when the first delivery fails', async () => {
    global.fetch = async () => ({
      ok: false,
      status: 503,
      text: async () => JSON.stringify({ message: 'downstream down' })
    });

    const failed = mockRes();
    await handler(mockReq(), failed);
    assert.equal(failed.statusCode, 502);
    assert.equal(parsed(failed).ok, false);

    global.fetch = async (url, options) => {
      fetchCalls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true })
      };
    };

    const retry = mockRes();
    await handler(mockReq(), retry);
    assert.equal(retry.statusCode, 200);
    assert.equal(parsed(retry).ok, true);
    assert.equal(parsed(retry).duplicate, false);
  });
  it('uses existing Resend configuration but fixes the recipient to Tom', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    process.env.LEAD_FROM_EMAIL = 'Flooring Hub <sender@example.test>';
    const res = mockRes();
    await handler(mockReq(), res);
    assert.equal(res.statusCode, 200);
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails');
    const email = JSON.parse(fetchCalls[0].options.body);
    assert.deepEqual(email.to, ['tsmith@flooringhubnc.com']);
    assert.equal(email.from, process.env.LEAD_FROM_EMAIL);
    assert.match(email.html, /homeowner@example.com/);
  });

  it('reports Resend rejection without silently switching email providers', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM_EMAIL = 'sender@example.test';
    global.fetch = async (url, options) => {
      fetchCalls.push({ url: String(url), options });
      return { ok: false, status: 403, text: async () => 'sender is unverified' };
    };
    const res = mockRes();
    await handler(mockReq(), res);
    assert.equal(res.statusCode, 502);
    assert.equal(parsed(res).ok, false);
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails');
    assert.doesNotMatch(res.body, /sender is unverified/);
  });

  describe('Resend cutover', () => {
    const RESEND_URL = 'https://api.resend.com/emails';
    const FORMSUBMIT_URL = 'https://formsubmit.co/ajax/tsmith%40flooringhubnc.com';
    const accepted = () => reply(200, { id: 'email_1' });

    function reply(status, body) {
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: new Headers({ 'retry-after': '0.001' }),
        text: async () => JSON.stringify(body)
      };
    }

    // Answers each call with the next reply and repeats the last one.
    function respondWith(...replies) {
      global.fetch = async (url, options) => {
        fetchCalls.push({ url: String(url), options, email: String(url) === RESEND_URL ? JSON.parse(options.body) : null });
        const next = replies.length > 1 ? replies.shift() : replies[0];
        return next();
      };
    }

    async function submit() {
      const res = mockRes();
      await handler(mockReq(), res);
      return res;
    }

    const keys = () => fetchCalls.map(call => call.options.headers['Idempotency-Key']);

    beforeEach(() => {
      process.env.RESEND_API_KEY = 're_test_key';
      process.env.LEAD_FROM_EMAIL = 'Flooring Hub <leads@example.test>';
    });

    it('sends one authenticated email to Tom and logs the provider', async () => {
      process.env.RESEND_API_KEY = ' re_test_key\n';
      process.env.LEAD_FROM_EMAIL = ' Flooring Hub <leads@example.test>\n';
      process.env.RESEND_FROM_EMAIL = 'other@example.test';
      respondWith(accepted);

      const res = await submit();
      assert.equal(res.statusCode, 200);
      assert.equal(fetchCalls.length, 1);
      const [{ url, options, email }] = fetchCalls;
      assert.equal(url, RESEND_URL);
      assert.equal(options.headers.Authorization, 'Bearer re_test_key');
      assert.ok(options.headers['User-Agent']);
      assert.match(options.headers['Idempotency-Key'], /^lead\/lead_/);
      assert.equal(email.from, 'Flooring Hub <leads@example.test>');
      assert.deepEqual(email.to, ['tsmith@flooringhubnc.com']);
      assert.equal(email.reply_to, validBody.email);
      assert.equal(email.subject, 'New Flooring Hub Lead: hardwood');
      assert.match(email.html, /Kitchen/);
      assert.equal(logged[0].args[1].provider, 'resend');

      assert.equal(parsed(await submit()).duplicate, true);
      assert.equal(fetchCalls.length, 1);
    });

    for (const missing of ['RESEND_API_KEY', 'LEAD_FROM_EMAIL']) {
      it(`falls back to FormSubmit and warns when ${missing} is blank`, async () => {
        process.env[missing] = '  ';
        respondWith(() => reply(200, { success: 'true' }));
        assert.equal((await submit()).statusCode, 200);
        assert.deepEqual(fetchCalls.map(call => call.url), [FORMSUBMIT_URL]);
        assert.equal(logged[0].level, 'warn');
        assert.equal(logged[0].args[1].missing, missing);
        assert.equal(logged[1].args[1].provider, 'formsubmit');
      });
    }

    for (const [status, name] of [[429, 'rate_limit_exceeded'], [500, 'application_error'], [409, 'concurrent_idempotent_requests']]) {
      it(`retries ${name} once with the same idempotency key`, async () => {
        respondWith(() => reply(status, { name }), accepted);
        assert.equal((await submit()).statusCode, 200);
        assert.equal(fetchCalls.length, 2);
        assert.equal(keys()[0], keys()[1]);
        assert.equal(fetchCalls[0].options.body, fetchCalls[1].options.body);
      });
    }

    it('retries a network error and gives up after the second failure', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      respondWith(() => { throw new TypeError('fetch failed'); });
      const pending = submit();
      while (fetchCalls.length < 2) {
        await new Promise(resolve => setImmediate(resolve));
        t.mock.timers.tick(1000);
      }
      assert.equal((await pending).statusCode, 502);
      assert.deepEqual(fetchCalls.map(call => call.url), [RESEND_URL, RESEND_URL]);
      assert.equal(logged[0].args[1].reason, 'network_error');
    });

    for (const [status, name] of [[401, 'validation_error'], [403, 'validation_error'], [422, 'validation_error'], [429, 'daily_quota_exceeded']]) {
      it(`does not retry ${status} ${name}, logs it safely, and lets the visitor resubmit`, async () => {
        respondWith(() => reply(status, { name, message: `refused ${validBody.email}` }));
        const res = await submit();
        assert.equal(res.statusCode, 502);
        assert.deepEqual(fetchCalls.map(call => call.url), [RESEND_URL]);
        assert.equal(logged.length, 1);
        assert.equal(logged[0].level, 'error');
        assert.equal(logged[0].args[1].provider, 'resend');
        assert.equal(logged[0].args[1].status, status);
        assert.equal(logged[0].args[1].reason, name);
        assert.doesNotMatch(JSON.stringify(logged), /homeowner|re_test_key|Kitchen/);

        respondWith(accepted);
        assert.equal(parsed(await submit()).duplicate, false);
        assert.notEqual(keys()[0], keys()[1]);
      });
    }

    it('still delivers when Resend refuses the reply-to address', async () => {
      respondWith(() => reply(422, { name: 'validation_error', message: 'Invalid `reply_to` field.' }), accepted);
      assert.equal((await submit()).statusCode, 200);
      assert.equal(fetchCalls.length, 2);
      assert.equal('reply_to' in fetchCalls[1].email, false);
      assert.match(fetchCalls[1].email.html, /homeowner@example\.com/);
      assert.notEqual(keys()[0], keys()[1]);
    });
  });

  it('reports FormSubmit activation requirements without acknowledging delivery', async () => {
    global.fetch = async (url, options) => {
      fetchCalls.push({ url: String(url), options });
      return { ok: true, status: 200, text: async () => JSON.stringify({ success: false, message: 'Recipient activation required' }) };
    };
    const first = mockRes();
    await handler(mockReq(), first);
    assert.equal(first.statusCode, 503);
    assert.equal(parsed(first).ok, false);
    assert.match(parsed(first).message, /activation/);
    const retry = mockRes();
    await handler(mockReq(), retry);
    assert.equal(retry.statusCode, 503);
    assert.equal(fetchCalls.length, 2, 'failed delivery must remain retryable');
  });
});
