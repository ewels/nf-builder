import type { Plugin } from "vite";

const PROJECT = "nf-builder";

/** The public site: the docs at its root (with the share card, `og/index.png`) and the app under `app/` (ADR 0129). */
export const SITE_URL = `https://ewels.github.io/${PROJECT}`;

/** Link previews and the canonical link need absolute URLs, whatever the base path. */
export function fillSiteUrl(html: string): string {
  return html.replaceAll("%SITE_URL%", SITE_URL);
}

export function siteUrl(): Plugin {
  return {
    name: "nf-builder:site-url",
    transformIndexHtml: {
      order: "pre",
      handler: fillSiteUrl,
    },
  };
}
