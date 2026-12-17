# Narayanix Connect – Technical & Brand SEO Audit and Implementation

Site: https://narayanixconnect.in/  ·  Status: implemented locally, **not pushed, not deployed**.
Nothing here guarantees rankings or removes the competing "Narayana Connect" results; it removes technical obstacles and makes the official brand unambiguous to search engines.

## 1. Audit – what was wrong

| # | Finding | Impact |
|---|---|---|
| 1 | Pages were a JavaScript app. The old post-build wrote only head tags and a 3-line stub (H1 + description) into each page file. Real text, headings and links appeared only after JS ran. | Likely cause of "Discovered – currently not indexed" for the 7 inner pages: little unique content in the first response. |
| 2 | Brand written 3 ways (NarayaniX / NARAYANIX / Narayanix) in titles, JSON-LD, og tags, page text. | Weak brand signal; looks like a different name from "Narayanix Connect". |
| 3 | JSON-LD: only Organization + WebSite, identical on every page, an unverifiable `parentOrganization: Narayanix Technologies` (appears nowhere else in the repo), no Breadcrumb, Service or FAQ data. | Weak/unsafe structured data. |
| 4 | No catch-all route. Unknown URLs showed a blank layout, and the Render `/* → /index.html` rewrite answered **200** for every URL. | Soft 404s; any junk URL could be crawled as a "page". |
| 5 | `/verify/<id>` and `/admin/*` were served the *indexable* shell (index, follow, canonical = home) before JS ran. | Private certificate pages could be indexed; wrong canonical. |
| 6 | Google verification token injected only into the root file, not into the per-page files. | Would be lost on inner pages. (No token exists in the repo, so the domain property was most likely verified by DNS TXT – keep that record.) |
| 7 | Home title "Customer Support & BPO Services in India" and a `keywords` meta; og:image:alt "NarayaniX Connect logo". | Old/inconsistent signals. |
| 8 | FAQ answers were only in the DOM while open. | FAQ content invisible to crawlers. |
| 9 | Hero referenced `hero-bg.png` which 404s in production (2 MB file); admin code shipped in the public JS bundle; render-blocking Google Fonts; only a PNG favicon. | Wasted request, slower first load. |
| 10 | Footer "Privacy Policy" and "Terms" both linked to /faq (no such pages). Home content did not link to Industries / About / FAQ. | Misleading links, weak internal linking. |
| 11 | About page shows "500+ Businesses Partnered" / "99% Client Satisfaction" with no evidence in the repo. | **Not changed by me** – flagged, and deliberately kept out of structured data. |

## 2. What was implemented

- **One source of truth** `client/src/seo/` (config, pages, schema, siteContent). Used by the running app, the build-time prerender and the tests.
- **Prerender at build time**: `npm run build` now also builds a small server bundle and writes every public page as complete HTML (headings, text, nav links, per-page title/description/canonical/robots/OG/Twitter and JSON-LD). No SSR server, no change to hosting type, no hydration risk (the app still mounts with `createRoot`).
- **Structured data** (valid JSON, only facts visible on the site): Organization (logo, email, phone, country, contact point), WebSite, a WebPage per page (About/Contact/FAQ/Collection types), BreadcrumbList on inner pages, Service list on /services, FAQPage on /faq. `sameAs` is emitted only when real https profiles exist (from Admin → Settings or `ORG.sameAs`).
- **Indexing control**: `dist/app-shell.html` (noindex, no canonical, empty root) is served for `/admin`, `/admin/*`, `/verify/*`; `dist/404.html` (noindex, "Page Not Found") for everything else; `X-Robots-Tag: noindex, nofollow` on `/admin/*`. Verification still works (the QR URL loads the app, which calls the API).
- **render.yaml**: catch-all rewrite removed (see §5 caveats), cache header for the shell, optional `GOOGLE_SITE_VERIFICATION` env var.
- **robots.txt** kept (Disallow /admin, /verify/, Sitemap) + `Allow: /verify/$` so the /verify landing page can never be blocked by the /verify/ rule. **sitemap.xml** kept: 8 canonical, indexable URLs; the build fails if it ever disagrees with the page list.
- **Content/linking**: contextual links Home → services (deep links per service) / industries / FAQ; About → services, industries, contact; Services ↔ Industries ↔ FAQ ↔ Contact. "How certificate verification works" block on /verify (landing only). Footer: dead Privacy/Terms links replaced by FAQ/Contact.
- **Performance**: admin area is lazy-loaded (not in the public first load); dead 2 MB hero image request removed; Google Fonts made non-blocking; logo has width/height/decoding; FAQ/404 layouts have fixed structure (local CLS measured 0.000).
- **Brand**: "Narayanix Connect" in all public text, metadata, JSON-LD, defaults in Settings, WhatsApp button, Contact, Verify page. The header wordmark stays visually uppercase via CSS but the text is "Narayanix".
- **Icons**: favicon.ico (16/32/48) and apple-touch-icon (180) generated from your existing favicon.

