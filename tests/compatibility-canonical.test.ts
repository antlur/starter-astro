import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = promisify(execFile);
const siteUrl = "https://starter.example";
const compatibilityPath = "/legacy-location/";
const primaryPath = "/location/";
const compatibilityUrl = `${siteUrl}${compatibilityPath}`;
const primaryUrl = `${siteUrl}${primaryPath}`;

const outputFiles = async (directory: string, expression: RegExp): Promise<string[]> =>
  (await readdir(directory, { recursive: true })).filter((file): file is string =>
    typeof file === "string" && expression.test(path.basename(file)));

const pageHtml = async (directory: string, route: string): Promise<string> =>
  readFile(path.join(directory, route.replace(/^\//, ""), "index.html"), "utf8");

const canonical = (html: string): string | undefined =>
  html.match(/<link\b[^>]*\brel="canonical"[^>]*\bhref="([^"]+)"/i)?.[1];

const robots = (html: string): string | undefined =>
  html.match(/<meta\b[^>]*\bname="robots"[^>]*\bcontent="([^"]+)"/i)?.[1];

const title = (html: string): string | undefined => html.match(/<title>([^<]+)<\/title>/i)?.[1];

test("renders a 200 compatibility page with a same-site canonical in production and preview", async () => {
  const fixtureRoot = await realpath(await mkdtemp(path.join(os.tmpdir(), "starter-compatibility-canonical-")));
  const outputRoot = path.join(fixtureRoot, "outputs");
  const copiedFiles = [
    "astro.config.mjs",
    "tsconfig.json",
    "package.json",
    "backstage.config.ts",
    "backstage.theme-tokens.ts",
  ];
  const copiedDirectories = ["src", "public"];
  const dependencies = path.join(root, "node_modules");
  const fixtureDependencies = path.join(fixtureRoot, "node_modules");

  try {
    await mkdir(fixtureDependencies);
    await Promise.all([
      ...copiedFiles.map((file) => cp(path.join(root, file), path.join(fixtureRoot, file))),
      ...copiedDirectories.map((directory) => cp(path.join(root, directory), path.join(fixtureRoot, directory), { recursive: true })),
      ...(await readdir(dependencies)).filter((name) => !name.startsWith("."))
        .map((name) => symlink(path.join(dependencies, name), path.join(fixtureDependencies, name), "dir")),
    ]);
    await mkdir(path.join(fixtureRoot, "src/pages"), { recursive: true });
    await writeFile(
      path.join(fixtureRoot, "src/site/application-route-paths.json"),
      `${JSON.stringify([compatibilityPath], null, 2)}\n`,
    );
    await writeFile(path.join(fixtureRoot, "src/pages/legacy-location.astro"), `---
import SiteLayout from "../layouts/SiteLayout.astro";
import { getSiteBuild } from "../site/build";

const { content, routePlan } = await getSiteBuild();
---

<SiteLayout
  pageTitle="Legacy location compatibility"
  site={content.site}
  pathname="${compatibilityPath}"
  canonicalPath={import.meta.env.COMPAT_FIXTURE_TARGET}
  navigation={routePlan.navigation}
  footerNavigation={routePlan.footerNavigation}
  routePaths={content.routePaths}
  alerts={content.alerts}
  locations={content.locations}
  showLocationHours={false}
>
  <h1>Legacy location compatibility</h1>
</SiteLayout>
`);

    const buildSite = async (indexable: boolean, label: string, target = primaryPath): Promise<string> => {
      const outputDirectory = path.join(outputRoot, label);
      await run(process.execPath, [
        path.join(dependencies, "astro/bin/astro.mjs"),
        "build",
        "--outDir",
        outputDirectory,
      ], {
        cwd: fixtureRoot,
        env: {
          ...process.env,
          ASTRO_TELEMETRY_DISABLED: "1",
          BACKSTAGE_SOURCE: "fixture",
          BACKSTAGE_FIXTURE: "",
          COMPAT_FIXTURE_TARGET: target,
          NODE_ENV: "production",
          SITE_INDEXABLE: String(indexable),
          SITE_URL: siteUrl,
        },
      });
      return outputDirectory;
    };

    const production = await buildSite(true, "production");
    const productionCompatibility = await pageHtml(production, compatibilityPath);
    const productionPrimary = await pageHtml(production, primaryPath);
    assert.match(productionCompatibility, /<h1>Legacy location compatibility<\/h1>/);
    assert.notEqual(title(productionCompatibility), title(productionPrimary));
    assert.equal(canonical(productionCompatibility), primaryUrl);
    assert.equal(robots(productionCompatibility), "index,follow");
    assert.equal(canonical(productionPrimary), primaryUrl);
    assert.equal(robots(productionPrimary), "index,follow");

    const productionSitemapFiles = await outputFiles(production, /^sitemap.*\.xml$/i);
    assert.ok(productionSitemapFiles.length > 0, "Production must emit a sitemap.");
    const productionSitemap = (await Promise.all(
      productionSitemapFiles.map((file) => readFile(path.join(production, file), "utf8")),
    )).join("\n");
    assert.ok(productionSitemap.includes(`<loc>${primaryUrl}</loc>`));
    assert.equal(productionSitemap.includes(`<loc>${compatibilityUrl}</loc>`), false);

    const preview = await buildSite(false, "preview");
    const previewCompatibility = await pageHtml(preview, compatibilityPath);
    const previewPrimary = await pageHtml(preview, primaryPath);
    assert.equal(title(previewCompatibility), title(productionCompatibility));
    assert.equal(canonical(previewCompatibility), primaryUrl);
    assert.equal(robots(previewCompatibility), "noindex,nofollow");
    assert.equal(title(previewPrimary), title(productionPrimary));
    assert.equal(canonical(previewPrimary), primaryUrl);
    assert.equal(robots(previewPrimary), "noindex,nofollow");
    assert.deepEqual(await outputFiles(preview, /^sitemap.*\.xml$/i), []);

    await assert.rejects(buildSite(true, "invalid", "/missing/"), /must be a built, self-canonical, indexable page/);
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});
