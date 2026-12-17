// SEO regression check. Run after a build:  npm run build && npm run seo:check   (also fine on its own)
// Reads dist/ exactly as a search engine would see the HTML files, before any JavaScript runs.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SITE = "https://narayanixconnect.in";
const dist = "dist";
let failed = 0;
const ok = (name, cond, detail = "") => {
  if (!cond) failed++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? "  -> " + detail : ""}`);
};
const read = (f) => (existsSync(join(dist, f)) ? readFileSync(join(dist, f), "utf8") : null);
const one = (html, re) => (html.match(re) || [])[1];
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

// --- sitemap
const sitemap = read("sitemap.xml");
ok("sitemap.xml exists", !!sitemap);
const urls = [...(sitemap || "").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok("sitemap has no duplicates", new Set(urls).size === urls.length);
ok("sitemap lists only canonical https URLs of narayanixconnect.in", urls.every((u) => u.startsWith(SITE + "/") && !u.includes("?") && !u.includes("#") && (u === SITE + "/" || !u.endsWith("/"))));
ok("sitemap never lists /admin or /verify/<id>", !urls.some((u) => /\/admin|\/verify\//.test(u)));

// --- robots.txt
const robots = read("robots.txt") || "";
ok("robots.txt points to the sitemap", robots.includes(`Sitemap: ${SITE}/sitemap.xml`));
ok("robots.txt blocks /admin and /verify/<id>", /Disallow:\s*\/admin/.test(robots) && /Disallow:\s*\/verify\//.test(robots));
ok("robots.txt does not block the whole site or /assets", !/^Disallow:\s*\/\s*$/m.test(robots) && !/Disallow:\s*\/assets/.test(robots));
ok("robots.txt keeps the /verify landing page crawlable", /Allow:\s*\/verify\/\$/.test(robots));

// --- per-page checks
const titles = new Map(), descs = new Map();
const paths = urls.map((u) => new URL(u).pathname);
const fileFor = (p) => (p === "/" ? "index.html" : join(p.slice(1), "index.html"));

for (const u of urls) {
  const p = new URL(u).pathname;
  const html = read(fileFor(p));
  const tag = `[${p}]`;
  if (!html) { ok(`${tag} prerendered file exists`, false, fileFor(p)); continue; }
  const title = decode(one(html, /<title>([\s\S]*?)<\/title>/) || "");
  const desc = decode(one(html, /<meta name="description" content="([^"]*)"/) || "");
  ok(`${tag} title present, 20-70 chars`, title.length >= 20 && title.length <= 70, `${title.length}: ${title}`);
  ok(`${tag} title uses the brand "Narayanix Connect"`, title.includes("Narayanix Connect"));
  ok(`${tag} description 70-175 chars`, desc.length >= 70 && desc.length <= 175, String(desc.length));
  ok(`${tag} canonical is its own URL`, html.includes(`<link rel="canonical" href="${u}" />`));
  ok(`${tag} robots allows indexing`, /<meta name="robots" content="index, follow/.test(html) && !/noindex/i.test(html.replace(/<script[\s\S]*?<\/script>/g, "")));
  ok(`${tag} exactly one <h1> with text`, (html.match(/<h1[\s>]/g) || []).length === 1 && /<h1[^>]*>[\s\S]*?\w[\s\S]*?<\/h1>/.test(html));
  ok(`${tag} og:title / og:url / og:image / twitter:card present`, ["og:title", "og:url", "og:image"].every((k) => html.includes(`property="${k}"`)) && html.includes('name="twitter:card"'));
  ok(`${tag} no deprecated keywords meta`, !/name="keywords"/.test(html));
  ok(`${tag} no mixed-case brand "NarayaniX" in visible HTML`, !html.replace(/<script[\s\S]*?<\/script>/g, "").includes("NarayaniX"));
  ok(`${tag} every <img> has alt`, !(html.match(/<img\b[^>]*>/g) || []).some((i) => !/\balt=/.test(i)));
  ok(`${tag} prerendered body has real content (> 1 KB of text)`, html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").length > 1000);
  ok(`${tag} unique title`, !titles.has(title), `also ${titles.get(title)}`); titles.set(title, p);
  ok(`${tag} unique description`, !descs.has(desc), `also ${descs.get(desc)}`); descs.set(desc, p);

  // JSON-LD
  const raw = one(html, /<script type="application\/ld\+json" id="jsonld">([\s\S]*?)<\/script>/);
  let g = null;
  try { g = JSON.parse(raw); } catch { /* reported below */ }
  const nodes = g?.["@graph"] || [];
  const types = nodes.map((n) => n["@type"]);
  ok(`${tag} JSON-LD parses with Organization, WebSite and a WebPage`, !!g && types.includes("Organization") && types.includes("WebSite") && nodes.some((n) => /Page$/.test(n["@type"])));
  if (p !== "/") ok(`${tag} JSON-LD has BreadcrumbList`, types.includes("BreadcrumbList"));
  if (p === "/services") ok(`${tag} JSON-LD lists Service items`, nodes.some((n) => n["@type"] === "ItemList" && n.itemListElement?.every((e) => e.item?.["@type"] === "Service")));
  if (p === "/faq") {
    const faq = nodes.find((n) => n["@type"] === "FAQPage");
    const asked = (html.match(/aria-expanded=/g) || []).length;
    ok(`${tag} FAQPage JSON-LD matches the visible questions`, !!faq && faq.mainEntity.length === asked && asked > 0, `${faq?.mainEntity?.length} vs ${asked}`);
  }
  ok(`${tag} JSON-LD makes no unverifiable claims (rating, parentOrganization)`, !/aggregateRating|parentOrganization|"review"/.test(raw || ""));

  // links
  const links = [...html.matchAll(/<a\b[^>]*\bhref="(\/[^"#]*)/g)].map((m) => m[1].replace(/\/$/, "") || "/");
  const broken = [...new Set(links)].filter((l) => !paths.includes(l) && l !== "/verify");
  ok(`${tag} every internal link points to a real page`, broken.length === 0, broken.join(", "));
  if (p === "/") {
    const need = paths.filter((x) => x !== "/");
    ok(`${tag} home links to every public page`, need.every((x) => links.includes(x)), need.filter((x) => !links.includes(x)).join(", "));
  }
}

// --- noindex pages
for (const [file, label] of [["app-shell.html", "app shell (/admin, /verify/<id>)"], ["404.html", "404 page"]]) {
  const html = read(file);
  ok(`${label}: exists`, !!html);
  if (!html) continue;
  ok(`${label}: noindex, no canonical, no JSON-LD`, /<meta name="robots" content="noindex, nofollow"/.test(html) && !/rel="canonical"/.test(html) && !/ld\+json/.test(html));
}
ok("404 page says Page Not Found", /Page Not Found/.test(read("404.html") || ""));
ok("app shell root is empty (no leaked page content)", /<div id="root"><\/div>/.test(read("app-shell.html") || ""));

// --- GSC token (only when supplied)
const token = process.env.GOOGLE_SITE_VERIFICATION;
if (token) ok("Google verification meta tag is on the home page", (read("index.html") || "").includes(`name="google-site-verification" content="${token}"`));

// --- hosting config
const yaml = ["../render.yaml", "render.yaml"].map((f) => (existsSync(f) ? readFileSync(f, "utf8") : null)).find(Boolean);
if (yaml) {
  ok("render.yaml has no catch-all /* rewrite (keeps real 404s)", !/source:\s*\/\*\s*$/m.test(yaml));
  ok("render.yaml rewrites /admin/* and /verify/* to the noindex app shell", /source:\s*\/admin\/\*/.test(yaml) && /source:\s*\/verify\/\*/.test(yaml) && /app-shell\.html/.test(yaml));
}

console.log(failed ? `\n${failed} SEO check(s) failed` : "\nAll SEO checks passed");
process.exit(failed ? 1 : 0);
