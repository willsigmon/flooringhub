# Flooring Hub | Client Care technical audit — 2026-12-19

**Scope:** `willsigmon/flooringhub`, `491758e` (main) → `fe139db` (site) / `1f727df` (verification). Static local comparisons, not a production or field-performance measurement. The delivery target is a draft PR only.

All 11 public routes returned 200 locally. No broken internal links, missing navigation fragments, page overflow, or axe violations remained in the required width matrix. With normal motion, the initial homepage requested **409,828 fewer image bytes at 1440px** and **92.5% fewer at 390px**. The existing visible text, including the nine testimonials, was preserved.

## Before and after

| Check | Main | Candidate |
| --- | ---: | ---: |
| Node tests passing | 127/127 | 134/134 |
| Public route responses / metadata policies passing | 11/11, 11/11 | 11/11, 11/11 |
| Internal anchor occurrences / broken internal targets | 178 / 0 | 179 / 0 |
| Distinct successfully fetched local paths, including assets | 91 | 90 |
| Indexable URLs in XML sitemap / duplicates | 9 / 0 | 9 / 0 |
| JSON-LD blocks parsed and vocabulary-checked | 7/7 | 8/8 |
| Self-scored aggregates / FAQ answers represented | 1 / 0 | 0 / 6 |
| axe critical / serious / moderate / minor affected nodes, summed over 33 scans | 0 / 45 / 2 / 0 | 0 / 0 / 0 / 0 |
| Page-width combinations overflowing (reduced / normal motion, 33 each) | 1 / 3 | 0 / 0 |
| Images with alt attributes / total | 49/49 | 53/53 |
| Images with dimensions (lazy images) | 43/49 (31) | 53/53 (35) |
| Incorrect width descriptors, including preloads | 4/66 | 0/120 |

The baseline links were not broken. The work removed avoidable `index.html` aliases, improved actual keyboard reachability and added a skip link. Schema entity identifiers are not navigation links; the six original `#service` identifiers did not require HTML anchors for JSON-LD validity. They now resolve to real content as well. Repeated scans of the same defect are not separate root causes.

## Findings and fixes