## 3. Page-wise metadata (generated from the built files)

| Path | Title (chars) | Description (chars) | H1 | Robots |
|---|---|---|---|---|
| `/` | Narayanix Connect – Official Website | Customer Experience & BPO (64) | Official website of Narayanix Connect: technology-enabled customer experience, sales enablement and business operations for growing enterprises in India. (153) | Exceptional Experiences. Stronger Relationships. Smarter Business. | index, follow |
| `/about` | About Narayanix Connect | Mission, Vision & Values (50) | About Narayanix Connect: who we are, what we stand for and how we help growing enterprises deliver better customer experience and run smarter business operations. (162) | Building Reliable Business Partnerships. | index, follow |
| `/services` | Services: Customer Experience, Sales & Operations | Narayanix Connect (69) | Narayanix Connect services: customer experience, sales and lead management, business operations, digital engagement, and AI-assisted analytics and quality monitoring. (166) | Solutions Designed Around Outcomes, Not Headcount. | index, follow |
| `/industries` | Industries We Serve: Healthcare, BFSI, E-commerce | Narayanix Connect (69) | Narayanix Connect supports healthcare, BFSI, e-commerce, education and other industries with customer experience and business operations programs. (146) | Support Built Around Your Industry, Not A Template. | index, follow |
| `/faq` | Frequently Asked Questions | Narayanix Connect (46) | Answers to common questions about Narayanix Connect: what we do, how programs go live, integrations, quality, pricing and data security. (136) | Frequently Asked Questions | index, follow |
| `/contact` | Contact Narayanix Connect | Get in Touch (40) | Contact Narayanix Connect by phone, email or the enquiry form for customer experience and business operations support. Working hours: Monday to Saturday. (153) | Let's Start A Conversation | index, follow |
| `/proposal` | Request a Proposal or Demo | Narayanix Connect (46) | Request a demo or a tailored proposal from Narayanix Connect. Tell us about your customer experience and business operations needs and we will respond with a plan. (163) | Request Your Custom Proposal | index, follow |
| `/verify` | Verify a Certificate | Narayanix Connect (40) | Verify an internship or training certificate issued by Narayanix Connect with its Certificate ID or by scanning the QR code on the certificate. (143) | Verify a Certificate | index, follow |

Canonical = the page's own https URL without trailing slash (home: `https://narayanixconnect.in/`). Private/unknown URLs: noindex, no canonical.

**Decisions**: /verify and /proposal stay **indexable** (public, useful, unique content). `/verify/<id>` is noindex. **Home title**: you asked for "...| IT & Software Solutions", but the site's own pages describe customer experience, sales enablement and business operations, so I used "Customer Experience & BPO". If the company really sells IT/software services, change `TAGLINE` in `client/src/seo/config.ts` (one line) and rebuild.

## 4. Validation results (local)

