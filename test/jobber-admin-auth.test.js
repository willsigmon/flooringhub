'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const statusHandler = require('../api/jobber-status');
const startHandler = require('../api/oauth/jobber/start');
const callbackHandler = require('../api/oauth/jobber/callback');
const { createState } = require('../lib/jobber-state');

const TEST_ADMIN_TOKEN = 'super-secret-admin-token-2026';
const TEST_STATE_SECRET = 'state-secret-key-at-least-16-chars';

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    end(payload) {
      this.body = String(payload || '');
    }
  };
}

describe('Jobber OAuth admin auth & takeover protection', () => {
  const envBackup = {};
  const keys = [
    'JOBBER_ADMIN_TOKEN',
    'JOBBER_CLIENT_ID',
    'JOBBER_CLIENT_SECRET',
    'JOBBER_STATE_SECRET',
    'JOBBER_REDIRECT_URI',
    'JOBBER_EXPECTED_ACCOUNT_ID',
    'SITE_URL',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN'
  ];
  const origFetch = global.fetch;

  beforeEach(() => {
    for (const k of keys) envBackup[k] = process.env[k];
    process.env.JOBBER_ADMIN_TOKEN = TEST_ADMIN_TOKEN;
    process.env.JOBBER_CLIENT_ID = 'client-123';
    process.env.JOBBER_CLIENT_SECRET = 'secret-456';
    process.env.JOBBER_STATE_SECRET = TEST_STATE_SECRET;
    process.env.SITE_URL = 'https://www.flooringhubnc.com';
    delete process.env.JOBBER_REDIRECT_URI;
    delete process.env.JOBBER_EXPECTED_ACCOUNT_ID;
  });

  afterEach(() => {
    global.fetch = origFetch;
    for (const k of keys) {
      if (envBackup[k] === undefined) delete process.env[k];
      else process.env[k] = envBackup[k];
    }
  });

  it('blocks unauthenticated GET /api/jobber-status without leaking config booleans', async () => {
    const res = mockRes();
    await statusHandler({ method: 'GET', headers: {} }, res);
    assert.equal(res.statusCode, 401);
    const body = JSON.parse(res.body);
    assert.equal(body.authRequired, true);
    assert.equal('kvConfigured' in body, false);
    assert.equal('clientIdConfigured' in body, false);
  });

  it('mints signed HttpOnly admin cookie on valid POST /api/jobber-status and accepts it on GET', async () => {
    const postRes = mockRes();
    await statusHandler(
      { method: 'POST', headers: {}, body: { token: TEST_ADMIN_TOKEN } },
      postRes
    );
    assert.equal(postRes.statusCode, 200);
    const setCookie = postRes.headers['set-cookie'];
    assert.match(setCookie, /^fh_jobber_admin=/);
    assert.match(setCookie, /HttpOnly/);

    const cookiePair = setCookie.split(';')[0];
    const getRes = mockRes();
    await statusHandler(
      { method: 'GET', headers: { cookie: cookiePair } },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    const body = JSON.parse(getRes.body);
    assert.equal(body.clientIdConfigured, true);
  });

  it('blocks unauthenticated /api/oauth/jobber/start and ignores spoofed Host header when authenticated', async () => {
    const unauthRes = mockRes();
    await startHandler({ method: 'GET', headers: { host: 'attacker.example' } }, unauthRes);
    assert.equal(unauthRes.statusCode, 401);

    const authRes = mockRes();
    await startHandler(
      {
        method: 'GET',
        headers: {
          host: 'attacker.example',
          authorization: `Bearer ${TEST_ADMIN_TOKEN}`
        }
      },
      authRes
    );
    assert.equal(authRes.statusCode, 302);
    const loc = new URL(authRes.headers.location);
    assert.equal(
      loc.searchParams.get('redirect_uri'),
      'https://www.flooringhubnc.com/api/oauth/jobber/callback'
    );
  });

  it('rejects callback when Jobber account ID does not match JOBBER_EXPECTED_ACCOUNT_ID', async () => {
    process.env.JOBBER_EXPECTED_ACCOUNT_ID = 'Z2lkOi8vSm9iYmVyL0FjY291bnQvOTk5';
    process.env.UPSTASH_REDIS_REST_URL = 'https://kv.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'kv-token';

    let kvSaved = false;
    global.fetch = async (url) => {
      if (String(url).includes('/oauth/token')) {
        return {
          ok: true,
          text: async () => JSON.stringify({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600 })
        };
      }
      if (String(url).includes('/graphql')) {
        return {
          ok: true,
          json: async () => ({ data: { account: { id: 'wrong-attacker-account' } } })
        };
      }
      kvSaved = true;
      return { ok: true, json: async () => ({ result: 'OK' }) };
    };

    const state = createState();
    const res = mockRes();
    await callbackHandler(
      {
        url: `/api/oauth/jobber/callback?code=valid-code&state=${encodeURIComponent(state)}`,
        headers: { authorization: `Bearer ${TEST_ADMIN_TOKEN}` }
      },
      res
    );
    assert.equal(res.statusCode, 403);
    assert.match(res.body, /pinned Flooring Hub account ID/);
    assert.equal(kvSaved, false);
  });
});

describe('POST /api/lead security hardening (Origin, Turnstile, reply_to)', () => {
  const leadHandler = require('../api/lead');
  const { resetCaches } = require('../lib/lead-core');
  const origFetch = global.fetch;
  const savedEnv = {};
  const envKeys = ['RESEND_API_KEY', 'LEAD_FROM_EMAIL', 'TURNSTILE_SECRET_KEY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN'];

  beforeEach(() => {
    resetCaches();
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    global.fetch = origFetch;
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  function streamReq(bodyObj, headers = {}) {
    const { Readable } = require('stream');
    const req = Readable.from([JSON.stringify(bodyObj)]);
    req.method = 'POST';
    req.headers = { 'x-forwarded-for': '203.0.113.42', ...headers };
    return req;
  }

  it('rejects disallowed Origin header with 403', async () => {
    const res = mockRes();
    await leadHandler(
      streamReq({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', service: 'hardwood' }, { origin: 'https://evil.example' }),
      res
    );
    assert.equal(res.statusCode, 403);
  });

  it('requires valid Turnstile token when TURNSTILE_SECRET_KEY is configured and sends reply_to to Resend', async () => {
    process.env.RESEND_API_KEY = 're_test_123';
    process.env.LEAD_FROM_EMAIL = 'Flooring Hub <leads@flooringhubnc.com>';
    process.env.TURNSTILE_SECRET_KEY = 'ts_secret_123';

    const missingTsRes = mockRes();
    await leadHandler(
      streamReq({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', service: 'hardwood' }, { origin: 'https://www.flooringhubnc.com' }),
      missingTsRes
    );
    assert.equal(missingTsRes.statusCode, 400);

    let resendBody = null;
    global.fetch = async (url, opts) => {
      if (String(url).includes('turnstile/v0/siteverify')) {
        return { ok: true, json: async () => ({ success: true }) };
      }
      if (String(url).includes('api.resend.com')) {
        resendBody = JSON.parse(opts.body);
        return { ok: true, text: async () => JSON.stringify({ id: 'email_1' }) };
      }
      throw new Error(`Unexpected fetch ${url}`);
    };

    const okRes = mockRes();
    await leadHandler(
      streamReq({
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'jane@example.com',
        service: 'hardwood',
        turnstileToken: 'valid-ts-token'
      }, { origin: 'https://www.flooringhubnc.com' }),
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(resendBody.reply_to, 'jane@example.com');
  });
});
