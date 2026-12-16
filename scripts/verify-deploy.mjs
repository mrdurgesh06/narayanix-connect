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
// lazy chunks too (React.lazy / dynamic import)
for (const m of code.matchAll(/["'`]\.\/([A-Za-z0-9_-]+\.js)["'`]/g)) { const g = await get(`${site}/assets/${m[1]}`); if (g.r?.ok) code += g.text; }
for (const needle of ["Authorized Signatories", "Company Logos", "Bulk Generate", "Certificate Settings", "/admin/certificates/assets/"]) {
  check(`bundle contains "${needle}"`, code.includes(needle));
}
check('bundle no longer contains the old "Manage setup" panel', !code.includes("Manage setup"));

// 3. SPA fallback for deep links
const deep = await get(site + "/admin/certificates/generate");
check("deep link /admin/certificates/generate serves the app (rewrite rule)", !!deep.r && deep.r.ok && /<div id="root"/.test(deep.text || ""), String(deep.r?.status));
const ver2 = await get(site + "/verify/NXC-INT-2026-ABCDEF");
check("deep link /verify/<id> serves the app", !!ver2.r && ver2.r.ok && /<div id="root"/.test(ver2.text || ""), String(ver2.r?.status));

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
