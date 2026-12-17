// Runs after the client build and the SSR build (see "build" in package.json).
//
// For every public page it writes dist/<route>/index.html containing
//   - the page's own <title>, description, canonical, robots, Open Graph / Twitter tags and JSON-LD, and
//   - the real page content (headings, text and links) rendered to HTML,
// so search engines see everything on the very first response, before any JavaScript runs.
//
// It also writes
//   - dist/app-shell.html  noindex shell with an empty root, served for /verify/<id> and /admin/* (render.yaml)
//   - dist/404.html        a real "Page not found" page, noindex
//
// All page data comes from src/seo/* (one source of truth, also used by the running app and the tests).

import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dist = resolve("dist");
const ssrEntry = resolve(".ssr", "entry-server.js");

if (!existsSync(join(dist, "index.html"))) throw new Error("dist/index.html not found. Run `vite build` first.");
if (!existsSync(ssrEntry)) throw new Error(".ssr/entry-server.js not found. Run `vite build --ssr src/entry-server.tsx --outDir .ssr` first.");

const { renderPage, PAGES, seoFor, schemaGraph, ROBOTS_INDEX, ROBOTS_NOINDEX, SITE_URL, OG_IMAGE } = await import(pathToFileURL(ssrEntry).href);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Google Search Console HTML-tag verification, only if the site owner supplies a token.
// (A DNS TXT verification needs nothing here and must simply stay in place.)
const token = (process.env.GOOGLE_SITE_VERIFICATION || "").trim();
if (token && !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error("GOOGLE_SITE_VERIFICATION must contain only letters, digits, _ and -");

const template = readFileSync(join(dist, "index.html"), "utf8");
if (!template.includes("<!--seo:start-->") || !template.includes("<!--seo:end-->")) throw new Error("index.html lost its seo markers.");
const ROOT = '<div id="root"></div>';
if (!template.includes(ROOT)) throw new Error('Could not find <div id="root"></div> in dist/index.html');

function headFor({ title, description, canonical, noindex, jsonld }) {
  const lines = [`<title>${esc(title)}</title>`];
  if (description) lines.push(`<meta name="description" content="${esc(description)}" />`);
  lines.push(`<meta name="robots" content="${noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX}" />`);
  if (canonical) lines.push(`<link rel="canonical" href="${esc(canonical)}" />`);
  if (token) lines.push(`<meta name="google-site-verification" content="${token}" />`);
  if (!noindex) {
    lines.push(
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="Narayanix Connect" />`,
      `<meta property="og:locale" content="en_IN" />`,
      `<meta property="og:title" content="${esc(title)}" />`,
      `<meta property="og:description" content="${esc(description)}" />`,
      `<meta property="og:url" content="${esc(canonical)}" />`,
      `<meta property="og:image" content="${OG_IMAGE.url}" />`,
      `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
      `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
      `<meta property="og:image:alt" content="${esc(OG_IMAGE.alt)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${esc(title)}" />`,
      `<meta name="twitter:description" content="${esc(description)}" />`,
      `<meta name="twitter:image" content="${OG_IMAGE.url}" />`,
    );
  }
  if (jsonld) lines.push(`<script type="application/ld+json" id="jsonld">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>`);
  return lines.map((l) => "    " + l).join("\n");
}

function build({ route, body, ...seo }) {
  const head = headFor(seo);
  let html = template.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, `<!--seo:start-->\n${head}\n    <!--seo:end-->`);
  html = html.replace(ROOT, `<div id="root">${body}</div>`);
  return html;
}

function write(file, html) {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, html);
}

// Public pages
for (const page of PAGES) {
  const r = seoFor(page.path, SITE_URL);
  const html = build({
    body: renderPage(page.path),
    title: r.title,
    description: r.description,
    canonical: r.canonical,
    noindex: r.noindex,
    jsonld: schemaGraph(page.path),
  });
  write(page.path === "/" ? join(dist, "index.html") : join(dist, page.path, "index.html"), html);
}

// App shell for dynamic URLs (certificate results, admin): never indexed, no canonical, empty root.
write(join(dist, "app-shell.html"), build({ body: "", title: seoFor("/admin", SITE_URL).title, description: "", canonical: null, noindex: true, jsonld: null }));

// Genuine 404 page.
write(join(dist, "404.html"), build({ body: renderPage("/this-page-does-not-exist"), title: seoFor("/404", SITE_URL).title, description: "", canonical: null, noindex: true, jsonld: null }));

// The sitemap must list exactly the canonical, indexable pages.
const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
const inMap = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
const expected = PAGES.filter((p) => p.inSitemap && p.indexable).map((p) => (p.path === "/" ? `${SITE_URL}/` : `${SITE_URL}${p.path}`)).sort();
if (JSON.stringify(inMap) !== JSON.stringify(expected)) {
  throw new Error(`sitemap.xml does not match the indexable pages.\n  sitemap : ${inMap.join(", ")}\n  expected: ${expected.join(", ")}`);
}

if (!process.env.KEEP_SSR) rmSync(resolve(".ssr"), { recursive: true, force: true });
console.log(`[seo] Prerendered ${PAGES.length} pages + app-shell.html + 404.html; sitemap matches (${expected.length} URLs).${token ? " GSC token injected." : ""}`);
