# flooringhub

Marketing and service website for Flooring Hub (Raleigh, NC), production at `flooringhubnc.com`. See `README.md` for the fuller picture; this section is the quick-orient version for an agent.

## Project facts

- **Stack:** static HTML/CSS/vanilla JS at the repo root, no framework or build step. Vercel serverless functions live in `api/` (lead intake, Jobber OAuth, OG image). Shared browser-side logic lives in `lib/*.js`, loaded as classic `<script>` tags in `index.html` — they share one global scope, so each file's exports must stay wrapped in an IIFE (see `lib/nav-a11y.js`) to avoid colliding with a sibling script's top-level identifiers.
- **Local workflow:** `python -m http.server` (or any static file server) to preview, `npm test` to run the Node test-runner suite in `test/`.
- **Runtime claims:** Compare small and busy lead caches with `node scripts/bench-lead.js <trusted-baseline-checkout>`. It mocks delivery: never report its speedup as page-load time or end-to-end email latency.
- **Key env vars** (see `.env.example` for the full list): `RESEND_API_KEY` + `LEAD_FROM_EMAIL` (or `RESEND_FROM_EMAIL`) send leads through Resend, and without both `/api/lead` uses FormSubmit. The recipient is fixed in `api/lead.js`, and the old webhook, recipient and FormSubmit endpoint vars are ignored. Other vars: `JOBBER_CLIENT_ID`/`JOBBER_CLIENT_SECRET`/`JOBBER_STATE_SECRET`/`JOBBER_REDIRECT_URI` (Jobber OAuth), `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (Jobber tokens, lead dedupe and rate limits; Vercel KV's own `KV_REST_API_URL`/`KV_REST_API_TOKEN` names work too).
- **Do not invent** testimonials, review metrics, or phone numbers — matches the site's own no-invented-claims rule, enforced by the `static-*-leftover` tests.

<!-- NOT_ANOTHER_AI_WEBSITE_DESIGN_BIBLE_START -->
## Global Design Bible: Not-Another-AI-Website

Default for all website/app UI design work unless the user gives a more specific art direction or an existing repo design system requires otherwise.

### Role
Act as a senior brand-led web designer + frontend engineer. Ship work that feels intentional, editorial, premium, and brand-specific — closer to MetaLab, Active Theory, Resn, Locomotive, or Awwwards SOTD than a default LLM template.

### Forbidden AI house style
Do not ship these unless explicitly requested:
- Inter, Geist, or system-ui as the headline font.
- Generic purple/blue/indigo gradient blobs.
- Dark glassmorphism heroes with backdrop-blur cards.
- 3-up feature grids with default Lucide icons in colored circles.
- Vercel-clone “Built with Next.js / Powered by AI” heroes.
- rounded-2xl everything and shadow-lg on every card.
- Generic grayscale “Trusted by” logo strips.
- Default Free / Pro / Enterprise pricing cards.
- Tailwind slate/zinc/neutral as the whole palette.
- Hero copy that starts “Build / Ship / Create [X] in seconds.”

### Required design process and output contract
For every proposed design, provide before or with the code:
1. Brand North Star — one sentence for the core feeling/message.
2. Reference Pull — use available design tools first; cite at least two visual references by name. Preferred when available: Mobbin, Magic / 21st.dev, shadcn primitives only, Aceternity when justified, Figma Dev Mode if a file exists, Lottie/Rive for motion beyond fades. If a required tool is unavailable, say so instead of guessing.
3. Design Tokens — JSON covering expressive typography, OKLCH color, 8pt spacing, one radius personality, motion tokens, and one texture choice.
4. Code.
5. Three bullets: “What makes this not look AI-generated.” If the design cannot be justified, redesign before shipping.

### Token defaults
If unspecified, use editorial-modern: expressive display serif mood (PP Editorial New / Tiempos / Migra / Domaine / Newsreader / similar), Söhne or personality grotesk mood for body, warm off-white background, oxblood accent, asymmetric grid, slow spring motion, subtle grain. If exact commercial fonts are unavailable, choose accessible equivalents with the same intent.

Token JSON shape:
```json
{
  "typography": {
    "display": "expressive foundry or strong Google/Fontshare alternative; not Inter/Geist",
    "body": "complementary sans or serif",
    "mono": "only if needed",
    "scale": "modular ratio"
  },
  "color": {
    "model": "OKLCH",
    "palette_strategy": "60/30/10 with one unexpected accent",
    "tokens": { "bg":"", "surface":"", "ink":"", "muted":"", "accent":"", "signal":"" }
  },
  "spacing": "8pt grid with t-shirt scale",
  "radius": "flat, soft, or pill — pick one personality",
  "motion": "spring/ease curves plus duration tokens",
  "texture": "grain / noise / paper / none — pick one"
}
```

### Execution rules
- Typography carries the design: tighten headlines, loosen all-caps eyebrows, use clamp() fluid type, real ligatures/stylistic sets, oldstyle figures where appropriate, and tabular nums for data.
- Layout should favor asymmetry, named CSS Grid areas, one hero move, and real content density instead of centered-stack sameness.
- Color should be OKLCH when possible, avoid pure black/white, honor 60/30/10, and use one unexpected accent sparingly.
- Motion should reveal hierarchy, use spring physics when practical, include reduced-motion support, and avoid decoration-only animation.
- Add one premium tell: subtle grain/paper/noise, duotone, custom cursor, kinetic marquee, horizontal scroll, sticky reveal, real photography, curated/custom icons, or a small delight moment.
- Build quality: Tailwind v4 CSS variables or vanilla CSS @layer; shadcn as unstyled primitives only; WCAG AA contrast; semantic HTML; keyboard nav; 44px touch targets; visible focus; self-host fonts and preload hero assets when practical; Lighthouse target >= 95.

### Vibe calibration
- Editorial: display serif, asymmetric grid, generous leading, photography-first.
- Brutalist: mono, hard edges, exposed grid lines, system colors, zero shadows.
- Swiss: Helvetica/Söhne mood, strict grid, red accent, ruthless hierarchy.
- Y2K/playful: chrome, intentional gradients, oversized cursor, sticker UI.
- Quiet luxury: off-white, oxblood/forest, serif, slow motion, negative space.
- Cyberpunk: mono, neon on near-black, scan lines, glitch micro-animations.
- Analog/craft: paper texture, hand-set type, irregular grid, warm palette.
<!-- NOT_ANOTHER_AI_WEBSITE_DESIGN_BIBLE_END -->

## Session routine (gold standard)

Every coding session — agent or human — runs this loop:

1. **Write the goal first.** Before touching code, state what "done" looks like:
   acceptance criteria, the exact verification commands, and what you will
   NOT change. No goal, no code.
2. **Verify, don't claim.** Run this repo's own checks and report what the
   tools actually said — not what you hoped. A green local build is not a
   production deploy; a source build is not the uploaded build.
3. **Every mistake becomes a rule.** When something breaks, misleads, or burns
   an hour, add the lesson to this file in the same session — one bullet under
   the right section, committed to git. That's how this file gets good.
   That's how it stays good.
   - Check a new gallery photo against the ones already there (`md5sum assets/*-1024w.webp`). `cary-hallway` and `refinish-cary` are the same picture, and the site once showed it twice under two captions.
