# Update: SEO + footer verify link + certificate company name

Files ko project mein same path par copy/overwrite karein.

## package.json mein ek line badlein (file overwrite NA karein)
"build": "tsc -b && vite build",
ko is se replace karein:
"build": "tsc -b && vite build && node scripts/seo-postbuild.mjs",

## Changes
- index.html: canonical / og:url / JSON-LD ab https://narayanixconnect.in (pehle .com tha), og-image, Organization + WebSite schema
- public/robots.txt, sitemap.xml, og-image.png, logo.png
- src/components/RouteSeo.tsx: har page ka apna title / description / canonical; /admin aur /verify/<ID> noindex
- scripts/seo-postbuild.mjs: build ke baad har page ka HTML apne title/description ke saath banta hai
- Footer: Resources mein "Verify Certificate" link
- Certificate: sirf "NarayaniX Connect" (Pvt. Ltd. hata diya) - CertificateView.tsx, VerifyCertificate.tsx
