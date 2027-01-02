'use strict';

// Shared by /api/lead and scripts/check-lead-config.js so the check reports
// the same provider the deployed handler would pick.

const RESEND_USER_AGENT = 'flooringhub-lead/1.0';

function readEnv(env, name) {
  return String(env[name] || '').trim();
}

function getDeliveryConfig(env = process.env) {
  const apiKey = readEnv(env, 'RESEND_API_KEY');
  const fromEmail = readEnv(env, 'LEAD_FROM_EMAIL') || readEnv(env, 'RESEND_FROM_EMAIL');
  const missing = [];
  if (!apiKey) missing.push('RESEND_API_KEY');
  if (!fromEmail) missing.push('LEAD_FROM_EMAIL');

  return {
    provider: missing.length ? 'formsubmit' : 'resend',
    apiKey,
    fromEmail,
    missing
  };
}

module.exports = { RESEND_USER_AGENT, getDeliveryConfig };
