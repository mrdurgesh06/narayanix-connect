// Runs after `vite build`. For every public page it writes dist/<page>/index.html with that page's own
// <title>, description and canonical already in the HTML, so search engines see correct tags on the very
// first response (before any JavaScript runs). It also checks that the public routes match the sitemap.

// Keep PAGES in sync with src/components/RouteSeo.tsx.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SITE = "https://narayanixconnect.in";
const BRAND = "NarayaniX Connect";

const PAGES = {
  "/about": [
    `About Us | ${BRAND}`,
    "Learn about NarayaniX Connect: who we are, how we work and how we help growing enterprises deliver better customer experience and run smarter business operations.",
  ],
  "/services": [
    `Services: Customer Experience, Sales Enablement & Operations | ${BRAND}`,
    "Explore NarayaniX Connect services: customer experience, business operations, sales enablement and digital engagement, delivered with technology and quality monitoring.",
  ],
  "/industries": [
    `Industries We Serve: Healthcare, BFSI, E-commerce, Education | ${BRAND}`,
    "NarayaniX Connect supports healthcare, BFSI, e-commerce, education and other industries with customer experience and business operations programs.",
  ],
  "/faq": [`FAQ | ${BRAND}`, "Answers to common questions about NarayaniX Connect, our services and how we work with clients."],
  "/contact": [`Contact Us | ${BRAND}`, "Get in touch with NarayaniX Connect for customer experience and business operations support."],
  "/proposal": [
    `Book a Demo / Request a Proposal | ${BRAND}`,
    "Request a demo or a tailored proposal from NarayaniX Connect for your customer experience and business operations needs.",
  ],
  "/verify": [
    `Verify a Certificate | ${BRAND}`,
    "Verify an internship or training certificate issued by NarayaniX Connect using its Certificate ID or QR code.",
  ],
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

try {
  const dist = "dist";
  const indexPath = join(dist, "index.html");
  if (!existsSync(indexPath)) {
    console.log("[seo] dist/index.html not found, skipping.");
    process.exit(1);
  }

  const base = readFileSync(indexPath, "utf8");

  for (const [route, [title, description]] of Object.entries(PAGES)) {
    const url = `${SITE}${route}`;
    let html = base;

    html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
    html = html.replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${esc(description)}$2`);
    html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
    html = html.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`);
    html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`);
    html = html.replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(title)}$2`);
    html = html.replace(/(<meta property="og:description"\s+content=")[^"]*(")/, `$1${esc(description)}$2`);
    html = html.replace(/(<meta name="twitter:description"\s+content=")[^"]*(")/, `$1${esc(description)}$2`);

    html = html.replace(/<div id="root">[\s\S]*?<ul>/, '<div id="root"><h1>' + esc(title.split(" | ")[0]) + '</h1><p>' + esc(description) + '</p><ul>');
    if (!html.includes('rel="canonical" href="' + url + '"')) throw Error("Canonical missing: " + route);
    const folder = join(dist, route);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "index.html"), html);
  }

  const sitemapPath = join(dist, "sitemap.xml");
  const map = readFileSync(sitemapPath, "utf8");
  for (const path of ["/", ...Object.keys(PAGES)]) {
    if (!map.includes("<loc>" + SITE + path + "</loc>")) throw Error("Missing sitemap entry " + path);
  }
  const token = process.env.GOOGLE_SITE_VERIFICATION;
  if (token) {
    if (!/^[A-Za-z0-9_-]+$/.test(token)) throw Error("Expected only Google verification token");
    writeFileSync(indexPath, base.replace("</head>", '<meta name="google-site-verification" content="' + token + '"></head>'));
  }
  console.log("[seo] Public pages and sitemap checked.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
