import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Sets the title, description, canonical URL, social tags and robots meta for every page.
 * (The site is a single-page app, so without this every URL would share the home page's tags.)
 * Keep the PAGES list in sync with scripts/seo-postbuild.mjs.
 */

const SITE = "https://narayanixconnect.in";
const BRAND = "NarayaniX Connect";

type PageSeo = { title: string; description: string; noindex?: boolean };

const PAGES: Record<string, PageSeo> = {
  "/": {
    title: "NarayaniX Connect | Customer Experience & Business Operations, Powered by Technology",
    description:
      "NarayaniX Connect designs and runs technology-enabled customer experience, sales enablement and business operations programs for growing enterprises, built on real-time analytics, CRM integration and AI-assisted quality monitoring.",
  },
  "/about": {
    title: `About Us | ${BRAND}`,
    description:
      "Learn about NarayaniX Connect: who we are, how we work and how we help growing enterprises deliver better customer experience and run smarter business operations.",
  },
  "/services": {
    title: `Services: Customer Experience, Sales Enablement & Operations | ${BRAND}`,
    description:
      "Explore NarayaniX Connect services: customer experience, business operations, sales enablement and digital engagement, delivered with technology and quality monitoring.",
  },
  "/industries": {
    title: `Industries We Serve: Healthcare, BFSI, E-commerce, Education | ${BRAND}`,
    description:
      "NarayaniX Connect supports healthcare, BFSI, e-commerce, education and other industries with customer experience and business operations programs.",
  },
  "/faq": {
    title: `FAQ | ${BRAND}`,
    description: "Answers to common questions about NarayaniX Connect, our services and how we work with clients.",
  },
  "/contact": {
    title: `Contact Us | ${BRAND}`,
    description: "Get in touch with NarayaniX Connect for customer experience and business operations support.",
  },
  "/proposal": {
    title: `Book a Demo / Request a Proposal | ${BRAND}`,
    description: "Request a demo or a tailored proposal from NarayaniX Connect for your customer experience and business operations needs.",
  },
  "/verify": {
    title: `Verify a Certificate | ${BRAND}`,
    description:
      "Verify an internship or training certificate issued by NarayaniX Connect using its Certificate ID or QR code.",
  },
};

const NOT_INDEXED: PageSeo = { title: BRAND, description: "", noindex: true };

function seoFor(pathname: string): PageSeo {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (PAGES[path]) return PAGES[path];
  if (path.startsWith("/verify/")) {
    return { title: `Certificate Verification | ${BRAND}`, description: "", noindex: true };
  }
  if (path.startsWith("/admin")) return { ...NOT_INDEXED, title: `Admin | ${BRAND}` };
  return { ...NOT_INDEXED, title: `Page not found | ${BRAND}` };
}

function setMeta(selector: string, attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function RouteSeo() {
  const { pathname } = useLocation();

  useEffect(() => {
    const seo = seoFor(pathname);
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    const url = `${SITE}${path === "/" ? "/" : path}`;

    document.title = seo.title;

    if (seo.description) {
      setMeta('meta[name="description"]', "name", "description", seo.description);
      setMeta('meta[property="og:description"]', "property", "og:description", seo.description);
      setMeta('meta[name="twitter:description"]', "name", "twitter:description", seo.description);
    }

    setMeta('meta[property="og:title"]', "property", "og:title", seo.title);
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", seo.title);
    setMeta('meta[property="og:url"]', "property", "og:url", url);
    setMeta(
      'meta[name="robots"]',
      "name",
      "robots",
      seo.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1"
    );

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }, [pathname]);

  return null;
}

export default RouteSeo;
