import sitemap from "@astrojs/sitemap";
import type { AstroIntegration } from "astro";
import { readFile } from "node:fs/promises";
import { redirectPathKey } from "../lib/backstage/redirects";
import { readStaticCanonical, readStaticRobots, staticRedirectPattern } from "../lib/static-page-seo.mjs";
import { applicationRoutePaths, normalizeRoutePath } from "./routes";

export function staticSitemap(siteUrl: string): AstroIntegration {
  const site = new URL(siteUrl);
  const compatibilityPages = new Set<string>();
  let output: URL;
  const readPage = (path: string) => readFile(new URL(`.${path}index.html`, output), "utf8")
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ERR_INVALID_FILE_URL_PATH" || error instanceof URIError) return "";
      throw error;
    });
  const integration = sitemap({
    filter: (url) => !compatibilityPages.has(url) && !["/404/", "/404.html"].includes(new URL(url).pathname),
    serialize: async (item) => {
      const path = new URL(item.url).pathname;
      if (!path.endsWith("/")) return item;
      // Astro reports prerendered runtime redirects as pages in the build list.
      return staticRedirectPattern.test(await readPage(path)) ? undefined : item;
    },
  });
  const writeSitemap = integration.hooks["astro:build:done"];
  return {
    ...integration,
    hooks: {
      ...integration.hooks,
      "astro:build:done": async (options) => {
        output = options.dir;
        // Reject invalid canonicals before the sitemap integration's serializer can swallow an error.
        for (const path of applicationRoutePaths.map(normalizeRoutePath)) {
          const page = new URL(path, site);
          const html = await readPage(page.pathname);
          const canonical = readStaticCanonical(html);
          if (!canonical || canonical === page.href || staticRedirectPattern.test(html)) continue;

          const target = new URL(canonical);
          if (target.origin !== site.origin || target.username || target.password || target.search || target.hash) {
            throw new Error(`Canonical target for ${path} must be a same-site page path.`);
          }
          redirectPathKey(target.pathname);
          const destination = target.pathname.endsWith("/") ? await readPage(target.pathname) : "";
          if (readStaticCanonical(destination) !== target.href || staticRedirectPattern.test(destination)
            || readStaticRobots(destination)?.toLowerCase().split(/[\s,]+/).includes("noindex")) {
            throw new Error(`Canonical target for ${path} must be a built, self-canonical, indexable page, not a redirect.`);
          }
          compatibilityPages.add(page.href);
        }
        return writeSitemap?.(options);
      },
    },
  };
}
