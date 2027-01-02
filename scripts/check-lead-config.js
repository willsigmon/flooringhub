'use strict';

// node --env-file=.env.local scripts/check-lead-config.js
// Reports which provider /api/lead would use with the current environment.
// Makes only read-only calls (GET /domains and a DNS lookup), sends no email,
// and never prints the API key.
const { RESEND_USER_AGENT, getDeliveryConfig } = require('../lib/lead-delivery-config');

const TIMEOUT_MS = 8000;
const ADDRESS = /^[^\s@<>"',;]+@((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})$/i;

function senderDomain(fromEmail) {
  const named = /^[^<>@]*<([^<>]+)>$/.exec(fromEmail);
  const match = ADDRESS.exec(named ? named[1].trim() : fromEmail);
  return match ? match[1].toLowerCase() : null;
}

async function listDomains(apiKey, fetchImpl) {
  const domains = [];
  let after = '';
  for (;;) {
    const query = `limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    const response = await fetchImpl(`https://api.resend.com/domains?${query}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, 'User-Agent': RESEND_USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const body = (await response.json().catch(() => null)) || {};
    if (!response.ok || !Array.isArray(body.data)) {
      return { ok: false, status: response.status, name: body.name };
    }
    domains.push(...body.data);
    if (!body.has_more || body.data.length === 0) return { ok: true, domains };
    after = body.data[body.data.length - 1].id;
  }
}

// DNS over HTTPS, because some local resolvers drop TXT records.
async function hasTxtRecord(name, fetchImpl) {
  const response = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${name}&type=TXT`, {
    method: 'GET',
    headers: { Accept: 'application/dns-json' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const body = response.ok ? await response.json() : {};
  // 0 is success and 3 is NXDOMAIN. Anything else is a failed lookup.
  if (body.Status !== 0 && body.Status !== 3) throw new Error('DNS lookup failed.');
  return (body.Answer || []).some(answer => answer.type === 16);
}

async function checkLeadConfig({ env = process.env, fetchImpl = fetch } = {}) {
  const lines = [];
  let ok = true;
  const pass = text => lines.push(`ok    ${text}`);
  const warn = text => lines.push(`warn  ${text}`);
  const fail = text => { ok = false; lines.push(`FAIL  ${text}`); };
  const done = () => ({ ok, lines });

  const { provider, apiKey, fromEmail, missing } = getDeliveryConfig(env);
  lines.push(`Provider /api/lead would use: ${provider}`);

  if (String(env.TURNSTILE_SECRET_KEY || '').trim()) {
    fail('TURNSTILE_SECRET_KEY is set, but the quote form sends no Turnstile token, so every lead is rejected.');
  }
  if (missing.length) {
    fail(`Missing ${missing.join(' and ')}. Leads would go through FormSubmit.`);
  }

  let domain = null;
  if (fromEmail) {
    domain = senderDomain(fromEmail);
    if (!domain) {
      fail('The sender must look like leads@example.com or Flooring Hub <leads@example.com>.');
    } else if (domain === 'resend.dev') {
      fail('resend.dev is a sandbox sender and cannot deliver to Tom. Use a verified domain.');
      domain = null;
    } else {
      pass(`Sender domain is ${domain}.`);
    }
  }

  if (!apiKey) return done();
  if (!/^re_[A-Za-z0-9_-]+$/.test(apiKey)) {
    fail('RESEND_API_KEY does not look like a Resend key. Check for quotes or a pasted label.');
    return done();
  }

  let result;
  try {
    result = await listDomains(apiKey, fetchImpl);
  } catch (_error) {
    fail('Could not reach the Resend API.');
    return done();
  }

  if (result.ok) {
    warn('RESEND_API_KEY has full access. A sending-only key limited to the sender domain is safer.');
    if (!domain) return done();
    const found = result.domains.find(entry => String(entry.name).toLowerCase() === domain);
    if (!found) {
      fail(`${domain} is not in this Resend account. The sender domain must match a verified domain exactly.`);
    } else if (found.capabilities && found.capabilities.sending === 'disabled') {
      fail(`Sending is disabled for ${domain} in Resend.`);
    } else if (found.status === 'verified') {
      pass(`${domain} is verified in Resend.`);
    } else {
      fail(`${domain} has Resend status "${found.status}". Wait for "verified".`);
    }
    return done();
  }

  // Resend also uses this error name, with 403, for an inactive key.
  if (result.status === 401 && result.name === 'restricted_api_key') {
    pass('Resend accepted RESEND_API_KEY as a sending-only key.');
    if (!domain) return done();
    let hasDkim;
    try {
      hasDkim = await hasTxtRecord(`resend._domainkey.${domain}`, fetchImpl);
    } catch (_error) {
      fail(`DNS lookup for ${domain} failed. Try again.`);
      return done();
    }
    if (hasDkim) {
      warn(`Found a Resend DKIM record for ${domain}. A sending-only key cannot read verification status, so confirm "verified" at https://resend.com/domains.`);
    } else {
      fail(`No Resend DKIM record found for ${domain}.`);
    }
    return done();
  }

  if ([400, 401, 403].includes(result.status)) {
    fail(`Resend rejected RESEND_API_KEY (HTTP ${result.status}).`);
  } else {
    fail(`Resend returned HTTP ${result.status}. Try again.`);
  }
  return done();
}

if (require.main === module) {
  checkLeadConfig().then(({ ok, lines }) => {
    console.log(lines.join('\n'));
    process.exitCode = ok ? 0 : 1;
  });
}

module.exports = { checkLeadConfig };
