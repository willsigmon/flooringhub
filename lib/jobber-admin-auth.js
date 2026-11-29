'use strict';

/**
 * Admin authentication & canonical origin helpers for Jobber OAuth endpoints.
 *
 * Fails closed when JOBBER_ADMIN_TOKEN is unset or shorter than 16 chars.
 * Accepts either:
 *   1. Authorization: Bearer <JOBBER_ADMIN_TOKEN>
 *   2. Signed HttpOnly admin session cookie (fh_jobber_admin) minted via
 *      POST /api/jobber-status after timing-safe token verification.
 */

const crypto = require('crypto');

const ADMIN_COOKIE_NAME = 'fh_jobber_admin';
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_SITE_URL = 'https://www.flooringhubnc.com';

function timingSafeStringEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (a.length !== b.length || a.length === 0) {
    const dummy = Buffer.alloc(Math.max(a.length, 1));
    crypto.timingSafeEqual(dummy, dummy);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function getAdminToken() {
  const token = (process.env.JOBBER_ADMIN_TOKEN || '').trim();
  if (token.length < 16) return null;
  return token;
}

function isAdminAuthConfigured() {
  return getAdminToken() !== null;
}

function base64url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function signSession(payload) {
  const secret = getAdminToken();
  if (!secret) throw new Error('JOBBER_ADMIN_TOKEN is not configured.');
  const encoded = base64url(JSON.stringify(payload));
  const sig = base64url(
    crypto.createHmac('sha256', `fh-jobber-admin:${secret}`).update(encoded).digest()
  );
  return `${encoded}.${sig}`;
}

function verifySessionCookieValue(value) {
  const secret = getAdminToken();
  if (!secret || typeof value !== 'string' || !value.includes('.')) {
    return false;
  }
  const [encoded, sig] = value.split('.', 2);
  if (!encoded || !sig) return false;
  const expectedSig = base64url(
    crypto.createHmac('sha256', `fh-jobber-admin:${secret}`).update(encoded).digest()
  );
  if (!timingSafeStringEqual(sig, expectedSig)) {
    return false;
  }
  let parsed;
  try {
    parsed = JSON.parse(fromBase64url(encoded).toString('utf8'));
  } catch (_err) {
    return false;
  }
  if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
    return false;
  }
  return true;
}

function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function createAdminSessionCookie(options = {}) {
  const token = signSession({ exp: Date.now() + SESSION_TTL_MS });
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const secure = options.secure !== false ? '; Secure' : '';
  return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function clearAdminSessionCookie(options = {}) {
  const secure = options.secure !== false ? '; Secure' : '';
  return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function verifyAdminToken(candidate) {
  const expected = getAdminToken();
  if (!expected) return false;
  return timingSafeStringEqual(String(candidate || '').trim(), expected);
}

function isAuthenticatedAdmin(req) {
  const expected = getAdminToken();
  if (!expected) {
    return { ok: false, reason: 'unconfigured' };
  }

  const headers = (req && req.headers) || {};
  const auth = headers.authorization || headers.Authorization || '';
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const provided = auth.slice(7).trim();
    if (timingSafeStringEqual(provided, expected)) {
      return { ok: true, method: 'bearer' };
    }
    return { ok: false, reason: 'invalid_bearer' };
  }

  const cookies = parseCookies(headers.cookie || headers.Cookie || '');
  if (cookies[ADMIN_COOKIE_NAME] && verifySessionCookieValue(cookies[ADMIN_COOKIE_NAME])) {
    return { ok: true, method: 'cookie' };
  }

  return { ok: false, reason: 'missing_auth' };
}

function getCanonicalSiteOrigin() {
  const configured = (process.env.SITE_URL || DEFAULT_SITE_URL).trim();
  try {
    return new URL(configured).origin;
  } catch (_err) {
    return DEFAULT_SITE_URL;
  }
}

function resolveCanonicalRedirectUri() {
  const explicit = (process.env.JOBBER_REDIRECT_URI || '').trim();
  if (explicit) {
    const parsed = new URL(explicit);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      throw new Error('JOBBER_REDIRECT_URI must use https.');
    }
    return parsed.toString();
  }
  return `${getCanonicalSiteOrigin()}/api/oauth/jobber/callback`;
}

module.exports = {
  ADMIN_COOKIE_NAME,
  DEFAULT_SITE_URL,
  timingSafeStringEqual,
  isAdminAuthConfigured,
  verifyAdminToken,
  createAdminSessionCookie,
  clearAdminSessionCookie,
  isAuthenticatedAdmin,
  getCanonicalSiteOrigin,
  resolveCanonicalRedirectUri
};
