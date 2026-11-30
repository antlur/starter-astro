import sitemap from "@astrojs/sitemap";
import type { AstroIntegration } from "astro";
import { readFile } from "node:fs/promises";

export function staticSitemap(): AstroIntegration {
  let output: URL;
  const integration = sitemap({
    filter: (url) => !["/404/", "/404.html"].includes(new URL(url).pathname),
    serialize: async (item) => {
      const path = new URL(item.url).pathname;
      if (!path.endsWith("/")) return item;
      const html = await readFile(new URL(`.${path}index.html`, output), "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT" || error.code === "ERR_INVALID_FILE_URL_PATH" || error instanceof URIError) return "";
        throw error;
      });
      // Astro reports prerendered runtime redirects as pages in the build list.
      return /<meta\s+http-equiv="refresh"\s+content="\d+;url=/i.test(html) ? undefined : item;
    },
  });
  const writeSitemap = integration.hooks["astro:build:done"];
  return {
    ...integration,
    hooks: {
      ...integration.hooks,
      "astro:build:done": (options) => {
        output = options.dir;
        return writeSitemap?.(options);
      },
    },
  };
}
