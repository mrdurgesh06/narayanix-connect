import { BRAND, ORG, SITE_URL, cleanProfiles } from "./config";
import { normalizePath, PAGES } from "./pages";
import { FAQS, SERVICES } from "./siteContent";

type Json = Record<string, unknown>;

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

function organization(extraProfiles: string[]): Json {
  const sameAs = cleanProfiles([...ORG.sameAs, ...extraProfiles]);
  const org: Json = {
    "@type": "Organization",
    "@id": ORG_ID,
    name: BRAND,
    alternateName: ORG.alternateNames,
    url: `${SITE_URL}/`,
    logo: { "@type": "ImageObject", url: ORG.logo, width: ORG.logoWidth, height: ORG.logoHeight },
    image: ORG.image,
    description: "Technology-enabled customer experience, sales enablement and business operations for growing enterprises in India.",
    email: ORG.email,
    telephone: ORG.telephone,
    address: { "@type": "PostalAddress", addressCountry: ORG.addressCountry },
    areaServed: { "@type": "Country", name: "India" },
    contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: ORG.email, telephone: ORG.telephone, areaServed: "IN" }],
  };
  if (sameAs.length) org.sameAs = sameAs;
  return org;
}

function website(): Json {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: `${SITE_URL}/`,
    name: BRAND,
    alternateName: ORG.alternateNames.filter((n) => n !== "narayanixconnect.in"),
    inLanguage: "en-IN",
    publisher: { "@id": ORG_ID },
  };
}

/**
 * JSON-LD for one page. Only pages that are really offered to search engines get a graph with a WebPage;
 * everything it says is also visible on the page.
 */
export function schemaGraph(pathname: string, socialProfiles: string[] = []): Json | null {
  const path = normalizePath(pathname);
  const page = PAGES.find((p) => p.path === path);
  if (!page || !page.indexable) return null;

  const url = path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`;
  const graph: Json[] = [organization(socialProfiles), website()];

  const webPage: Json = {
    "@type": page.pageType,
    "@id": `${url}#webpage`,
    url,
    name: page.title,
    description: page.description,
    inLanguage: "en-IN",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": ORG_ID },
  };
  if (path !== "/") webPage.breadcrumb = { "@id": `${url}#breadcrumb` };
  graph.push(webPage);

  if (path !== "/") {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: page.crumb, item: url },
      ],
    });
  }

  if (path === "/services") {
    graph.push({
      "@type": "ItemList",
      "@id": `${url}#services`,
      name: `${BRAND} services`,
      itemListElement: SERVICES.map((s, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Service",
          "@id": `${url}#${s.id}`,
          name: s.name,
          description: s.description,
          serviceType: s.name,
          provider: { "@id": ORG_ID },
          areaServed: { "@type": "Country", name: "India" },
          url: `${url}#${s.id}`,
        },
      })),
    });
  }

  if (path === "/faq") {
    webPage.mainEntity = FAQS.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    }));
  }

  return { "@context": "https://schema.org", "@graph": graph };
}
