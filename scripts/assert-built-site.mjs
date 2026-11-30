import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, sep } from "node:path";
import applicationRoutePaths from "../src/site/application-route-paths.json" with { type: "json" };
import { readStaticCanonical, readStaticRobots, staticRedirectPattern as redirectPattern } from "../src/lib/static-page-seo.mjs";
import { assertApplicationRoutesEmitted } from "./assert-application-routes.mjs";

const mode = process.argv[2];

if (mode !== "preview" && mode !== "indexable") {
  throw new Error("Pass either 'preview' or 'indexable'.");
}

const dist = resolve("dist");
const siteUrl = process.env.SITE_URL ? new URL(process.env.SITE_URL) : null;
const measurementId = process.env.GOOGLE_ANALYTICS_ID?.trim();
const baseUrl = siteUrl || new URL("https://starter.example");
const files = listFiles(dist);
const htmlFiles = files.filter((file) => file.endsWith(".html"));

assertApplicationRoutesEmitted(applicationRoutePaths, htmlFiles);
assert.ok(htmlFiles.includes("index.html"), "The built site must include its home page.");
assert.ok(htmlFiles.length > 0, "The build must contain rendered HTML pages.");

const canonicalUrls = new Set();
const compatibilityUrls = new Map();
const applicationUrls = new Set(applicationRoutePaths.map((path) => new URL(path.replace(/\/+$/, "") + "/", baseUrl).href));
const redirectUrls = [];

