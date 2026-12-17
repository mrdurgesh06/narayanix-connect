import { BRAND, HOME_DESCRIPTION, HOME_TITLE } from "./config";

export type PageSeo = {
  path: string;
  title: string;
  description: string;
  /** Name used in the breadcrumb trail. */
  crumb: string;
  /** schema.org type of the page itself. */
  pageType: "WebPage" | "AboutPage" | "ContactPage" | "FAQPage" | "CollectionPage";
  /** false = never offered to search engines (noindex). */
  indexable: boolean;
  /** Listed in sitemap.xml. Only canonical, indexable public pages. */
  inSitemap: boolean;
};

/** Every public, indexable page of the website. Order = order in the sitemap. */
export const PAGES: PageSeo[] = [
  { path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION, crumb: "Home", pageType: "WebPage", indexable: true, inSitemap: true },
  {
    path: "/about",
    title: `About ${BRAND} | Mission, Vision & Values`,
    description:
      "About Narayanix Connect: who we are, what we stand for and how we help growing enterprises deliver better customer experience and run smarter business operations.",
    crumb: "About",
    pageType: "AboutPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/services",
    title: `Services: Customer Experience, Sales & Operations | ${BRAND}`,
    description:
      "Narayanix Connect services: customer experience, sales and lead management, business operations, digital engagement, and AI-assisted analytics and quality monitoring.",
    crumb: "Services",
    pageType: "CollectionPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/industries",
    title: `Industries We Serve: Healthcare, BFSI, E-commerce | ${BRAND}`,
    description:
      "Narayanix Connect supports healthcare, BFSI, e-commerce, education and other industries with customer experience and business operations programs.",
    crumb: "Industries",
    pageType: "CollectionPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/faq",
    title: `Frequently Asked Questions | ${BRAND}`,
    description:
      "Answers to common questions about Narayanix Connect: what we do, how programs go live, integrations, quality, pricing and data security.",
    crumb: "FAQ",
    pageType: "FAQPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/contact",
    title: `Contact ${BRAND} | Get in Touch`,
    description:
      "Contact Narayanix Connect by phone, email or the enquiry form for customer experience and business operations support. Working hours: Monday to Saturday.",
    crumb: "Contact",
    pageType: "ContactPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/proposal",
    title: `Request a Proposal or Demo | ${BRAND}`,
    description:
      "Request a demo or a tailored proposal from Narayanix Connect. Tell us about your customer experience and business operations needs and we will respond with a plan.",
    crumb: "Request a Proposal",
    pageType: "WebPage",
    indexable: true,
    inSitemap: true,
  },
  {
    path: "/verify",
    title: `Verify a Certificate | ${BRAND}`,
    description:
      "Verify an internship or training certificate issued by Narayanix Connect with its Certificate ID or by scanning the QR code on the certificate.",
    crumb: "Verify a Certificate",
    pageType: "WebPage",
    indexable: true,
    inSitemap: true,
  },
];

export type ResolvedSeo = {
  title: string;
  description: string;
  canonical: string | null;
  noindex: boolean;
  page: PageSeo | null;
};

export function normalizePath(pathname: string): string {
  const clean = pathname.split("?")[0].split("#")[0];
  return clean.length > 1 ? clean.replace(/\/+$/, "") : clean || "/";
}

/** What search engines should see for any URL of the site. Unknown URLs are noindex. */
export function seoFor(pathname: string, siteUrl: string): ResolvedSeo {
  const path = normalizePath(pathname);
  const page = PAGES.find((p) => p.path === path);
  if (page) {
    return { title: page.title, description: page.description, canonical: path === "/" ? `${siteUrl}/` : `${siteUrl}${path}`, noindex: !page.indexable, page };
  }
  if (path.startsWith("/verify/")) {
    return { title: `Certificate Verification | ${BRAND}`, description: "", canonical: null, noindex: true, page: null };
  }
  if (path.startsWith("/admin")) {
    return { title: `Admin | ${BRAND}`, description: "", canonical: null, noindex: true, page: null };
  }
  return { title: `Page not found | ${BRAND}`, description: "", canonical: null, noindex: true, page: null };
}

export const ROBOTS_INDEX = "index, follow, max-image-preview:large, max-snippet:-1";
export const ROBOTS_NOINDEX = "noindex, nofollow";
