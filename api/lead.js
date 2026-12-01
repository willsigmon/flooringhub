const {
  jsonResponse,
  getClientIp,
  readRequestBody,
  safeJsonParse,
  isAllowedOrigin,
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
} = require('../lib/lead-core');
const {
  publicLeadSuccess,
  publicLeadFailure,
  classifyDeliveryError,
  deliveryStatusCode
} = require('../lib/lead-public-response');
const { isSyncConfigured, createJobberRequest } = require('../lib/jobber-client');

// Tom confirmed this recipient on October 2, 2026. Old destination env vars
// cannot redirect inquiries to a webhook or another mailbox.
const LEAD_RECIPIENT = 'tsmith@flooringhubnc.com';
const OUTBOUND_TIMEOUT_MS = 8000;
// FormSubmit answers server-side posts slowly (35-90s observed Dec 1, 2026),
// so the 8s default aborted every lead. Give it most of the function budget.
const FORMSUBMIT_TIMEOUT_MS = 50000;

async function verifyTurnstile(token, clientIp) {
  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return { ok: true, skipped: true };
  }
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) {
    return { ok: false, message: 'Please complete the spam check and try again.' };
  }

  const params = new URLSearchParams();
  params.set('secret', secret);
  params.set('response', cleanToken);
  if (clientIp && clientIp !== 'unknown') {
    params.set('remoteip', clientIp);
  }

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS)
    });
    if (!response.ok) {
      return { ok: false, message: 'Spam check could not be verified. Please try again.' };
    }
    const result = await response.json();
    if (!result || result.success !== true) {
      return { ok: false, message: 'Spam check expired or failed. Please try again.' };
    }
    return { ok: true };
  } catch (_err) {
    return { ok: false, message: 'Spam check timed out. Please try again.' };
  }
}

async function sendEmail(payload) {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.LEAD_FROM_EMAIL || process.env.RESEND_FROM_EMAIL;
  const toEmail = LEAD_RECIPIENT;

  if (!apiKey || !fromEmail) {
    return { skipped: true };
  }

  const safeFirstName = escapeHtml(payload.firstName);
  const safeLastName = escapeHtml(payload.lastName);
  const safeEmail = escapeHtml(payload.email);
  const safePhone = escapeHtml(payload.phone || 'N/A');
  const safeService = escapeHtml(payload.service || 'N/A');
  const safeDetails = escapeHtml(payload.details || 'N/A');
  const safeUtm = escapeHtml(JSON.stringify(payload.utm || {}));
  const subjectService = payload.service ? String(payload.service).replace(/[\r\n]+/g, ' ').slice(0, 120) : 'General Inquiry';

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      reply_to: payload.email,
      subject: `New Flooring Hub Lead: ${subjectService}`,
      html: `<p><strong>Name:</strong> ${safeFirstName} ${safeLastName}</p><p><strong>Email:</strong> ${safeEmail}</p><p><strong>Phone:</strong> ${safePhone}</p><p><strong>Service:</strong> ${safeService}</p><p><strong>Project details:</strong> ${safeDetails}</p><p><strong>UTM:</strong> ${safeUtm}</p>`
    }),
    signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS)
  });

  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(responseText || 'Resend request failed.');
  }

  return { ok: true };
}