for (const file of htmlFiles) {
  const html = readFileSync(resolve(dist, file), "utf8");
  const routePath = routeForFile(file);
  const title = html.match(/<title>(.*?)<\/title>/is)?.[1];
  const robots = readStaticRobots(html);

  assert.ok(title?.trim(), `${file} must render a document title.`);
  const redirect = html.match(redirectPattern)?.[1];
  if (redirect) {
    const target = decodeEntities(redirect);
    assert.ok(target.startsWith("/") && !target.startsWith("//"), `${file} redirect must be local.`);
    const link = new URL(target, baseUrl);
    assert.equal(link.origin, baseUrl.origin, `${file} redirect must stay on the same origin.`);
    assert.notEqual(link.href, new URL(routePath, baseUrl).href, `${file} cannot redirect to itself.`);
    assert.match(robots ?? "", /^noindex\b/i, `${file} redirect must not be indexed.`);
    const canonical = readStaticCanonical(html);
    assert.ok(canonical, `${file} redirect must include a canonical URL.`);
    assert.equal(new URL(canonical, baseUrl).href, link.href, `${file} redirect must identify its target as canonical.`);
    assert.ok([...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].some(([, href]) => decodeEntities(href) === target), `${file} redirect needs a fallback link.`);
    assert.doesNotMatch(html, /<script\b|<form\b/i, `${file} redirect must not execute scripts or contain forms.`);
    const destination = resolve(dist, fileForPath(link.pathname));
    assert.ok(existsSync(destination), `${file} redirect destination must exist.`);
    assert.doesNotMatch(readFileSync(destination, "utf8"), redirectPattern, `${file} redirect cannot point to another redirect.`);
    redirectUrls.push(new URL(routePath, baseUrl).href);
    continue;
  }
  assert.match(html, /<html\b[^>]*\blang=["'][^"']+["']/i, `${file} must declare its document language.`);
  assert.match(html, /<a\b[^>]*\bhref=["']#main-content["'][^>]*>[\s\S]*?Skip to content/i, `${file} must render the skip link.`);
  assert.match(html, /<main\b[^>]*\bid=["']main-content["']/i, `${file} must render the main landmark.`);
  assert.ok(robots, `${file} must render a robots directive.`);

  const googleTags = [...html.matchAll(/<script\b[^>]*\bsrc=["']https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=([^"']+)["']/gi)];
  if (mode === "preview" || file === "404.html") {
    assert.equal(googleTags.length, 0, `${file} must not load the Google tag.`);
  } else if (measurementId && /^G-[A-Z0-9]+$/.test(measurementId)) {
    assert.deepEqual(googleTags.map((match) => match[1]), [measurementId], `${file} must load one configured Google tag.`);
  }

  if (file === "404.html") {
    assert.match(robots, /noindex\s*,\s*nofollow/i, "The 404 recovery page must not be indexed.");
    assert.match(html, /href=["']\/["'][^>]*>Home<\/a>/i, "The 404 recovery page must link to Home.");
  } else if (mode === "preview") {
    assert.match(robots, /noindex\s*,\s*nofollow/i, `${file} must remain noindex in preview builds.`);
  } else {
    assert.match(robots, /index\s*,\s*follow/i, `${file} must be indexable in production builds.`);
    const canonical = readStaticCanonical(html);
    assert.ok(canonical, `${file} must include a canonical URL.`);
    const canonicalUrl = new URL(canonical);
    assert.equal(canonicalUrl.origin, baseUrl.origin, `${file} canonical URL must use the configured site origin.`);
    const pageUrl = new URL(routePath, baseUrl).href;
    if (canonicalUrl.href === pageUrl) canonicalUrls.add(pageUrl);
    else {
      assert.ok(applicationUrls.has(pageUrl), `${file} canonical URL must match its rendered route.`);
      compatibilityUrls.set(pageUrl, canonicalUrl.href);
    }
  }

  assertLocalBusinessStructuredData(html, file);

  for (const imageTag of html.matchAll(/<img\b[^>]*>/gi)) {
    assert.match(imageTag[0], /\salt(?:=["'][^"']*["']|(?=\s|\/?>))/i, `${file} contains an image without an alt attribute.`);
    const attributes = [...imageTag[0].matchAll(/\s([-\w:]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)].map((match) => match[1].toLowerCase());
    if (attributes.includes("srcset")) {
      assert.equal(attributes.filter((name) => name === "src").length, 1, `${file} must emit one src for a responsive image.`);
    }
  }

  for (const anchor of html.matchAll(/<a\b[^>]*\bhref=(["'])(.*?)\1[^>]*>/gi)) {
    const href = decodeEntities(anchor[2].trim());
    if (!href || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(href)) continue;

    const link = new URL(href, new URL(routePath, baseUrl));
    if (link.origin !== baseUrl.origin) continue;

    const target = fileForPath(link.pathname);
    assert.ok(existsSync(resolve(dist, target)), `${file} links to missing local output: ${href}`);
  }
}

const robotsTxt = readFileSync(resolve(dist, "robots.txt"), "utf8");

if (mode === "preview") {
  assert.match(robotsTxt, /Disallow:\s*\//i, "Preview robots.txt must block crawling.");
  assert.doesNotMatch(robotsTxt, /^Sitemap:/im, "Preview robots.txt must not advertise a sitemap.");
  assert.equal(files.some((file) => /^sitemap.*\.xml$/i.test(file)), false, "Preview builds must not emit a sitemap.");
} else {
  assertIndexableRobots(robotsTxt, new URL("sitemap-index.xml", baseUrl).href);
  assert.match(robotsTxt, new RegExp(`Sitemap:\\s*${escapeRegExp(new URL("sitemap-index.xml", baseUrl).href)}`, "i"));

  const sitemapFiles = files.filter((file) => /^sitemap.*\.xml$/i.test(file));
  assert.ok(sitemapFiles.length > 0, "Indexable builds must emit a sitemap.");
  const sitemapUrls = new Set(
    sitemapFiles.flatMap((file) => [...readFileSync(resolve(dist, file), "utf8").matchAll(/<loc>(.*?)<\/loc>/gi)].map((match) => decodeEntities(match[1])))
  );

  for (const canonical of canonicalUrls) {
    assert.ok(sitemapUrls.has(canonical), `The sitemap must include ${canonical}.`);
  }
  for (const [page, canonical] of compatibilityUrls) {
    assert.ok(canonicalUrls.has(canonical), `${page} must point to a rendered self-canonical page.`);
    assert.ok(!sitemapUrls.has(page), `The sitemap must not list compatibility page ${page}.`);
  }
  for (const redirect of redirectUrls) {
    assert.ok(!sitemapUrls.has(redirect), `The sitemap must not list redirect ${redirect}.`);
  }
}

const publicText = files
  .filter((file) => /\.(?:html|js|css|json|txt|xml)$/i.test(file))
  .map((file) => readFileSync(resolve(dist, file), "utf8"))
  .join("\n");
assert.doesNotMatch(publicText, /BACKSTAGE_API_KEY/, "Server-only credential names must not ship in public assets.");
if (process.env.BACKSTAGE_API_KEY) {
  assert.equal(publicText.includes(process.env.BACKSTAGE_API_KEY), false, "The Backstage API key must not ship in public assets.");
}

console.log(`Built ${mode} site checks passed for ${htmlFiles.length} routes.`);

function listFiles(directory, parent = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = parent ? `${parent}${sep}${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(resolve(directory, entry.name), relative) : [relative.split(sep).join("/")];
  });
}

function assertLocalBusinessStructuredData(html, file) {
  const scripts = [...html.matchAll(/<script type=["']application\/ld\+json["']>([\s\S]*?)<\/script>/gi)];

  for (const [, json] of scripts) {
    const parsed = JSON.parse(json);
    const schemas = Array.isArray(parsed) ? parsed : [parsed];

    for (const schema of schemas) {
      const types = Array.isArray(schema?.["@type"]) ? schema["@type"] : [schema?.["@type"]];
      if (!types.includes("LocalBusiness")) continue;

      assert.equal(schema["@context"], "https://schema.org", `${file} LocalBusiness JSON-LD must use schema.org.`);
      assert.ok(typeof schema.name === "string" && schema.name.trim(), `${file} LocalBusiness JSON-LD must include a name.`);

      if (schema.address != null) {
        assert.equal(schema.address["@type"], "PostalAddress", `${file} LocalBusiness address must use PostalAddress.`);
      }

      if (schema.openingHoursSpecification != null) {
        assert.ok(Array.isArray(schema.openingHoursSpecification), `${file} openingHoursSpecification must be an array.`);
        for (const hours of schema.openingHoursSpecification) {
          assert.equal(hours["@type"], "OpeningHoursSpecification", `${file} opening hours must use OpeningHoursSpecification.`);
          assert.match(hours.dayOfWeek, /^https:\/\/schema\.org\/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, `${file} opening hours must name a schema.org weekday.`);
          assert.match(hours.opens, /^\d{2}:\d{2}$/, `${file} opening hours must include a valid opening time.`);
          assert.match(hours.closes, /^\d{2}:\d{2}$/, `${file} opening hours must include a valid closing time.`);
        }
      }
    }
  }
}

function routeForFile(file) {
  if (file === "index.html") return "/";
  if (file.endsWith("/index.html")) return `/${file.slice(0, -"index.html".length)}`;
  return `/${file.slice(0, -".html".length)}`;
}

function fileForPath(pathname) {
  const decoded = decodeURIComponent(pathname);
  const relative = decoded.replace(/^\/+/, "");
  if (!relative || decoded.endsWith("/")) return `${relative}${relative && !relative.endsWith("/") ? "/" : ""}index.html`;
  return relative;
}

function decodeEntities(value) {
  return value.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertIndexableRobots(robotsTxt, sitemapUrl) {
  const groups = [];
  let agents = [];
  let rules = [];
  const flush = () => {
    if (agents.length === 0 && rules.length === 0) return;
    groups.push({
      agents: agents.map((agent) => agent.toLowerCase()),
      rules,
    });
    agents = [];
    rules = [];
  };

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (rules.length > 0) flush();
      agents.push(value);
      continue;
    }
    if (field === "sitemap") {
      flush();
      groups.push({ agents: [], rules: [["sitemap", value]] });
      continue;
    }
    rules.push([field, value]);
  }
  flush();

  const rulesFor = (agent) => groups.find((group) => group.agents.includes(agent.toLowerCase()))?.rules ?? [];
  const allowsRoot = (agent) => rulesFor(agent).some(([field, value]) => field === "allow" && value === "/");
  const disallowsRoot = (agent) => rulesFor(agent).some(([field, value]) => field === "disallow" && value === "/");

  assert.equal(allowsRoot("*"), true, "Indexable robots.txt must allow general crawling.");
  assert.equal(disallowsRoot("*"), false, "Indexable robots.txt must not block general crawling.");
  for (const agent of ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"]) {
    assert.equal(allowsRoot(agent), true, `Indexable robots.txt must allow ${agent}.`);
  }
  for (const agent of ["CCBot", "Bytespider"]) {
    assert.equal(disallowsRoot(agent), true, `Indexable robots.txt must block ${agent}.`);
  }
  assert.equal(
    groups.some((group) => group.rules.some(([field, value]) => field === "sitemap" && value === sitemapUrl)),
    true,
    "Indexable robots.txt must advertise the sitemap.",
  );
}
