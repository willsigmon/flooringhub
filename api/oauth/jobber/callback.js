/**
 * Jobber OAuth callback.
 *
 * Requires authenticated admin session (Bearer JOBBER_ADMIN_TOKEN or signed
 * HttpOnly fh_jobber_admin cookie), verifies HMAC-signed state, uses strict
 * canonical SITE_URL redirect URI, optionally pins expected Jobber account ID
 * (JOBBER_EXPECTED_ACCOUNT_ID), and stores tokens in KV.
 */

const { verifyState } = require('../../../lib/jobber-state');
const { saveTokens, isConfigured } = require('../../../lib/jobber-tokens');
const {
  publicCallbackError,
  publicCallbackTokenBullet
} = require('../../../lib/jobber-callback-public');
const {
  isAuthenticatedAdmin,
  getCanonicalSiteOrigin,
  resolveCanonicalRedirectUri,
  timingSafeStringEqual
} = require('../../../lib/jobber-admin-auth');

const JOBBER_TOKEN_URL = 'https://api.getjobber.com/api/oauth/token';
const JOBBER_GRAPHQL_URL = 'https://api.getjobber.com/api/graphql';
const DEFAULT_GRAPHQL_VERSION = '2025-01-20';

function page(title, heading, body, accentColor = '#1C1C1E') {
  return [
    '<!doctype html><html lang="en"><head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<title>${title}</title>`,
    '<style>',
    'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;',
    'max-width:640px;margin:64px auto;padding:24px;line-height:1.6;color:#1C1C1E;',
    'background:#F7F4EC}',
    `h1{color:${accentColor};margin:0 0 16px;font-weight:600}`,
    'a{color:#7A6640}',
    'code{background:rgba(0,0,0,0.06);padding:2px 8px;border-radius:4px;font-size:0.92em}',
    '.card{background:#fff;border-radius:12px;padding:28px 32px;',
    'box-shadow:0 12px 40px -20px rgba(0,0,0,0.2)}',
    'ul{padding-left:20px}',
    '</style>',
    '</head><body><div class="card">',
    `<h1>${heading}</h1>`,
    body,
    '</div></body></html>'
  ].join('');
}

function respondHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(html);
}

function errorPage(res, status, kind) {
  const body =
    `<p>${publicCallbackError(kind)}</p>` +
    '<p><a href="/admin/jobber.html">&larr; Back to the Connect Jobber page</a></p>';
  return respondHtml(res, status, page('Jobber connection failed', 'Jobber connection failed', body, '#8A3A2A'));
}

function successPage(res, expiresInSeconds) {
  const body = [
    '<p>Flooring Hub is now connected to your Jobber account.</p>',
    '<p>New website leads are still emailed to Tom first, then copied into Jobber as a Client and Request.</p>',
    '<ul>',
    `<li>${publicCallbackTokenBullet(expiresInSeconds)}</li>`,
    '<li>Tokens are stored in the Vercel-side KV, not the browser.</li>',
    '</ul>',
    '<p><a href="/admin/jobber.html?connected=1">View connection status &rarr;</a></p>'
  ].join('');
  return respondHtml(res, 200, page('Jobber connected', '\u2713 Jobber connected', body, '#2E5C3A'));
}

async function verifyExpectedJobberAccount(accessToken, expectedAccountId) {
  const res = await fetch(JOBBER_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-JOBBER-GRAPHQL-VERSION': process.env.JOBBER_GRAPHQL_VERSION || DEFAULT_GRAPHQL_VERSION
    },
    body: JSON.stringify({ query: '{ account { id } }' }),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) {
    return { ok: false, reason: 'network' };
  }
  const body = await res.json();
  const actualId = body && body.data && body.data.account && body.data.account.id;
  if (!actualId || !timingSafeStringEqual(String(actualId), expectedAccountId)) {
    return { ok: false, reason: 'account_mismatch' };
  }
  return { ok: true };
}

module.exports = async (req, res) => {
  const auth = isAuthenticatedAdmin(req);
  if (!auth.ok) {
    return errorPage(res, 401, 'unauthorized');
  }

  const canonicalOrigin = getCanonicalSiteOrigin();
  const url = new URL(req.url || '/api/oauth/jobber/callback', canonicalOrigin);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jobberError = url.searchParams.get('error');

  if (jobberError) {
    return errorPage(res, 400, 'jobber_denied');
  }

  if (!code) {
    return errorPage(res, 400, 'missing_code');
  }

  if (!state) {
    return errorPage(res, 400, 'missing_state');
  }

  try {
    const stateCheck = verifyState(state);
    if (!stateCheck.valid) {
      return errorPage(res, 400, 'state_invalid');
    }
  } catch (_err) {
    return errorPage(res, 500, 'server');
  }

  const clientId = process.env.JOBBER_CLIENT_ID;
  const clientSecret = process.env.JOBBER_CLIENT_SECRET;
  let redirectUri;
  try {
    redirectUri = resolveCanonicalRedirectUri();
  } catch (_err) {
    return errorPage(res, 500, 'missing_config');
  }

  if (!clientId || !clientSecret) {
    return errorPage(res, 500, 'missing_config');
  }

  if (!isConfigured()) {
    return errorPage(res, 500, 'kv_unconfigured');
  }

  let tokenResponse;
  let tokenRawText;
  try {
    tokenResponse = await fetch(JOBBER_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri
      }).toString(),
      signal: AbortSignal.timeout(8000)
    });
    tokenRawText = await tokenResponse.text();
  } catch (_err) {
    return errorPage(res, 502, 'network');
  }

  let tokenData;
  try {
    tokenData = tokenRawText ? JSON.parse(tokenRawText) : null;
  } catch (_err) {
    tokenData = null;
  }

  if (!tokenResponse.ok || !tokenData) {
    return errorPage(res, 502, 'token_exchange');
  }

  const { access_token, refresh_token, expires_in } = tokenData;
  if (!access_token || !refresh_token) {
    return errorPage(res, 502, 'token_exchange');
  }

  const expectedAccountId = (process.env.JOBBER_EXPECTED_ACCOUNT_ID || '').trim();
  if (expectedAccountId) {
    try {
      const check = await verifyExpectedJobberAccount(access_token, expectedAccountId);
      if (!check.ok) {
        return errorPage(res, check.reason === 'account_mismatch' ? 403 : 502, check.reason);
      }
    } catch (_err) {
      return errorPage(res, 502, 'network');
    }
  }

  const expiresInSeconds = Number(expires_in) || 3600;
  const expiresAt = Date.now() + expiresInSeconds * 1000;

  try {
    await saveTokens({
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresAt
    });
  } catch (_err) {
    return errorPage(res, 500, 'persist');
  }

  return successPage(res, expiresInSeconds);
};