async function postToFormSubmit(payload) {
  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(LEAD_RECIPIENT)}`;
  const formBody = new URLSearchParams({
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email,
    phone: payload.phone || '',
    service: payload.service || '',
    details: payload.details || '',
    leadId: payload.id || '',
    utm_source: payload.utm?.source || '',
    utm_medium: payload.utm?.medium || '',
    utm_campaign: payload.utm?.campaign || '',
    utm_content: payload.utm?.content || '',
    utm_term: payload.utm?.term || '',
    lead_page: payload.utm?.page || '',
    lead_button: payload.utm?.button || '',
    source: payload.meta?.source || 'website',
    submittedAt: payload.meta?.submittedAt || '',
    _subject: `New Flooring Hub Lead: ${payload.service || 'General Inquiry'}`,
    _template: 'table',
    _captcha: 'false',
    _replyto: payload.email
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://www.flooringhubnc.com',
      Referer: 'https://www.flooringhubnc.com/',
      'User-Agent': 'Mozilla/5.0 (compatible; FlooringHubLeadBot/1.0; +https://www.flooringhubnc.com)'
    },
    body: formBody.toString(),
    signal: AbortSignal.timeout(FORMSUBMIT_TIMEOUT_MS)
  });

  const responseText = await response.text();
  let responseBody = {};

  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch (_error) {
      responseBody = { message: responseText };
    }
  }

  if (!response.ok) {
    throw new Error(responseBody.message || `FormSubmit request failed: ${response.status}`);
  }

  if (String(responseBody.success).toLowerCase() !== 'true') {
    const message = responseBody.message || 'FormSubmit rejected the lead.';
    if (/activation/i.test(message)) {
      const activationError = new Error('Lead email delivery needs one-time activation.');
      activationError.code = 'FORMSUBMIT_ACTIVATION_REQUIRED';
      throw activationError;
    }

    throw new Error(message);
  }

  return { ok: true, response: responseBody };
}

async function deliverLead(payload) {
  const emailResult = await sendEmail(payload);
  if (!emailResult.skipped) {
    return { ok: true, name: 'resend' };
  }

  // Existing no-secret email route. Do not report success until accepted;
  // an unactivated recipient still gets the explicit activation error.
  const formSubmitResult = await postToFormSubmit(payload);
  return { ok: true, name: 'formsubmit', response: formSubmitResult.response || null };
}

// Total time the Jobber copy may add to a submission. Email has already been
// accepted by then, so running out of time only skips the Jobber copy.
const JOBBER_SYNC_BUDGET_MS = 6000;

// Secondary copy of an already-delivered lead into Jobber. Never throws: the
// email to Tom is the record, and a Jobber outage must not fail the submission.
async function syncLeadToJobber(payload, options = {}) {
  if (!isSyncConfigured()) {
    return { ok: false, skipped: true };
  }

  let timer;
  const budget = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Jobber sync ran out of time.');
      error.code = 'JOBBER_TIMEOUT';
      reject(error);
    }, options.budgetMs || JOBBER_SYNC_BUDGET_MS);
  });

  try {
    const create = options.createJobberRequest || createJobberRequest;
    const result = await Promise.race([create(payload, options), budget]);
    return { ok: true, ...result };
  } catch (error) {
    // Log the failure kind and lead id only; no customer contact details.
    console.error('[lead] Jobber sync failed', { leadId: payload.id, code: error.code || 'JOBBER_UNKNOWN' });
    return { ok: false, code: error.code || 'JOBBER_UNKNOWN' };
  } finally {
    clearTimeout(timer);
  }
}

async function handler(req, res) {
  cleanupCaches();

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return jsonResponse(res, 200, { ok: true });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return jsonResponse(res, 405, { ok: false, message: 'Method not allowed.' });
  }

  const origin = req.headers && req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse(res, 403, { ok: false, message: 'Origin not allowed.' });
  }

  try {
    const rawBody = await readRequestBody(req);
    const body = safeJsonParse(rawBody);
    if (body === null) {
      return jsonResponse(res, 400, { ok: false, message: 'Invalid JSON body.' });
    }

    const payload = createLeadPayload(body, req);
    const clientId = getClientIp(req);

    if (!clearHoneypot(body)) {
      return jsonResponse(res, 400, { ok: false, message: 'Submission blocked.' });
    }

    const errors = validateLead(payload);
    if (errors.length > 0) {
      return jsonResponse(res, 400, { ok: false, errors, message: 'Please fix the highlighted fields and try again.' });
    }

    const turnstileToken = body.turnstileToken || body['cf-turnstile-response'] || '';
    const turnstileCheck = await verifyTurnstile(turnstileToken, clientId);
    if (!turnstileCheck.ok) {
      return jsonResponse(res, 400, { ok: false, message: turnstileCheck.message });
    }

    const rateLimited = await isRateLimitedDurable(clientId);
    if (rateLimited) {
      return jsonResponse(res, 429, { ok: false, message: 'Too many submissions. Please wait a minute before trying again.' });
    }

    const dedupeKey = dedupeKeyFor(payload, clientId);
    const duplicate = await isDuplicateDurable(dedupeKey, payload);
    if (duplicate) {
      return jsonResponse(res, 200, publicLeadSuccess('duplicate'));
    }

    const normalizedPayload = {
      ...payload,
      id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    };

    try {
      await deliverLead(normalizedPayload);
    } catch (integrationError) {
      const kind = classifyDeliveryError(integrationError);
      return jsonResponse(res, deliveryStatusCode(kind), publicLeadFailure(kind));
    }

    // Email reached Tom, so the lead is safe: remember it before the Jobber
    // copy so a Jobber problem can never cause a duplicate email on retry.
    await rememberLeadDurable(dedupeKey, payload);
    // Awaited because Vercel may freeze the function once the response ends.
    await syncLeadToJobber(normalizedPayload);
    return jsonResponse(res, 200, publicLeadSuccess('ok'));
  } catch (_error) {
    return jsonResponse(res, 500, publicLeadFailure('server'));
  }
}

module.exports = handler;
module.exports.deliverLead = deliverLead;
module.exports.syncLeadToJobber = syncLeadToJobber;
module.exports.verifyTurnstile = verifyTurnstile;
