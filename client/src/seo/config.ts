/**
 * Single source of truth for everything search engines and social networks see.
 * Used by the running app (RouteSeo), by the build-time prerender (scripts/seo-postbuild.mjs) and by the tests.
 */

export const SITE_URL = "https://narayanixconnect.in";

/** The official brand spelling. Use this everywhere text is written for people or machines. */
export const BRAND = "Narayanix Connect";

/** The one short phrase that says what the business does. It must match what the pages really offer. */
export const TAGLINE = "Customer Experience & BPO";

export const HOME_TITLE = `${BRAND} – Official Website | ${TAGLINE}`;

export const HOME_DESCRIPTION =
  "Official website of Narayanix Connect: technology-enabled customer experience, sales enablement and business operations for growing enterprises in India.";

export const ORG = {
  name: BRAND,
  /** Other ways the brand is written on the site, certificates or in old links. Real variants only. */
  alternateNames: ["NarayaniX Connect", "NARAYANIX Connect", "NarayanixConnect", "narayanixconnect.in"],
  email: "info@narayanixconnect.in",
  /** Same number the Contact page and footer show by default (SettingsContext). Edit there and here together. */
  telephone: "+919761495457",
  addressCountry: "IN",
  logo: `${SITE_URL}/logo.png`,
  logoWidth: 700,
  logoHeight: 560,
  image: `${SITE_URL}/og-image.png`,
  /**
   * Official profiles (LinkedIn, Facebook, Instagram, YouTube ...). Add only real, public https:// URLs of
   * profiles you own. The live site also adds the links saved in Admin > Settings automatically.
   */
  sameAs: [] as string[],
};

export const OG_IMAGE = { url: `${SITE_URL}/og-image.png`, width: 1200, height: 630, alt: `${BRAND} logo` };

/** Keeps only valid public https URLs, de-duplicated. */
export function cleanProfiles(urls: Array<string | undefined | null>): string[] {
  const out = new Set<string>();
  for (const u of urls) {
    const v = (u ?? "").trim();
    if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(v)) continue;
    out.add(v);
  }
  return [...out];
}
