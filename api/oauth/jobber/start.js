/**
 * Initiates the Jobber OAuth flow.
 *
 * Requires authenticated admin access (Bearer JOBBER_ADMIN_TOKEN or signed
 * HttpOnly fh_jobber_admin cookie) and uses the strict canonical SITE_URL
 * redirect URI (never untrusted req.headers.host).
 */

const { createState } = require('../../../lib/jobber-state');
const {
  isAuthenticatedAdmin,
  resolveCanonicalRedirectUri
} = require('../../../lib/jobber-admin-auth');

const JOBBER_AUTHORIZE_URL = 'https://api.getjobber.com/api/oauth/authorize';

function redirectHtml(url) {
  const safe = url.replace(/"/g, '&quot;');
  return [
    '<!doctype html><html><head>',
    '<meta charset="utf-8">',
    '<meta name="robots" content="noindex, nofollow">',
    `<meta http-equiv="refresh" content="0;url=${safe}">`,
    '<title>Redirecting to Jobber&hellip;</title>',
    '</head><body>',
    `<p>Redirecting to Jobber. If nothing happens, <a href="${safe}">click here</a>.</p>`,
    '</body></html>'
  ].join('');
}

function errorPage(res, status, heading, message) {
  const html = [
    '<!doctype html><html lang="en"><head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<title>${heading}</title>`,
    '</head><body>',
    `<h1>${heading}</h1>`,
    `<p>${message}</p>`,
    '<p>This page only starts an OAuth handshake. Website leads are still emailed to Tom either way.</p>',
    '<p><a href="/admin/jobber.html">&larr; Back to the Connect Jobber page</a></p>',
    '</body></html>'
  ].join('');

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(html);
}

module.exports = async (req, res) => {
  const auth = isAuthenticatedAdmin(req);
  if (!auth.ok) {
    return errorPage(
      res,
      401,
      'Admin sign-in required',
      'Sign in with the Flooring Hub admin token on the Connect Jobber page before starting the OAuth handshake.'
    );
  }

  const clientId = process.env.JOBBER_CLIENT_ID;
  let redirectUri;
  try {
    redirectUri = resolveCanonicalRedirectUri();
  } catch (_err) {
    return errorPage(
      res,
      500,
      'Jobber connect is not configured',
      'JOBBER_REDIRECT_URI is invalid. The handshake did not start. Website leads are unchanged.'
    );
  }

  if (!clientId) {
    return errorPage(
      res,
      500,
      'Jobber connect is not configured',
      'JOBBER_CLIENT_ID is not set on this server. Connecting Jobber from the admin page will not work until that env var exists.'
    );
  }

  let state;
  try {
    state = createState();
  } catch (_err) {
    return errorPage(
      res,
      500,
      'Jobber connect is not configured',
      'The OAuth state secret is missing or invalid. The handshake did not start. Website leads are unchanged.'
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state
  });

  const authorizeUrl = `${JOBBER_AUTHORIZE_URL}?${params.toString()}`;

  // Prefer a 302 so curl + browsers both do the right thing.
  res.statusCode = 302;
  res.setHeader('Location', authorizeUrl);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(redirectHtml(authorizeUrl));
};
