import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { useSettings } from "../context/SettingsContext";
import { cleanProfiles, OG_IMAGE, SITE_URL } from "../seo/config";
import { ROBOTS_INDEX, ROBOTS_NOINDEX, seoFor } from "../seo/pages";
import { schemaGraph } from "../seo/schema";

/**
 * Keeps the title, description, canonical URL, social tags, robots meta and JSON-LD in step with the page
 * while people move around the single-page app. The same values are written into the HTML of every public
 * page at build time (scripts/seo-postbuild.mjs), so crawlers get them before any JavaScript runs.
 * All values come from src/seo, the single source of truth.
 */

function setMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}

function setJsonLd(data: unknown | null) {
  let el = document.head.querySelector<HTMLScriptElement>("script#jsonld");
  if (!data) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = "jsonld";
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function RouteSeo() {
  const { pathname } = useLocation();
  const { settings } = useSettings();
  const profiles = cleanProfiles([settings.facebook, settings.linkedin, settings.instagram, settings.youtube]).join("|");

  useEffect(() => {
    const seo = seoFor(pathname, SITE_URL);

    document.title = seo.title;
    setMeta("name", "robots", seo.noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX);
    setCanonical(seo.canonical);

    setMeta("property", "og:title", seo.title);
    setMeta("name", "twitter:title", seo.title);
    if (seo.description) {
      setMeta("name", "description", seo.description);
      setMeta("property", "og:description", seo.description);
      setMeta("name", "twitter:description", seo.description);
    } else {
      document.head.querySelector('meta[name="description"]')?.remove();
    }
    if (seo.canonical) setMeta("property", "og:url", seo.canonical);
    setMeta("property", "og:image", OG_IMAGE.url);

    setJsonLd(seo.noindex ? null : schemaGraph(pathname, profiles ? profiles.split("|") : []));
  }, [pathname, profiles]);

  return null;
}

export default RouteSeo;
