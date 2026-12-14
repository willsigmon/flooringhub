'use strict';

const crypto = require('crypto');

const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 4;
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const MAX_DETAILS_CHARS = 500;
const KV_TIMEOUT_MS = 2500;

const dedupeCache = createWindowCache(DEDUPE_WINDOW_MS);
const rateLimitCache = createWindowCache(RATE_WINDOW_MS);

// Each cache has one fixed lifetime. With chronological writes, Map iteration
// can stop at the first live entry instead of visiting every recent visitor.
function createWindowCache(windowMs) {
  const entries = new Map();
  let oldestAt = Infinity;
  let lastAt = -Infinity;
  let ordered = true;

  function trackTime(at) {
    oldestAt = Math.min(oldestAt, at);
    if (at < lastAt) ordered = false;
    lastAt = at;
  }

  return {
    get(key) { return entries.get(key); },
    set(key, entry) {
      trackTime(entry.at);
      // Map.set alone would leave a refreshed key in its old position.
      entries.delete(key);
      entries.set(key, entry);
    },
    clear() {
      entries.clear();
      oldestAt = Infinity;
      lastAt = -Infinity;
      ordered = true;
    },
    cleanup(now) {
      // Refreshing the oldest key can leave this bound early, but never late.
      if (now - oldestAt <= windowMs) return;
      oldestAt = Infinity;

      // A backdated write or wall-clock rollback can put an older entry
      // behind a live one. Recheck order while scanning those survivors.
      const scanAll = !ordered;
      if (scanAll) {
        lastAt = -Infinity;
        ordered = true;
      }
      for (const [key, entry] of entries) {
        if (now - entry.at > windowMs) {
          entries.delete(key);
        } else if (scanAll) {
          trackTime(entry.at);
        } else {
          oldestAt = entry.at;
          break;
        }
      }
    }
  };
}

function resetCaches() {
  dedupeCache.clear();
  rateLimitCache.clear();
}

function getKvConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

async function kvPipeline(cfg, commands) {
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(KV_TIMEOUT_MS)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_err) {
    return null;
  }
}

function hashKey(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 32);
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:') {
      if (
        parsed.hostname === 'www.flooringhubnc.com' ||
        parsed.hostname === 'flooringhubnc.com' ||
        parsed.hostname.endsWith('.vercel.app')
      ) {
        return true;
      }
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch (_err) {
    return false;
  }
  return false;
}

function jsonResponse(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.end(payload);
}

function getClientIp(req) {
  const forwardHeader =
    req.headers['x-vercel-forwarded-for'] ||
    req.headers['x-forwarded-for'] ||
    req.headers['x-real-ip'];
  if (typeof forwardHeader === 'string') {
    return forwardHeader.split(',')[0].trim();
  }
  return req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : 'unknown';
}

function sanitizeText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeEmail(value) {
  return sanitizeText(value).toLowerCase();
}

function normalizePhone(value) {
  return sanitizeText(value).replace(/\D/g, '');
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', chunk => {
      body += chunk;
      if (body.length > 256000) {
        reject(new Error('Body too large.'));
      }
    });

    req.on('end', () => {
      resolve(body || '');
    });

    req.on('error', (error) => {
      reject(error);
    });
  });
}

function safeJsonParse(rawBody) {
  if (!rawBody) {
    return {};
  }

  try {
    return JSON.parse(rawBody);
  } catch (_error) {
    return null;
  }
}

function isRateLimited(identifier) {
  const now = Date.now();
  let entry = rateLimitCache.get(identifier);
  if (!entry || now - entry.at > RATE_WINDOW_MS) {
    entry = { at: now, count: 0 };
    rateLimitCache.set(identifier, entry);
  }

  // Further hits count against the same window without moving its start.
  if (entry.count >= RATE_LIMIT_MAX) return true;
  entry.count += 1;
  return false;
}

async function isRateLimitedDurable(identifier) {
  const cfg = getKvConfig();
  if (!cfg) return isRateLimited(identifier);

  const key = `fh:lead:rl:${hashKey(identifier)}`;
  const result = await kvPipeline(cfg, [
    ['INCR', key],
    ['PEXPIRE', key, String(RATE_WINDOW_MS), 'NX']
  ]);
  if (Array.isArray(result) && result[0] && typeof result[0].result === 'number') {
    return result[0].result > RATE_LIMIT_MAX;
  }
  return isRateLimited(identifier);
}

function leadSignature(payload) {
  return JSON.stringify([
    payload.service || '',
    payload.firstName || '',
    payload.lastName || '',
    payload.phone || ''
  ]);
}

