'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { checkLeadConfig } = require('../scripts/check-lead-config');

const KEY = 're_secret_value';
const env = { RESEND_API_KEY: KEY, LEAD_FROM_EMAIL: 'Flooring Hub <leads@mail.example.test>' };
const sendOnly = [401, { name: 'restricted_api_key' }];
const domains = (...data) => [200, { has_more: false, data }];

async function check({ vars = env, replies = [], dns = { Status: 0, Answer: [{ type: 16 }] } } = {}) {
  const calls = [];
  const lookups = [];
  const result = await checkLeadConfig({
    env: vars,
    fetchImpl: async (url, options) => {
      assert.equal(options.method, 'GET');
      if (url.startsWith('https://cloudflare-dns.com/')) {
        assert.equal(options.headers.Authorization, undefined);
        lookups.push(url);
        return { ok: true, status: 200, json: async () => dns };
      }
      calls.push(url);
      assert.match(url, /^https:\/\/api\.resend\.com\/domains\?/);
      const [status, body] = replies[calls.length - 1];
      return { ok: status === 200, status, json: async () => body };
    }
  });
  const output = result.lines.join('\n');
  assert.doesNotMatch(output, /secret_value/);
  return { ok: result.ok, output, calls, lookups };
}

describe('scripts/check-lead-config', () => {
  it('names the missing variable and the FormSubmit fallback', async () => {
    const result = await check({ vars: { LEAD_FROM_EMAIL: env.LEAD_FROM_EMAIL } });
    assert.equal(result.ok, false);
    assert.match(result.output, /would use: formsubmit/);
    assert.match(result.output, /Missing RESEND_API_KEY\./);
    assert.equal(result.calls.length, 0);
  });

  it('accepts a sending-only key when the DKIM record exists', async () => {
    const result = await check({ replies: [sendOnly] });
    assert.equal(result.ok, true);
    assert.match(result.output, /would use: resend/);
    assert.match(result.lookups[0], /name=resend\._domainkey\.mail\.example\.test&/);
  });

  it('fails a sending-only key when the DKIM record is missing or the lookup fails', async () => {
    for (const Status of [0, 2, 3]) {
      assert.equal((await check({ replies: [sendOnly], dns: { Status } })).ok, false);
    }
  });

  it('reads domain status across pages with a full-access key', async () => {
    const result = await check({
      replies: [
        [200, { has_more: true, data: [{ id: 'd1', name: 'example.test', status: 'verified' }] }],
        domains({ id: 'd2', name: 'mail.example.test', status: 'verified' })
      ]
    });
    assert.equal(result.ok, true);
    assert.match(result.calls[1], /after=d1/);
    assert.match(result.output, /mail\.example\.test is verified/);
  });

  it('fails for unverified, absent, or non-sending domains', async () => {
    for (const reply of [
      domains({ name: 'mail.example.test', status: 'pending' }),
      domains({ name: 'example.test', status: 'verified' }),
      domains({ name: 'mail.example.test', status: 'verified', capabilities: { sending: 'disabled' } })
    ]) {
      assert.equal((await check({ replies: [reply] })).ok, false);
    }
  });

  it('fails for invalid, inactive, or malformed keys', async () => {
    assert.equal((await check({ replies: [[400, { name: 'validation_error' }]] })).ok, false);
    assert.equal((await check({ replies: [[403, { name: 'restricted_api_key' }]] })).ok, false);
    const quoted = await check({ vars: { ...env, RESEND_API_KEY: `"${KEY}"` } });
    assert.equal(quoted.ok, false);
    assert.equal(quoted.calls.length, 0);
  });

  it('fails for unusable senders and for Turnstile being switched on', async () => {
    for (const vars of [
      { ...env, LEAD_FROM_EMAIL: 'onboarding@resend.dev' },
      { ...env, LEAD_FROM_EMAIL: '"leads@mail.example.test"' },
      { ...env, TURNSTILE_SECRET_KEY: 'set' }
    ]) {
      assert.equal((await check({ vars, replies: [sendOnly] })).ok, false);
    }
  });
});