- `tsc -b` clean; `npm run build` (client + server bundle + prerender) OK; sitemap matches page list.
- `npm run seo:check` (new, reads dist/): **154 checks passed** – titles/descriptions unique and in length range, canonical, one H1, OG/Twitter, JSON-LD parses (and FAQ JSON-LD = visible questions), no keywords meta, no stale brand spelling, alt on every image, every internal link resolves, home links to all pages, noindex on shell/404, robots/sitemap rules, render.yaml has no catch-all.
- `npm test` (vitest): 36 passed (13 new SEO tests). ESLint: 0 errors (32 pre-existing warnings).
- Browser test (Playwright against a static server imitating Render's rules): all 8 pages 200, one H1 after JS, correct canonical/title, SPA navigation updates title+canonical, FAQ accordion works, unknown URL → HTTP 404 + noindex page, `/verify/<id>` shows the certificate and is noindex, `/admin/*` noindex + login redirect, no horizontal scroll at 390 px, no console errors.
- `scripts/verify-deploy.mjs` extended with live SEO checks (raw HTML of each page, real 404, noindex on shell, X-Robots-Tag, http→https and www→apex redirects, sitemap/robots).

## 5. Not verifiable here – please confirm after deploy

1. **Render behaviour**: that `404.html` is served with status 404, and that `/about` is served without a redirect to `/about/`. `verify-deploy.mjs` tests both; if /about redirects, tell me and I will adjust.
2. **Redirect / canonical host**: the GSC "Page with redirect" URL is unknown to me (likely http→https, www, or a trailing slash). Configure www → bare domain in Render's custom domain settings and run verify-deploy.
3. **Real values**: phone/email/country in structured data come from the project defaults (Settings). If Admin → Settings in production differs, update `ORG` in `seo/config.ts`. **Social profiles are empty** – nothing was invented. Add real LinkedIn/Facebook/Instagram/YouTube URLs in Admin → Settings (they flow into `sameAs` automatically).
4. The unverified About-page stats and the admin/certificate branding defaults ("NARAYANIX/NarayaniX" inside admin screens and certificate defaults) were left as they are.

## 6. Google Search Console checklist (after you approve and deploy)

1. Run `node scripts/verify-deploy.mjs https://narayanixconnect.in https://narayanix-connect-1.onrender.com` – all PASS.
2. Keep the existing DNS TXT verification record. If you also use the HTML-tag method, set `GOOGLE_SITE_VERIFICATION` on the Render static site.
3. View-source on /about: it must contain your text and `<h1>`. In GSC → URL Inspection → "Test live URL" for / and the 7 inner pages → check "Rendered HTML" and canonical → **Request indexing** for each.
4. Sitemaps: resubmit `https://narayanixconnect.in/sitemap.xml` (expect 8 discovered).
5. Pages → "Page with redirect": click the URL, identify it, then "Validate fix" once the redirect is intended (http/www) or removed.
6. Rich Results Test / Schema validator on /, /services, /faq.
7. Check that narayanix-connect-web.onrender.com (the Render default hostname) is not indexed separately; canonical tags point to the main domain, and you may disable the default hostname if Render allows.
8. Brand signals you control outside the code: Google Business Profile, LinkedIn page, consistent "Narayanix Connect" name and the same phone/email everywhere, then link those profiles back from the site. Re-check in 2–6 weeks; indexing time is Google's decision.

## 7. Files

Added: `client/src/seo/{config,pages,schema,siteContent}.ts`, `seo/seo.test.ts`, `client/src/entry-server.tsx`, `client/src/routes/publicRoutes.tsx`, `client/scripts/seo-check.mjs`, `client/public/favicon.ico`, `client/public/apple-touch-icon.png`, `docs/SEO_AUDIT_REPORT.md`.
Rewritten: `client/index.html`, `client/scripts/seo-postbuild.mjs`, `client/src/components/{RouteSeo,NotFound}.tsx`.
Modified: `client/package.json` (build + seo:check), `client/.gitignore`, `client/public/robots.txt`, `client/src/App.tsx` (shared public routes + lazy admin), `pages/{FAQ,About,ServicesPage,IndustriesPage,VerifyCertificate,Contact}.tsx`, `components/{Hero,Logo,Footer,Services,Industries,WhatsAppButton}.tsx`, `context/SettingsContext.tsx`, `render.yaml`, `scripts/verify-deploy.mjs`.