function sameLeadSignature(left, right) {
  return (
    left.service === right.service &&
    left.firstName === right.firstName &&
    left.lastName === right.lastName &&
    left.phone === right.phone
  );
}

function isDuplicate(key, payload) {
  const now = Date.now();
  const previous = dedupeCache.get(key);

  if (previous && (now - previous.at) <= DEDUPE_WINDOW_MS) {
    return sameLeadSignature(previous, payload);
  }

  return false;
}

async function isDuplicateDurable(key, payload) {
  const cfg = getKvConfig();
  if (!cfg) return isDuplicate(key, payload);

  const kvKey = `fh:lead:dup:${hashKey(key)}`;
  const result = await kvPipeline(cfg, [['GET', kvKey]]);
  if (Array.isArray(result) && result[0] && !result[0].error) {
    if (result[0].result === null || result[0].result === undefined) {
      return isDuplicate(key, payload);
    }
    return String(result[0].result) === leadSignature(payload);
  }
  return isDuplicate(key, payload);
}

function rememberLead(key, payload, at = Date.now()) {
  // Keep only what sameLeadSignature compares, not the full request metadata.
  const { service, firstName, lastName, phone } = payload;
  dedupeCache.set(key, { service, firstName, lastName, phone, at });
}

async function rememberLeadDurable(key, payload, at = Date.now()) {
  rememberLead(key, payload, at);
  const cfg = getKvConfig();
  if (!cfg) return;

  const kvKey = `fh:lead:dup:${hashKey(key)}`;
  await kvPipeline(cfg, [['SET', kvKey, leadSignature(payload), 'PX', String(DEDUPE_WINDOW_MS)]]);
}

function cleanupCaches(now = Date.now()) {
  dedupeCache.cleanup(now);
  rateLimitCache.cleanup(now);
}

function validateLead(payload) {
  const errors = [];
  if (!payload.firstName) errors.push('firstName is required.');
  if (!payload.lastName) errors.push('lastName is required.');
  if (!payload.email) errors.push('email is required.');
  if (!payload.service) errors.push('service is required.');

  if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    errors.push('Invalid email.');
  }

  if (payload.phone && payload.phone.length && payload.phone.length < 10) {
    errors.push('phone must be at least 10 digits.');
  }

  if (payload.details && payload.details.length > MAX_DETAILS_CHARS) {
    errors.push(`Project details must be ${MAX_DETAILS_CHARS} characters or fewer.`);
  }

  return errors;
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createLeadPayload(body, req) {
  const firstName = sanitizeText(body.firstName);
  const lastName = sanitizeText(body.lastName);
  const email = normalizeEmail(body.email);
  const phone = normalizePhone(body.phone);
  const details = sanitizeText(body.details);
  const service = sanitizeText(body.service);
  const utm = {
    source: sanitizeText(body.utm_source),
    medium: sanitizeText(body.utm_medium),
    campaign: sanitizeText(body.utm_campaign),
    content: sanitizeText(body.utm_content),
    term: sanitizeText(body.utm_term),
    page: sanitizeText(body.leadPage),
    button: sanitizeText(body.leadButton)
  };

  return {
    firstName,
    lastName,
    email,
    phone,
    details,
    service,
    utm,
    meta: {
      source: sanitizeText(body.leadSource) || 'website',
      clientIp: getClientIp(req),
      referrer: sanitizeText(req.headers.referer || ''),
      userAgent: sanitizeText(req.headers['user-agent'] || ''),
      submittedAt: new Date().toISOString(),
      page: sanitizeText(req.headers['x-forwarded-host'] || req.headers.host || '')
    }
  };
}

function clearHoneypot(body) {
  return sanitizeText(body.hp || body.leadHoneypot || '') === '';
}

function dedupeKeyFor(payload, clientId) {
  return `${payload.email || 'noemail'}|${payload.phone || 'nophone'}|${clientId}`;
}

module.exports = {
  RATE_WINDOW_MS,
  RATE_LIMIT_MAX,
  DEDUPE_WINDOW_MS,
  MAX_DETAILS_CHARS,
  resetCaches,
  isAllowedOrigin,
  jsonResponse,
  getClientIp,
  sanitizeText,
  normalizeEmail,
  normalizePhone,
  readRequestBody,
  safeJsonParse,
  isRateLimited,
  isRateLimitedDurable,
  isDuplicate,
  isDuplicateDurable,
  rememberLead,
  rememberLeadDurable,
  cleanupCaches,
  validateLead,
  escapeHtml,
  createLeadPayload,
  clearHoneypot,
  dedupeKeyFor
};
