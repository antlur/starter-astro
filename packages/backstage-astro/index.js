import { BackstageClient } from "@antlur/backstage";

export function createBackstageClient({ token, accountId, baseURL }) {
  if (!token || !accountId) {
    throw new Error("BACKSTAGE_API_KEY and BACKSTAGE_ACCOUNT_ID are required when BACKSTAGE_SOURCE=api.");
  }
  return new BackstageClient({ baseURL: baseURL || "https://bckstg.app/api", token, accountId });
}

export async function readSite(client, loadPages = () => client.pages.getHeadlessPages()) {
  // Pages are account-wide. Never guess which website owns them.
  const websites = await client.website.getWebsites();
  if (!Array.isArray(websites) || websites.length !== 1 || !websites[0]?.id) {
    throw new Error("This starter expects exactly one Backstage website per account. The current Pages SDK does not filter pages by website yet.");
  }
  const [website] = websites;
  const [pages, routePaths] = await Promise.all([loadPages(), client.website.getWebsiteRoutes(website.id)]);
  if (!Array.isArray(pages)) throw new Error("Backstage did not return a pages collection.");
  if (!Array.isArray(routePaths)) throw new Error("Backstage did not return a routes collection.");
  return { website, pages, routePaths };
}

export const BACKSTAGE_REQUEST_CONCURRENCY = 4;

export const mapWithConcurrency = async (items, concurrency, task) => {
  const results = new Array(items.length);
  let nextIndex = 0;

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await task(items[index]);
    }
  }));

  return results;
};

export const normalizeRoutePath = (value) => {
  if (
    !value.startsWith("/")
    || value.startsWith("//")
    || value.includes("?")
    || value.includes("#")
    || value.includes("\\")
    || value.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Site routes must be safe absolute paths: " + value);
  }

  const segments = value.split("/").filter(Boolean);
  return segments.length === 0 ? "/" : `/${segments.join("/")}/`;
};

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export const pageForCanonicalRoute = (path, resolution, pages) => {
  if (!isRecord(resolution) || resolution.type !== "page" || !isRecord(resolution.meta) || !isRecord(resolution.data)) return null;
  if (resolution.meta.type !== "page" || typeof resolution.meta.path !== "string") return null;

  const canonicalPath = normalizeRoutePath(path);
  if (normalizeRoutePath(resolution.meta.path) !== canonicalPath) {
    throw new Error(`Backstage resolved ${path} to a different canonical page path.`);
  }

  const resolvedId = resolution.data.id;
  if (typeof resolvedId !== "string" && typeof resolvedId !== "number") return null;
  const page = pages.find((candidate) => candidate.id === String(resolvedId));

  return page ? { ...page, pathname: canonicalPath } : null;
};

export const resolveCanonicalPageRoutes = async (paths, pages, resolver) => {
  const resolved = await mapWithConcurrency(paths, BACKSTAGE_REQUEST_CONCURRENCY, async (path) => ({ path, value: await resolver(path) }));
  const routedPages = [];
  const unhandledPaths = [];

  for (const { path, value } of resolved) {
    const page = pageForCanonicalRoute(path, value, pages);
    if (page) routedPages.push(page);
    else unhandledPaths.push(path);
  }

  return { pages: routedPages, unhandledPaths, resolutions: resolved };
};