1. **Keyboard and mobile access.** On main, the closed menu, hidden contact bar and collapsed FAQ links remained reachable, the open menu covered its toggle, and the estimate CTA scrolled without moving focus (`styles.css:2367,2761,3104`; `main.js:446–461`). The 769px desktop CTA extended to x=934. At 320px the 404 page overflowed by 10px and inherited the off-canvas menu without a toggle (`404.html:23,40`). Use native fragment navigation, focusable destinations, fixed-header scroll padding, a disclosure through 1024px and a wrapping legal header. Escape restores focus; leaving closes the menu. The estimate link now focuses `#free-estimate`, then Tab reaches `#firstName`. The [comparison slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/) no longer interprets zero as 50 or overwrites user input with its timed hint: Home, Right, Up, End, Down → `0,4,8,100,96`.
2. **Contrast and accessible names.** Each width exposed 11 logo link labels that omitted “The Flooring Guru” (`index.html:143` on main and ten matching headers) and four process numbers at 1.26:1 (`styles.css:2544–2551`). Corrected the names, used the existing light accent for the steps, labeled the quick-contact region and improved focus outlines and inline-link underlines. All pages have one H1, ordered headings, unique IDs and a skip destination. Photo captions and the signature-service overlay needed separate contrast treatment; see below.
3. **Business and service markup.** Main’s `index.html:113–130` derived a 5.0 aggregate from nine selected quotes and included a price range despite the site's no-prices guidance. Removed schema-only ratings, reviews and pricing, **not** testimonials or customer-facing claims. [Google's review guidelines](https://developers.google.com/search/docs/appearance/structured-data/review-snippet) exclude self-serving local-business stars; do not import an aggregate from another site. [HomeAndConstructionBusiness](https://schema.org/HomeAndConstructionBusiness) is the LocalBusiness subtype already used here. Aligned its canonical URL, share photo and `#business` identity with the six service graphs; both catalogs point to the same five details. Added [FAQPage](https://schema.org/FAQPage) for precisely the six visible Q&As. No new hours, street address, pricing or review claims. This is not a rich-result or ranking guarantee.
4. **Discovery and metadata.** Main’s `robots.txt:5` prevented crawlers from seeing the thank-you page’s [noindex directive](https://developers.google.com/search/docs/crawling-indexing/block-indexing). Removed that one disallow; admin and API exclusions remain. Thank-you stays noindex/nofollow and out of the sitemap; 404 intentionally has no canonical or share URL. The nine indexable canonicals match the XML sitemap. Updated [lastmod](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) for the structured-data and link edits. Kept the existing social assets; corrected alt descriptions on the policy and thank-you pages. Added all six service routes to `llms-full.txt`. `llms.txt`, `.well-known/mcp.json` and the three read-only WebMCP tools already agreed; the new tests exercise them locally. Verified 13 cities, all 36 telephone hrefs and 22 email hrefs against the public business data, without contacting anyone.
5. **Static assets.** Main eagerly hydrated every slideshow image at load (`main.js:53–73`), fetched four below-fold CSS photos (`index.html:618,631,638,645`) and served single-source, unsized service heroes (e.g. `services.html:237`). Load and decode only the upcoming photo while the frame is visible, retain the current one on failure, and use responsive, dimensioned photos with matching preloads for the active heroes. The four lower photos now load lazily. Corrected bedroom and stair-image width descriptors (`index.html:801,809` on main) from the decoded pixels, not filenames. The 10 secondary headers now prefer the existing 8,230-byte WebP over the 61,081-byte PNG with PNG fallback. Deferred local browser scripts in dependency order. No new fonts, binaries, runtime dependencies or package changes.

### Asset samples

Chromium, DPR 1, fresh local navigations, no browser cache via Playwright routing. Sum of resource timing `encodedBodySize` for `/assets/` at a 600 ms sampling window after load and font readiness, before the 5.5 s rotation. These are initial image bodies, **not** total wire bytes, load time, LCP or savings after viewing the entire gallery.

| Page set / width | Main bytes | Candidate bytes | Reduction |
| --- | ---: | ---: | ---: |
| Home, normal motion, 320 / 390 each | 361,888 | 26,994 | 92.5% |
| Home, normal motion, 1440 | 556,514 | 146,686 | 73.6% |
| Home, reduced motion, 320 / 390 each | 246,970 | 26,994 | 89.1% |
| Home, reduced motion, 1440 | 269,048 | 146,686 | 45.5% |
| Six service navigations summed, reduced, 320 / 390 each | 828,638 | 231,730 | 72.0% |
| Six service navigations summed, reduced, 1440 | 1,109,798 | 719,120 | 35.2% |

A failed second slide was also simulated locally. Active slide indices at start, 6 s and 11.5 s were `0,1,2` normally and `0,0,2` on failure. No blank frame was substituted. Independent image decoding found 59 unique sources, no declared aspect ratio off by more than 1% and 10/10 OG image dimensions correct. `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height -of csv=p=0 share/og-v1.mp4` returned `h264,1200,630`.

## Same-thread self-audit of the diff

Reviewed the first passing site candidate at **`27d0599`** rather than stopping at the green reduced-motion scan. Line references on the left are pinned to that candidate. The three highest-impact issues were fixed in **`fe139db`**:

| Rank | Reproduction and evidence | Correction and retest |
| --- | --- | --- |
| 1 | Block only `main.js`: 47 reveal elements including the estimate form stayed transparent. Without JS, answers and mobile links were inaccessible (`index.html:4`; `styles.css:2349,2875–2904,3094`; `main.js:403,438`). | Enable hiding only after initialization, keep the menu independent of the main bundle, default FAQ answers to expanded, and expose in-flow mobile links without scripting (`main.js:26–43,447–457`, `lib/nav-a11y.js:39–73`, `styles.css:2406–2416,3402–3418`). Blocked bundle and JS disabled: 6/6 answers, zero hidden reveals; all seven mobile links available. |
| 2 | Reduced motion stopped the tracks but clipped the sole accessible content: 3,094px of reviews and 959px of brands at 390px. Normal motion lacked a user stop (`styles.css:755,829,2031,2070`; `main.js:53`). | Added [pause/resume controls](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) for photos, reviews and brands. Pausing or reduced motion exposes one scrollable set, not four duplicates (`main.js:58–116`; `styles.css:602–633,794–805`). Tested Space, Enter, Tab, ArrowRight, end-of-strip reachability and changing the motion preference. Normal and paused home states returned no axe violations. |
| 3 | The initial green matrix hid normal-motion overflow. A 32px reveal transform exceeded 24px gutters; root/body widths were 320/328 and 390/398 (`styles.css:2886–2892`). | Reduced the displacement to 20px, immediately show focused content, and measure both body and root in both motion modes (`styles.css:2943–2970`). Widths now 320/320, 390/390 and 1440/1440. No new page-level overflow masking. |

**Additional issue fixed:** normal-motion screenshots showed a blank gap below the two primary actions. `27d0599:styles.css:685` named a nonexistent `heroFadeUp` animation. After 2.2 seconds two focusable links still had an ancestor with opacity 0 and no running animation. Removed the dead animation and opacity (`styles.css:717`); measured opacity 1 with the same two links. The browser check now tests this explicitly.

### Checks beyond axe

- **Image contrast:** axe marked gradient/photo cases incomplete. Compared computed foregrounds, including alpha, against rendered background pixels with text temporarily transparent inside DOM text rectangles. Used the [WCAG contrast formula](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and the same local font fixtures for both runs. At 390px the signature label went from 2.25:1 to 5.53:1, body copy 2.71:1 to 11.25:1, and the lowest gallery category label across 14 tiles 1.01:1 to 5.52:1. At 1440px hovered gallery labels went from 1.00:1 to 5.53:1. At 320px the final signature and gallery label minima were 5.23:1 and 5.47:1. No claim that every animation frame or screen reader has been tested.
- **Responsive and keyboard:** inspected desktop and mobile screenshots. A supplemental sweep with locally replayed copies of the site's existing Latin fonts checked 34 widths from 320–1920, including either side of the breakpoints: 374 page/width pairs, zero detected page overflow, header overlaps or clipped visible controls. At 769×320 and 1024×460 the menu scrolled to the estimate link. A sequential Tab pass at 320×568, 390×844 and 1440×960 checked 239, 239 and 279 stops respectively; none were hidden or occluded by the fixed bars. Keyboard checks stopped at form focus; no submissions.
- **Content and integration:** normalized body text matched on 11/11 pages excluding skip links, script and style elements. No file overlap with PR #14 (`9b6df24`). PR #30's HTML patch (`113c185`) passed `git diff main...chore/sentry-monitoring -- '*.html' | git apply --check --cached` against the candidate. This is patch compatibility, not a merged runtime test. Protected files were not edited.
- **Negative controls:** disposable copies with a missing canonical, missing route and missing fragment produced exactly three errors. The schema checker rejected five independent mutations: malformed JSON, unknown class, wrong property domain, wrong child class and a non-URL literal in `url`.

## Owner questions and limits

- **Tom:** confirm the current source and date for the existing 5.0 Google, 500+ homes and licensed/insured statements (`index.html:243–246,292,959–964`). The claims were not independently substantiated, removed or rewritten. Keep self-rating markup out. The site describes a service area rather than a storefront (`index.html:1119`); do not publish an address or hours unless confirmed for public use.
- **Copy review:** `404.html:50` still lists only home, privacy, terms and thank-you. The Services link now works directly; updating that sentence is an owner copy decision.
- **Proof boundary:** browser requests were limited to local GETs, with Vercel telemetry stubbed and external resources blocked; separate screenshot checks replayed cached fonts. The external map frame, third-party destination availability, real assistive technology, lead delivery, search indexing and deployed performance are not validated. No production deploy, form submission, IndexNow/search-console request or configuration change was part of this pass. No remaining verified high-impact defect in the tested scope.

## Reproduce and inspect the evidence

Node v26.15.1, npm 11.21.3. Static site; no build step. `npm test` uses built-ins only. The optional [browser check](../../scripts/check-public-site.js) uses an existing Playwright/Chromium installation and axe-core outside the project. Set `NODE_PATH` to the existing modules directory if not already resolvable. The following uses the cached axe tarball; if axe-core is already resolvable, omit the extraction and `AXE_PATH`. No package install is required by the site.

~~~sh
QA=$(mktemp -d)
mkdir -p "$QA/base"
git archive 491758e -- '*.html' vercel.json sitemap.xml robots.txt llms.txt llms-full.txt .well-known/mcp.json site.webmanifest favicon.ico '*.png' assets share styles.css main.js webmcp.js lib/site-config.js lib/lead-form-validate.js lib/nav-a11y.js lib/gallery-filter.js | tar -xf - -C "$QA/base"
(cd "$QA" && npm pack --offline --ignore-scripts --silent axe-core@4.14.1 >/dev/null &&
  tar -xOf axe-core-4.14.1.tgz package/axe.min.js > axe.min.js)
export AXE_PATH="$QA/axe.min.js"
curl -fsSL https://schema.org/version/latest/schemaorg-current-https.jsonld -o "$QA/schemaorg-current-https.jsonld"
node scripts/check-schema-vocabulary.js "$QA/schemaorg-current-https.jsonld" "$QA/base"
node scripts/check-schema-vocabulary.js "$QA/schemaorg-current-https.jsonld"
node scripts/check-public-site.js "$QA/base"    # expected exit 1 on main
node scripts/check-public-site.js              # exit 0
node --test test/public-discovery.test.js
npm test
git diff --check 491758e..HEAD
~~~

The [offline schema check](../../scripts/check-schema-vocabulary.js) uses the [official machine-readable vocabulary](https://schema.org/docs/developers.html); the term count may change with later downloads. It checks the site's compact JSON-LD types, inherited property domains, nested objects, identifiers and literal ranges. It is not a generic RDF processor or a search engine's eligibility test. All 12 tracked HTML files were included: two blocks on home, one Service/BreadcrumbList graph on each of six service pages, zero on the other four public files and zero on the admin file. The admin route was **not** served or crawled.

### Vocabulary output: main, then candidate (both exit 0)

~~~text
Schema.org terms=3256 HTML=12 JSON-LD=7 typed objects=179 properties=309 invalid domains/ranges=0 aggregates=1
Schema.org terms=3256 HTML=12 JSON-LD=8 typed objects=170 properties=297 invalid domains/ranges=0 aggregates=0
~~~

### Node results

`npm test` on `491758e`, exact command header and summary (exit 0):

~~~text
> test
> node --test test/*.test.js
ℹ tests 127
ℹ suites 27
ℹ pass 127
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 228.094959
~~~

`npm test` on `1f727df`, same output fields (exit 0):

~~~text
> test
> node --test test/*.test.js
ℹ tests 134
ℹ suites 27
ℹ pass 134
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 117.231486
~~~

<details>
<summary>Targeted discovery tests (exit 0)</summary>

~~~text
✔ every JSON-LD block is JSON with a known page schema, not a self-rating or price claim (4.929647ms)
✔ both catalogs identify the same services, provider, and canonical URLs as the detail pages (0.517774ms)
✔ FAQPage contains exactly the questions and answers visitors can expand (0.982612ms)
✔ sitemap lists each indexable canonical once (0.595549ms)
✔ every public page has a skip destination, ordered headings and unambiguous control targets (0.943524ms)
✔ both LLM guides and the read-only WebMCP tools agree with public business data (1.002225ms)
✔ images reserve space and only the active hero gets a matching high-priority preload (1.061731ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 44.509814
~~~

</details>

### Browser and HTTP results

The loopback server reads the six service rewrites and checks the corresponding .html redirects (308). Direct `/404.html` is a file (200); an unknown URL separately returns the local noindex template with status 404. This models expected routing; it does not test Vercel infrastructure. The browser checks reduced-motion pages with axe's default rules at 320×844, 390×844 and 1440×960, then repeats layout checks with motion enabled. `Errors` counts failing assertions, including repeated checks across widths; axe counts affected nodes by impact. `broken` counts failed HTTP and fragment assertions only.

<details>
<summary>Baseline: node scripts/check-public-site.js "$QA/base" (exit 1, full output)</summary>

~~~text
Chromium 158.0.8127.18 / Playwright 1.65.0
axe-core 4.14.1 (default rules, counts by affected node)
320px pages=11 overflow=1 axe={"critical":0,"serious":15,"moderate":1,"minor":0} initial image bytes: home=246970 services(sum)=828638
320px keyboard errors=7 normal motion overflow=2 normal motion home image bytes=361888
Images sized=43/49 width descriptors=66 wrong=4 decoded=59
390px pages=11 overflow=0 axe={"critical":0,"serious":15,"moderate":1,"minor":0} initial image bytes: home=246970 services(sum)=828638
390px keyboard errors=7 normal motion overflow=1 normal motion home image bytes=361888
1440px pages=11 overflow=0 axe={"critical":0,"serious":15,"moderate":0,"minor":0} initial image bytes: home=269048 services(sum)=1109798
1440px keyboard errors=6 normal motion overflow=0 normal motion home image bytes=556514
Blocked main.js: FAQ answers=0/6 hidden reveals=47
JavaScript disabled: FAQ answers=0/6 hidden reveals=0
HTTP 200: / /services /services/hardwood /services/lvp /services/refinishing /services/laminate /services/carpet /404.html /privacy.html /terms.html /thank-you.html
HTTP routes=11 unique paths=91 internal anchors=178 distinct fragments=27 broken=0
Metadata + indexing policy=11/11 (404: noindex, no canonical)
JSON-LD fragment identifiers with matching DOM targets=0/6
Errors=80
320 /: color-contrast x4
320 /: label-content-name-mismatch x1
closed menu in tab order
estimate focus
estimate first field
collapsed FAQ still focusable
slider: ArrowRight
slider: ArrowUp
slider: ArrowDown
320 /services: label-content-name-mismatch x1
320 /services/hardwood: label-content-name-mismatch x1
320 /services/lvp: label-content-name-mismatch x1
320 /services/refinishing: label-content-name-mismatch x1
320 /services/laminate: label-content-name-mismatch x1
320 /services/carpet: label-content-name-mismatch x1
320 /404.html: overflow 10px
320 /404.html: label-content-name-mismatch x1
320 /privacy.html: label-content-name-mismatch x1
320 /terms.html: label-content-name-mismatch x1
320 /thank-you.html: label-content-name-mismatch x1
320 /: normal motion overflow 8px
invisible trust links
missing motion controls
320 /404.html: normal motion overflow 10px
/assets/stairs-after-1024w.webp: missing dimensions or bad ratio
/assets/lvp-warm-1024w.webp: missing dimensions or bad ratio
/assets/refinish-cary-1024w.webp: missing dimensions or bad ratio
/assets/laminate-after-1024w.webp: missing dimensions or bad ratio
/assets/carpet-spindles-1024w.webp: missing dimensions or bad ratio
/assets/carpet-bedroom-640w.webp: wrong width descriptor
/assets/carpet-bedroom-1024w.webp: wrong width descriptor
/assets/carpet-bedroom-1600w.webp: wrong width descriptor
/assets/carpet-spindles-1024w.webp: wrong width descriptor
390 /: color-contrast x4
390 /: label-content-name-mismatch x1
390 /services: label-content-name-mismatch x1
390 /services/hardwood: label-content-name-mismatch x1
390 /services/lvp: label-content-name-mismatch x1
390 /services/refinishing: label-content-name-mismatch x1
390 /services/laminate: label-content-name-mismatch x1
390 /services/carpet: label-content-name-mismatch x1
390 /404.html: label-content-name-mismatch x1
390 /privacy.html: label-content-name-mismatch x1
390 /terms.html: label-content-name-mismatch x1
390 /thank-you.html: label-content-name-mismatch x1
390 /: normal motion overflow 8px
1440 /: color-contrast x4
1440 /: label-content-name-mismatch x1
1440 /services: label-content-name-mismatch x1
1440 /services/hardwood: label-content-name-mismatch x1
1440 /services/lvp: label-content-name-mismatch x1
1440 /services/refinishing: label-content-name-mismatch x1
1440 /services/laminate: label-content-name-mismatch x1
1440 /services/carpet: label-content-name-mismatch x1
1440 /404.html: label-content-name-mismatch x1
1440 /privacy.html: label-content-name-mismatch x1
1440 /terms.html: label-content-name-mismatch x1
1440 /thank-you.html: label-content-name-mismatch x1
navigation needs main.js
Blocked main.js: hidden content
navigation needs JavaScript
JavaScript disabled: hidden content
~~~

</details>

`node scripts/check-public-site.js` (exit 0, full output):

~~~text
Chromium 158.0.8127.18 / Playwright 1.65.0
axe-core 4.14.1 (default rules, counts by affected node)
320px pages=11 overflow=0 axe={"critical":0,"serious":0,"moderate":0,"minor":0} initial image bytes: home=26994 services(sum)=231730
320px keyboard errors=0 normal motion overflow=0 normal motion home image bytes=26994
Images sized=53/53 width descriptors=120 wrong=0 decoded=59
390px pages=11 overflow=0 axe={"critical":0,"serious":0,"moderate":0,"minor":0} initial image bytes: home=26994 services(sum)=231730
390px keyboard errors=0 normal motion overflow=0 normal motion home image bytes=26994
1440px pages=11 overflow=0 axe={"critical":0,"serious":0,"moderate":0,"minor":0} initial image bytes: home=146686 services(sum)=719120
1440px keyboard errors=0 normal motion overflow=0 normal motion home image bytes=146686
Blocked main.js: FAQ answers=6/6 hidden reveals=0
JavaScript disabled: FAQ answers=6/6 hidden reveals=0
HTTP 200: / /services /services/hardwood /services/lvp /services/refinishing /services/laminate /services/carpet /404.html /privacy.html /terms.html /thank-you.html
HTTP routes=11 unique paths=90 internal anchors=179 distinct fragments=24 broken=0
Metadata + indexing policy=11/11 (404: noindex, no canonical)
JSON-LD fragment identifiers with matching DOM targets=8/8
Errors=0
~~~

`node --check` on the changed browser scripts and both checkers, and `git diff --check 491758e..HEAD`: exit 0, no output.
