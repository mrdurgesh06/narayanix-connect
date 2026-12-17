#!/usr/bin/env node
// Checks that a deployed site really serves the new certificate UI and talks to the right API.
//   node scripts/verify-deploy.mjs https://narayanixconnect.in https://narayanix-connect-1.onrender.com
// Needs Node 18+. Read-only: it only performs GET requests.
const [site, api] = process.argv.slice(2).map((u) => (u || "").replace(/\/+$/, ""));
if (!site || !api) { console.error("usage: node scripts/verify-deploy.mjs <site-url> <api-url>"); process.exit(2); }

let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  - " + detail : ""}`); if (!ok) failed++; };
const get = async (url) => { try { const r = await fetch(url, { redirect: "follow" }); return { r, text: await r.text() }; } catch (e) { return { err: e.message }; } };

// 1. which bundle is the site serving?
const home = await get(site + "/");
check("site reachable", !!home.r && home.r.ok, home.err || String(home.r?.status));
const scripts = [...(home.text || "").matchAll(/src="([^"]*\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
check("index.html references a hashed bundle", scripts.length > 0, scripts[0] || "none found");

const ver = await get(site + "/version.json");
let v = null; try { v = JSON.parse(ver.text); } catch { /* ignore */ }
check("/version.json present (build fingerprint)", !!v?.build, v ? `build ${v.build}, built ${v.builtAt}` : "missing: the site was built from an OLD commit or from another folder");

// 2. does the bundle contain the new UI and none of the old one?
let code = "";
for (const s of scripts) { const g = await get(new URL(s, site + "/").href); code += g.text || ""; }
// lazy chunks too (React.lazy / dynamic import), followed recursively: chunks import other chunks
const seen = new Set();
const queue = [code];
while (queue.length) {
  const src = queue.pop();
  for (const m of src.matchAll(/["'`](?:\.\/|assets\/)([A-Za-z0-9_.-]+\.js)["'`]/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    const g = await get(`${site}/assets/${m[1]}`);
    if (g.r?.ok) { code += g.text; queue.push(g.text); }
  }
}
for (const needle of ["Authorized Signatories", "Company Logos", "Bulk Generate", "Certificate Settings", "/admin/certificates/assets/"]) {
  check(`bundle contains "${needle}"`, code.includes(needle));
}
check('bundle no longer contains the old "Manage setup" panel', !code.includes("Manage setup"));

// 3. SPA fallback for deep links
const deep = await get(site + "/admin/certificates/generate");
check("deep link /admin/certificates/generate serves the app (rewrite rule)", !!deep.r && deep.r.ok && /<div id="root"/.test(deep.text || ""), String(deep.r?.status));
const ver2 = await get(site + "/verify/NXC-INT-2026-ABCDEF");
check("deep link /verify/<id> serves the app", !!ver2.r && ver2.r.ok && /<div id="root"/.test(ver2.text || ""), String(ver2.r?.status));

// 3b. SEO behaviour of the deployed site (what Googlebot receives)
const raw = async (url) => { try { const r = await fetch(url, { redirect: "manual" }); return { r, text: await r.text() }; } catch (e) { return { err: e.message }; } };
const own = new URL(site);
for (const path of ["/about", "/services", "/industries", "/faq", "/contact", "/proposal", "/verify"]) {
  const g = await raw(site + path);
  const t = g.text || "";
  check(`SEO ${path}: 200 without redirect`, g.r?.status === 200, g.err || String(g.r?.status) + (g.r?.headers.get("location") ? " -> " + g.r.headers.get("location") : ""));
  check(`SEO ${path}: own title, canonical and an <h1> in the raw HTML`, /<title>[^<]*Narayanix Connect/.test(t) && t.includes(`rel="canonical" href="https://narayanixconnect.in${path}"`) && /<h1[\s>]/.test(t));
}
const hm = await raw(site + "/");
check("SEO /: title, canonical, JSON-LD, robots index", /<title>Narayanix Connect/.test(hm.text || "") && /rel="canonical" href="https:\/\/narayanixconnect\.in\/"/.test(hm.text || "") && /ld\+json/.test(hm.text || "") && !/noindex/.test((hm.text || "").replace(/<script[\s\S]*?<\/script>/g, "")));
const nf = await raw(site + "/this-page-does-not-exist-" + Date.now());
check("unknown URL returns a real HTTP 404 (not a soft 404)", nf.r?.status === 404, String(nf.r?.status));
check("404 page is noindex", /name="robots" content="noindex/.test(nf.text || ""));
const vs = await raw(site + "/verify/NXC-INT-2026-ABCDEF");
check("/verify/<id> serves the app with noindex and no canonical", vs.r?.status === 200 && /name="robots" content="noindex/.test(vs.text || "") && !/rel="canonical"/.test(vs.text || ""), String(vs.r?.status));
const ad = await raw(site + "/admin/login");
check("/admin/* serves the app with noindex (meta + X-Robots-Tag header)", ad.r?.status === 200 && /name="robots" content="noindex/.test(ad.text || "") && /noindex/i.test(ad.r?.headers.get("x-robots-tag") || ""), `${ad.r?.status} header=${ad.r?.headers.get("x-robots-tag")}`);
const rb = await get(site + "/robots.txt");
check("robots.txt serves text with the sitemap line", /Sitemap:\s*https:\/\/narayanixconnect\.in\/sitemap\.xml/.test(rb.text || ""));
const sm = await get(site + "/sitemap.xml");
check("sitemap.xml lists 8 URLs", ((sm.text || "").match(/<loc>/g) || []).length === 8, String((sm.text || "").match(/<loc>/g)?.length));
if (own.hostname === "narayanixconnect.in") {
  const h = await raw("http://narayanixconnect.in/");
  check("http:// redirects (301/308) to https://narayanixconnect.in/", [301, 308].includes(h.r?.status) && /^https:\/\/narayanixconnect\.in\/?$/.test(h.r?.headers.get("location") || ""), `${h.r?.status} ${h.r?.headers.get("location")}`);
  const w = await raw("https://www.narayanixconnect.in/about");
  check("www redirects (301/308) to the bare domain, keeping the path", [301, 308].includes(w.r?.status) && (w.r?.headers.get("location") || "").startsWith("https://narayanixconnect.in/about"), `${w.r?.status} ${w.r?.headers.get("location")}`);
}

// 4. API
const h = await get(api + "/api/health");
let hj = null; try { hj = JSON.parse(h.text); } catch { /* ignore */ }
check("API health", hj?.status === "ok", h.err || h.text.slice(0, 80));
check("API reports a version and the certificate features", !!hj?.version && String(hj?.features || "").length > 0, hj ? `version ${hj.version}` : "");
const prot = await get(api + "/api/admin/certificates/options");
check("management API exists and is protected (401, not 404)", prot.r?.status === 401, String(prot.r?.status));
const pub = await get(api + "/api/certificates/verify/NXC-INT-1900-AAAAAA");
check("public verify endpoint answers 404 for an unknown id", pub.r?.status === 404, String(pub.r?.status));
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
