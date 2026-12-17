import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BRAND, HOME_TITLE, ORG, SITE_URL, cleanProfiles } from "./config";
import { PAGES, ROBOTS_NOINDEX, seoFor } from "./pages";
import { schemaGraph } from "./schema";
import { FAQS, SERVICES } from "./siteContent";

describe("page metadata", () => {
  it("has the 8 expected public pages", () => {
    expect(PAGES.map((p) => p.path)).toEqual(["/", "/about", "/services", "/industries", "/faq", "/contact", "/proposal", "/verify"]);
  });

  it("uses the requested home title format", () => {
    expect(HOME_TITLE.startsWith("Narayanix Connect – Official Website |")).toBe(true);
  });

  it("gives every page a unique brand title and description of sensible length", () => {
    const titles = new Set(PAGES.map((p) => p.title));
    const descs = new Set(PAGES.map((p) => p.description));
    expect(titles.size).toBe(PAGES.length);
    expect(descs.size).toBe(PAGES.length);
    for (const p of PAGES) {
      expect(p.title).toContain(BRAND);
      expect(p.title.length).toBeLessThanOrEqual(70);
      expect(p.description.length).toBeGreaterThanOrEqual(70);
      expect(p.description.length).toBeLessThanOrEqual(175);
      expect(`${p.title} ${p.description}`).not.toMatch(/NarayaniX|NARAYANIX/);
    }
  });

  it("builds an absolute canonical for every page and none for private or unknown URLs", () => {
    expect(seoFor("/", SITE_URL).canonical).toBe(`${SITE_URL}/`);
    expect(seoFor("/about/", SITE_URL).canonical).toBe(`${SITE_URL}/about`);
    for (const path of ["/verify/NXC-INT-2026-ABCDEF", "/admin", "/admin/certificates", "/nope"]) {
      const r = seoFor(path, SITE_URL);
      expect(r.noindex).toBe(true);
      expect(r.canonical).toBeNull();
    }
    expect(ROBOTS_NOINDEX).toContain("noindex");
  });
});

describe("structured data", () => {
  it("emits Organization, WebSite, WebPage and breadcrumbs", () => {
    const g = schemaGraph("/about") as { "@graph": Array<Record<string, unknown>> };
    const types = g["@graph"].map((n) => n["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "AboutPage", "BreadcrumbList"]));
    expect(g["@graph"].find((n) => n["@type"] === "BreadcrumbList")).toBeTruthy();
  });

  it("emits no graph for private pages", () => {
    expect(schemaGraph("/admin")).toBeNull();
    expect(schemaGraph("/verify/ABC")).toBeNull();
  });

  it("never invents organisation facts", () => {
    const text = JSON.stringify(schemaGraph("/"));
    expect(text).not.toMatch(/parentOrganization|aggregateRating|sameAs/); // sameAs only appears when real profiles exist
    expect(ORG.sameAs).toEqual([]);
  });

  it("adds sameAs only for valid https profiles", () => {
    expect(cleanProfiles(["", "javascript:alert(1)", "http://x.com/a", "https://www.linkedin.com/company/example", "https://www.linkedin.com/company/example"])).toEqual([
      "https://www.linkedin.com/company/example",
    ]);
    const g = schemaGraph("/", ["https://www.linkedin.com/company/example"]) as { "@graph": Array<Record<string, unknown>> };
    expect(g["@graph"][0].sameAs).toEqual(["https://www.linkedin.com/company/example"]);
  });

  it("lists every service and FAQ in the JSON-LD of its page", () => {
    const s = schemaGraph("/services") as { "@graph": Array<Record<string, unknown>> };
    const list = s["@graph"].find((n) => n["@type"] === "ItemList") as { itemListElement: unknown[] };
    expect(list.itemListElement).toHaveLength(SERVICES.length);
    const f = schemaGraph("/faq") as { "@graph": Array<Record<string, unknown>> };
    const faq = f["@graph"].find((n) => n["@type"] === "FAQPage") as { mainEntity: unknown[] };
    expect(faq.mainEntity).toHaveLength(FAQS.length);
  });

  it("keeps the services in structured data identical to the Services page", () => {
    const page = readFileSync("src/pages/ServicesPage.tsx", "utf8");
    for (const s of SERVICES) expect(page).toContain(s.name);
  });
});

describe("static files", () => {
  it("sitemap.xml lists exactly the indexable pages", () => {
    const xml = readFileSync("public/sitemap.xml", "utf8");
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    const expected = PAGES.filter((p) => p.inSitemap && p.indexable)
      .map((p) => (p.path === "/" ? `${SITE_URL}/` : `${SITE_URL}${p.path}`))
      .sort();
    expect(locs).toEqual(expected);
  });

  it("robots.txt protects private areas and declares the sitemap", () => {
    const txt = readFileSync("public/robots.txt", "utf8");
    expect(txt).toMatch(/Disallow:\s*\/admin/);
    expect(txt).toMatch(/Disallow:\s*\/verify\//);
    expect(txt).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(txt).not.toMatch(/^Disallow:\s*\/\s*$/m);
  });

  it("index.html carries no stale brand spelling, keywords or static JSON-LD", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).not.toMatch(/NarayaniX|name="keywords"|ld\+json/);
  });
});
