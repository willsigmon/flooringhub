const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { COPY } = require("../lib/admin-empty");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("satellite leftover bugs", () => {
  it("privacy, terms, and thank-you no longer use the squashed horizontal logo", () => {
    for (const file of ["privacy.html", "terms.html", "thank-you.html"]) {
      const html = read(file);
      assert.equal(html.includes("logo-horizontal.webp"), false, file);
      assert.match(html, /assets\/icon\.png/);
      assert.match(html, /logo-wordmark-primary/);
      assert.match(html, /href="#main"/);
      assert.match(html, /id="main"/);
      assert.match(html, /tabindex="-1"/);
    }
  });

  it("legal tel links use the real E.164 number", () => {
    for (const file of ["privacy.html", "terms.html"]) {
      const html = read(file);
      assert.match(html, /tel:\+13305730370/);
      assert.equal(html.includes("tel:3305730370"), false, file);
    }
  });

  it("public pages and event handlers omit Google measurement while retaining contact access", () => {
    const home = read("index.html");
    const thanks = read("thank-you.html");
    for (const file of ['index.html', 'privacy.html', 'terms.html', 'thank-you.html', 'main.js']) {
      assert.doesNotMatch(read(file), /googletagmanager|google-analytics|GT-NM2HNMF7|\bgtag\b|dataLayer/, file);
    }
    assert.match(home, /_vercel\/insights\/script\.js/);
    assert.match(read('privacy.html'), /Google analytics and advertising tags are disabled/);
    assert.match(thanks, /If you don't hear back soon, call Tom at/);
    assert.match(thanks, /mailto:tsmith@flooringhubnc.com/);
    assert.match(thanks, /class="nav scrolled"/);
  });
});

describe("homepage leftover a11y + honest copy", () => {
  const html = read("index.html");

  it("exposes a skip link and a main landmark", () => {
    assert.match(html, /class="skip-link"[^>]*href="#main"/);
    assert.match(html, /<main id="main" tabindex="-1">/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /aria-controls="navLinks"/);
    // Leave hash, history and focus management to native fragment navigation.
    assert.doesNotMatch(read("main.js"), /querySelectorAll\(['"]a\[href\^=["']#/);
    assert.match(html, /id="free-estimate" tabindex="-1"/);
  });

  it("keeps the FAQ types answer residential and honest", () => {
    assert.match(
      html,
      /Residential homes in the Triangle/
    );
    assert.doesNotMatch(html, /commercial flooring|custom inlays/i);
  });

  it("treats leveling as prep, not a standalone product", () => {
    assert.match(html, /not a standalone service listed on this site/);
    assert.equal(html.includes("We provide full-pour leveling services"), false);
  });

  it("does not claim a rotating crew in the complex-project FAQ", () => {
    assert.match(html, /not a rotating crew/);
    assert.equal(html.includes("No project is too complex for our team"), false);
  });

  it("drops leftover tile / business claims in Why Flooring Hub", () => {
    assert.match(html, /hardwood, LVP, laminate, and carpet/);
    assert.equal(html.includes("tile, carpet, and more"), false);
    assert.match(html, /your home is protected throughout the project/);
    assert.equal(html.includes("your home or business is protected"), false);
  });

  it("lets people request the refinish work already on the site", () => {
    assert.match(html, /<option value="refinish">Sand &amp; Refinish<\/option>/);
  });

  it("adds the existing social image to JSON-LD and does not invent reviews", () => {
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(match, "JSON-LD script");
    const data = JSON.parse(match[1]);
    assert.equal(data.image, "https://www.flooringhubnc.com/share/og-v1.jpg");
    assert.equal(data.aggregateRating, undefined);
    assert.equal(data.review, undefined);
    const names = data.hasOfferCatalog.itemListElement.map(
      (item) => item.itemOffered.name
    );
    assert.ok(names.includes("Hardwood Floor Refinishing"));
    assert.match(data.description, /Raleigh's trusted flooring specialist/);
  });

  it("removes invented CRM and 555 placeholders", () => {
    assert.doesNotMatch(html, /Secure lead intake|lead inbox or CRM/i);
    assert.doesNotMatch(html, /555/);
  });
});

describe("robots, OG, IndexNow, admin empty leftovers", () => {
  it("blocks admin and API but lets crawlers see the thank-you noindex", () => {
    const robots = read("robots.txt");
    assert.match(robots, /Disallow: \/admin\//);
    assert.match(robots, /Disallow: \/api\//);
    assert.doesNotMatch(robots, /Disallow: \/thank-you\.html/);
    assert.match(read("thank-you.html"), /name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(read("sitemap.xml"), /thank-you\.html/);
    assert.match(robots, /Sitemap: https:\/\/www\.flooringhubnc\.com\/sitemap\.xml/);
  });

  it("removes unused vulnerable api/og.ts and @vercel/og dependency", () => {
    assert.equal(fs.existsSync(path.join(root, "api/og.ts")), false);
    const pkg = JSON.parse(read("package.json"));
    assert.equal(Boolean(pkg.dependencies && pkg.dependencies["@vercel/og"]), false);
    for (const file of ["index.html", "services.html", "thank-you.html", "privacy.html", "terms.html"]) {
      assert.equal(read(file).includes("/api/og"), false, file);
    }
  });

  it("submits all 6 /services routes and omits noindex thank-you from IndexNow", () => {
    const script = read("scripts/submit-indexnow.mjs");
    assert.equal(script.includes("/thank-you.html"), false);
    assert.match(script, /\/privacy\.html/);
    for (const route of ["/services", "/services/hardwood", "/services/lvp", "/services/refinishing", "/services/laminate", "/services/carpet"]) {
      assert.ok(script.includes(`"${route}"`), `missing ${route} in submit-indexnow.mjs`);
    }
  });

  it("admin empty copy does not invent Jobber live data", () => {
    const admin = read("admin/jobber.html");
    assert.match(admin, new RegExp(COPY.noscript.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(admin, /FLOORING_HUB_ADMIN_EMPTY/);
    assert.match(admin, /\[hidden\] \{ display: none !important; \}/);
    assert.doesNotMatch(admin, /every lead submitted at <code>flooringhubnc.com<\/code> becomes a Request/);
    assert.equal(admin.includes("does not show live Jobber jobs or requests"), true);
  });
});
