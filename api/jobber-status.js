/**
 * Jobber connection status & admin session authentication.
 *
 * Protected behind timing-safe JOBBER_ADMIN_TOKEN (Bearer header or signed
 * HttpOnly session cookie). Unauthenticated callers receive 401 without
 * leaking server configuration booleans or token timestamps.
 */

const { loadTokens, isConfigured } = require('../lib/jobber-tokens');
const { readRequestBody, safeJsonParse } = require('../lib/lead-core');
const {
  isAdminAuthConfigured,
  verifyAdminToken,
  createAdminSessionCookie,
  clearAdminSessionCookie,
  isAuthenticatedAdmin
} = require('../lib/jobber-admin-auth');

function respond(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(JSON.stringify(body));
}

function isSecureRequest(req) {
  const proto = req && req.headers && (req.headers['x-forwarded-proto'] || '');
  if (typeof proto === 'string' && proto.startsWith('http:')) return false;
  return process.env.NODE_ENV !== 'test';
}

module.exports = async (req, res) => {
  if (req.method === 'POST') {
    if (!isAdminAuthConfigured()) {
      return respond(res, 503, {
        ok: false,
        authRequired: true,
        message: 'JOBBER_ADMIN_TOKEN is not configured on this server.'
      });
    }

    let rawBody = '';
    if (req.body && typeof req.body === 'object') {
      rawBody = JSON.stringify(req.body);
    } else if (typeof req.body === 'string') {
      rawBody = req.body;
    } else {
      try {
        rawBody = await readRequestBody(req);
      } catch (_err) {
        return respond(res, 400, { ok: false, message: 'Invalid request body.' });
      }
    }

    const parsed = safeJsonParse(rawBody);
    const token = parsed && typeof parsed.token === 'string' ? parsed.token : '';
    if (!verifyAdminToken(token)) {
      return respond(res, 401, { ok: false, authRequired: true, message: 'Invalid admin token.' });
    }

    res.setHeader('Set-Cookie', createAdminSessionCookie({ secure: isSecureRequest(req) }));
    return respond(res, 200, { ok: true, authenticated: true });
  }

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearAdminSessionCookie({ secure: isSecureRequest(req) }));
    return respond(res, 200, { ok: true, authenticated: false });
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return respond(res, 405, { ok: false, message: 'Method not allowed.' });
  }

  const auth = isAuthenticatedAdmin(req);
  if (!auth.ok) {
    return respond(res, 401, {
      ok: false,
      authRequired: true,
      message: 'Admin authentication required.'
    });
  }

  const base = {
    kvConfigured: isConfigured(),
    clientIdConfigured: Boolean(process.env.JOBBER_CLIENT_ID),
    clientSecretConfigured: Boolean(process.env.JOBBER_CLIENT_SECRET),
    stateSecretConfigured: Boolean(
      process.env.JOBBER_STATE_SECRET && process.env.JOBBER_STATE_SECRET.length >= 16
    ),
    accountPinConfigured: Boolean((process.env.JOBBER_EXPECTED_ACCOUNT_ID || '').trim())
  };

  if (!base.kvConfigured) {
    return respond(res, 200, { ...base, connected: false, reason: 'kv_not_configured' });
  }

  let tokens;
  try {
    tokens = await loadTokens();
  } catch (_err) {
    return respond(res, 200, {
      ...base,
      connected: false,
      reason: 'kv_error'
    });
  }

  if (!tokens) {
    return respond(res, 200, { ...base, connected: false });
  }

  const now = Date.now();
  return respond(res, 200, {
    ...base,
    connected: true,
    connectedAt: tokens.connectedAt || null,
    lastRefreshAt: tokens.lastRefreshAt || null,
    accessTokenExpiresAt: tokens.expiresAt || null,
    accessTokenValid: tokens.expiresAt > now,
    millisUntilExpiry: Math.max(0, tokens.expiresAt - now)
  });
};
