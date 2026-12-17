import { renderToString } from "react-dom/server";
import { StaticRouter, Routes } from "react-router";

import { SettingsProvider } from "./context/SettingsContext";
import { publicRoutes } from "./routes/publicRoutes";

/**
 * Build-time prerender (see scripts/seo-postbuild.mjs). Renders one public URL to plain HTML so that
 * the real headings, text and navigation links are in the HTML file itself.
 */
export function renderPage(url: string): string {
  return renderToString(
    <SettingsProvider>
      <StaticRouter location={url}>
        <Routes>{publicRoutes}</Routes>
      </StaticRouter>
    </SettingsProvider>
  );
}

export { PAGES, seoFor, ROBOTS_INDEX, ROBOTS_NOINDEX } from "./seo/pages";
export { schemaGraph } from "./seo/schema";
export { SITE_URL, OG_IMAGE } from "./seo/config";
