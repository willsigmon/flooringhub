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

`/api/lead` sends valid inquiries only to `tsmith@flooringhubnc.com`, as confirmed by Tom on October 2, 2026. It uses Resend if `RESEND_API_KEY` and `LEAD_FROM_EMAIL` (or `RESEND_FROM_EMAIL`) are configured; otherwise it uses the existing FormSubmit email route for that recipient. A configured Resend failure is reported rather than silently switching providers. Legacy webhook, recipient and FormSubmit endpoint overrides are ignored. Duplicate suppression records a lead only after delivery succeeds, so a failed send can be retried.

Production delivery/activation must be verified in an approved environment; changing provider setup or credentials is separate work. Local tests mock all provider requests and send no messages. Google analytics/advertising tags are removed; Vercel analytics, Google Fonts and the embedded map remain.

## Jobber

`/admin/jobber.html` starts the OAuth handshake and stores tokens in Upstash/Vercel KV.

Once those tokens exist, `/api/lead` copies each lead into Jobber after the email to Tom is accepted: `clientCreate` then `requestCreate` (`lib/jobber-client.js`). Email stays the primary path. A Jobber failure (disconnected, expired refresh token, API error, or the 6 s budget running out) is logged with the lead id only and the visitor still gets a success response, because Tom already has the email.

Expired access tokens are refreshed on demand. The refresh holds a short `SET NX PX` lock in KV (`jobber:refresh_lock`) so two concurrent leads never spend the same single-use refresh token; the loser waits for the new token instead. Set `JOBBER_GRAPHQL_VERSION` to pin a different Jobber API version.

## Deployment contract

- `main` auto-deploys the static site. Keep production on this tree unless Will explicitly flips DNS.
- Keep `main.js`, `styles.css`, and image paths aligned with the HTML that references them.
- Do not invent testimonials, review metrics, or phone numbers.

## Error monitoring (Sentry)

- **Project:** `flooring-hub` (org `will-sigmon-media-company`, US ingest region)
- **Setup:** Static HTML pages load `/lib/sentry-init.js` followed by the Sentry Loader Script (`https://js.sentry-cdn.com/fd004099542dd537732a0ea827cb4405.min.js`) in `<head>` before other scripts. No `SENTRY_DSN` or `SENTRY_AUTH_TOKEN` environment variable is required for the static pages. Serverless functions in `api/` are not instrumented with `@sentry/node` because `package.json` has no runtime dependencies.
- **Sampling and privacy:** `sampleRate: 1.0`, `tracesSampleRate: 0.1`, `sendDefaultPii: false`, no session replay (`replaysSessionSampleRate: 0`, `replaysOnErrorSampleRate: 0`), no profiling, and no logs feature. Environment is derived from `location.hostname` (`production` for `flooringhubnc.com` and `www.flooringhubnc.com`, `preview` for `*.vercel.app`, `development` otherwise).
- **Filtering:** `beforeSend` drops events on `localhost`, `127.0.0.1`, `*.local`, and bot/crawler/Lighthouse/headless user agents. `ignoreErrors` filters ResizeObserver, Script error, hydration, and AbortError noise. `denyUrls` filters browser extensions, Google Tag Manager, Facebook Connect, and Cloudflare Insights scripts.
- **Alerts:** Alerts route to Cody, not email.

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
