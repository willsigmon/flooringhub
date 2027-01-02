# Flooring Hub

Marketing and service website for Flooring Hub (Raleigh, NC). Production (`flooringhubnc.com`) is the static HTML on `main`. Do not treat preview or Next.js leftover branches as production.

## Platform & stack

- **Platform:** Static HTML/CSS/JS at the repo root
- **Serverless:** Vercel functions in `api/` for lead intake, Jobber OAuth, and OG images
- **Hosting:** Vercel (`vercel.json`)

## What’s included

- Home, privacy, terms, and thank-you pages
- Shared contact facts in `lib/site-config.js` (`(330) 573-0370`, `tsmith@flooringhubnc.com`)
- Lead delivery to Tom’s verified business email: configured Resend, otherwise FormSubmit
- Jobber OAuth handshake + admin page; once connected, each emailed lead is also copied into Jobber as a Client + Request
- Sitemap + robots + IndexNow key file

## Service pages

`/services` links to `/services/hardwood`, `/services/lvp`, `/services/refinishing`,
`/services/laminate`, and `/services/carpet`. Explicit rewrites in `vercel.json`
serve the root HTML files; direct `.html` URLs redirect to their canonical routes.
The pages reuse the homepage navigation, footer, styles, scripts, and CTA hooks.
For a plain static-server preview, open the corresponding `.html` file; Vercel
applies the clean routes in a deployment.

Content comes from `index.html`: services, process, FAQ, project-gallery captions,
and the service-area list. `llms.txt` also explicitly lists refinishing and explains
that leveling is installation prep, not a standalone service. Raleigh, Durham,
and Cary are all confirmed service areas. Separate city pages were omitted because
the available local detail is limited to short project captions; each service page
instead includes the confirmed service area and relevant existing project examples.
No new reviews, prices, credentials, guarantees, or project counts are introduced.

## Local workflow

```bash
python -m http.server
npm test
```

This checkout has no `site/` directory. Serve the root HTML files directly.

## Lead delivery

`/api/lead` sends valid inquiries only to `tsmith@flooringhubnc.com`, as confirmed by Tom on October 2, 2026. It uses Resend if `RESEND_API_KEY` and `LEAD_FROM_EMAIL` (or `RESEND_FROM_EMAIL`) are configured; otherwise it uses the existing FormSubmit email route for that recipient. A configured Resend failure is reported rather than silently switching providers. `/api/lead` retries a rate limit, server error or network failure once with the same idempotency key, and resends without the reply-to header if Resend refuses the visitor's address (the address stays in the body). Legacy webhook, recipient and FormSubmit endpoint overrides are ignored. Duplicate suppression records a lead only after delivery succeeds, so a failed send can be retried.

Vercel function logs record `[lead] delivered` or `[lead] delivery failed` with the provider, lead id, HTTP status and error name, and no customer details. `[lead] Resend is partly configured` means only one of the two vars is set.

Local tests mock all provider requests and send no messages. Google analytics/advertising tags are removed; Vercel analytics, Google Fonts and the embedded map remain.

### Switching to Resend

1. Choose a sender domain and confirm it shows `verified` at https://resend.com/domains. The domain in the sender address must match it exactly. `resend.dev` cannot deliver to Tom.
2. Create a Resend API key with sending access, limited to that domain.
3. Check the values without sending email. Put `RESEND_API_KEY` and `LEAD_FROM_EMAIL` (for example `Flooring Hub <leads@your-domain>`) in a gitignored `.env.local`, run `node --env-file=.env.local scripts/check-lead-config.js`, then delete the file. With a sending-only key the script confirms the key works and that a Resend DKIM record exists, so step 1 still matters.
4. Set both vars for Production in Vercel. `LEAD_FROM_EMAIL` wins over `RESEND_FROM_EMAIL`. Leave `TURNSTILE_SECRET_KEY` unset, because the form sends no Turnstile token.
5. Redeploy production. Vercel applies env changes only to new deployments.
6. With Tom's agreement, submit one real request. Confirm `[lead] delivered` shows `provider: 'resend'`, Resend shows the email as delivered, and Tom has it in his inbox. Replying should address the visitor.

To roll back, remove `RESEND_API_KEY` from Production and redeploy. Leads then go through FormSubmit again. A valid submission on a preview deployment also emails Tom.

## Jobber

`/admin/jobber.html` starts the OAuth handshake and stores tokens in Upstash/Vercel KV.

Once those tokens exist, `/api/lead` copies each lead into Jobber after the email to Tom is accepted: `clientCreate` then `requestCreate` (`lib/jobber-client.js`). Email stays the primary path. A Jobber failure (disconnected, expired refresh token, API error, or the 6 s budget running out) is logged with the lead id only and the visitor still gets a success response, because Tom already has the email.

Expired access tokens are refreshed on demand. The refresh holds a short `SET NX PX` lock in KV (`jobber:refresh_lock`) so two concurrent leads never spend the same single-use refresh token; the loser waits for the new token instead. Set `JOBBER_GRAPHQL_VERSION` to pin a different Jobber API version.

## Deployment contract

- `main` auto-deploys the static site. Keep production on this tree unless Will explicitly flips DNS.
- Keep `main.js`, `styles.css`, and image paths aligned with the HTML that references them.
- Do not invent testimonials, review metrics, or phone numbers.

## Tests

`npm test` runs Node’s built-in test runner over `test/`. No extra test framework and no GitHub Actions CI (CI was removed to avoid cloud billing).

### Local lead benchmark

Run `node scripts/bench-lead.js` from this checkout. To compare with an earlier
version, pass a **trusted local checkout** as the argument. The script loads both
handlers, alternates their run order, and reports the median time per accepted
POST across nine batches of 500 synthetic requests. It advances the clock so
old entries expire as new leads arrive, rather than timing an empty cache.

The worker starts with an empty environment and mocks all fetches. This measures
local handler work, not network, email, Jobber, or page-load time. Large cache
sizes are stress cases, not estimates of site traffic.
