import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { build, preview } from "astro";
import { readThemeTokenDeclarations } from "../backstage.theme-tokens";
import { loadBlockManifests } from "../src/lib/backstage/block-manifests";
import { buildLegacyFormPlan } from "../src/lib/backstage/legacy-form-plan";
import { buildLegacyMigrationPlan } from "../src/lib/backstage/legacy-migration-plan";
import { openTableReservationUrl } from "../src/lib/open-table";
import locationsManifest from "../src/blocks/locations/manifest.json";
import newsletterManifest from "../src/blocks/newsletter-signup/manifest.json";
import archiveManifest from "../src/blocks/press-archive/manifest.json";
import openTableManifest from "../src/blocks/open-table-reservations/manifest.json";

const root = fileURLToPath(new URL("../", import.meta.url));
const { parseDocument, DomUtils } = createRequire(import.meta.resolve("sanitize-html"))("htmlparser2");

test("static fixture builds isolate local design and pull both Brand and Theme only when opted in", async () => {
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "starter-design-source-"));
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const cssPaths = ["brand", "theme", "ui"].map((name) => path.join(root, `src/styles/tokens/${name}.css`));
  const before = await Promise.all(cssPaths.map((file) => readFile(file, "utf8")));
  process.env.NODE_ENV = "production";
  process.env.BACKSTAGE_SOURCE = "fixture";
  process.env.SITE_INDEXABLE = "false";
  process.env.SITE_URL = "https://starter.example";
  try {
    for (const source of ["local", "backstage"]) {
      process.env.BACKSTAGE_SITE_PROFILE = source === "backstage" ? "restaurant" : "";
      await build({
        root,
        outDir: path.join(outputDirectory, "dist"),
        logLevel: "silent",
      });
      execFileSync(process.execPath, [path.join(root, "scripts/assert-theme-token-output.mjs"), source], { cwd: outputDirectory });
      const html = await readFile(path.join(outputDirectory, "dist/index.html"), "utf8");
      assert.match(html, /Fieldwork Coffee/, "Design selection must not replace fixture content.");
    }
    assert.deepEqual(await Promise.all(cssPaths.map((file) => readFile(file, "utf8"))), before, "Builds must not rewrite local token files.");
  } finally {
    for (const key of envKeys) restoreEnv(key, previousEnv.get(key));
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

const restoreEnv = (key: string, value: string | undefined): void => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const attributePattern = (name: string, value?: string): RegExp => value === undefined
  ? new RegExp(`(?:^|\\s)${name}(?=\\s|>|$)`)
  : new RegExp(`(?:^|\\s)${name}="${escapeRegExp(value)}"`);

const firstTag = (html: string, expression: RegExp, label: string): string => {
  const match = html.match(expression);
  assert.ok(match, `Expected rendered ${label}.`);
  return match[0];
};

type JsonLdDocument = Record<string, unknown>;

const jsonLdDocuments = (html: string): JsonLdDocument[] => [...html.matchAll(
  /(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)<\/script>/g,
)].map(([, openingTag, body]) => {
  assert.equal(openingTag, '<script type="application/ld+json">', "JSON-LD should use the shared JsonLd script shape.");
  const value: unknown = JSON.parse(body ?? "");
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value), "Each JSON-LD script must contain an object.");
  return value as JsonLdDocument;
});

const schemasOfType = (documents: JsonLdDocument[], type: string): JsonLdDocument[] =>
  documents.filter((document) => document["@type"] === type);

const oneSchemaOfType = (documents: JsonLdDocument[], type: string): JsonLdDocument => {
  const matches = schemasOfType(documents, type);
  assert.equal(matches.length, 1, `Expected one ${type} JSON-LD document.`);
  const [document] = matches;
  assert.ok(document);
  return document;
};

test("Astro renders editorial fixtures accessibly and shares sanitized rich-text styling with Contact Form", async () => {
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "starter-astro-rendered-blocks-"));
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "SITE_INDEXABLE", "SITE_URL"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));

  process.env.NODE_ENV = "production";
  process.env.BACKSTAGE_SOURCE = "fixture";
  process.env.SITE_INDEXABLE = "false";
  process.env.SITE_URL = "https://starter.example";

  try {
    await build({ root, outDir: outputDirectory, logLevel: "silent" });
    const html = await readFile(path.join(outputDirectory, "__qa", "rendered-blocks", "index.html"), "utf8");

    const video = firstTag(html, /<video\b[^>]*>/, "background video");
    assert.match(video, attributePattern("src", "https://media.example.test/fieldwork-tour.mp4"));
    assert.match(video, attributePattern("poster", "https://images.example.test/fieldwork-tour-poster.jpg"));
    for (const [name, value] of [
      ["muted", undefined],
      ["loop", undefined],
      ["playsinline", undefined],
      ["preload", "none"],
      ["aria-hidden", "true"],
      ["tabindex", "-1"],
    ] as const) {
      assert.match(video, attributePattern(name, value));
    }
    assert.match(html, /<h1\b[^>]*>A video hero rendered by Astro<\/h1>/);
    assert.match(html, /<section\b[^>]*class="hero hero--text-only"[^>]*>[\s\S]*?<h2\b[^>]*>A hero with no photo yet<\/h2>/);
    const heroes = [...html.matchAll(/<figure class="hero__media"[^>]*>[\s\S]*?<\/figure>/g)].map((match) => match[0]);
    assert.equal(heroes.length, 3);
    assert.match(heroes[0]!, /aria-roledescription="carousel"/);
    assert.match(heroes[0]!, /aria-label="Play image rotation"[\s\S]*?aria-label="Previous image"/);
    assert.equal([...heroes[0]!.matchAll(/data-hero-slide/g)].length, 10);
    assert.match(heroes[1]!, /data-hero-carousel/);
    assert.doesNotMatch(heroes[1]!, /data-hero-toggle/);
    assert.doesNotMatch(heroes[2]!, /data-hero-carousel|data-hero-toggle/);
    const heroSections = footerWithClass(footerElements(parseDocument(html), "section"), "hero");
    const centeredHeroes = footerWithClass(heroSections, "hero--centered-logo");
    assert.equal(centeredHeroes.length, 2, "only photo heroes with a logo and no copy center the logo");
    for (const hero of centeredHeroes) {
      const [logo] = footerWithClass(footerElements(hero, "img"), "hero__logo");
      assert.equal(logo?.attribs?.alt, "Fieldwork Coffee mark");
      assert.equal(logo.attribs?.width, "64");
      assert.equal(logo.attribs?.height, "64");
    }
    const heroWithCopy = heroSections.find((section) => footerElements(section, "h2").some((heading) => footerText(heading) === "Cafe stories"));
    assert.ok(heroWithCopy);
    assert.ok(!footerClasses(heroWithCopy).includes("hero--centered-logo"));
    assert.equal(footerWithClass(footerElements(heroWithCopy, "img"), "hero__logo").length, 1);
    assert.equal(footerElements(heroWithCopy, "a")[0]?.attribs?.href, "/location/");
    assert.equal([...html.matchAll(/<h1\b/g)].length, 1, "the page should have one primary heading");
    assert.match(html, /<h2\b[^>]*>Ricotta gnocchi<\/h2>[\s\S]*?>25<\/[^>]+>[\s\S]*?With <em>sage<\/em> and brown butter\.[\s\S]*?<h2\b[^>]*>Grilled trout<\/h2>[\s\S]*?>Market price<\/[^>]+>/);
    assert.doesNotMatch(html, /unsafeSpecial\(\)/);
    const specialImage = firstTag(html, /<img\b(?=[^>]*src="https:\/\/images\.example\.test\/trout\.jpg")[^>]*>/, "optional menu special photo");
    assert.match(specialImage, attributePattern("alt", "Grilled trout with lemon"));
    assert.doesNotMatch(html, /Empty gallery heading must not render|Empty links heading must not render/);
    assert.doesNotMatch(html, /Empty reviews heading must not render|Sample reviews/);
    assert.match(html, /<h2\b[^>]*>Editorial quote fixture<\/h2>/);
    assert.match(html, /<blockquote\b[^>]*><p\b[^>]*>[^<]*&lt;b&gt;Quote fixture as plain text\.&lt;\/b&gt;/);
    assert.match(html, /href="\/menu\/"[^>]*>Explore the menu<\/a>/);

    const renderedGallerySections = footerElements(parseDocument(html), "section");
    const galleryByName = (name: string): HtmlNode => {
      const gallery = renderedGallerySections.find((section) => section.attribs?.["aria-label"] === name);
      assert.ok(gallery, `Expected rendered gallery "${name}".`);
      return gallery;
    };
    for (const [name, imageCount] of [
      ["Photo viewer gallery fixture", 2],
      ["Single photo viewer fixture", 1],
    ] as const) {
      const gallery = galleryByName(name);
      assert.ok(Object.hasOwn(gallery.attribs ?? {}, "data-gallery-lightbox"));
      const [dialog] = footerElements(gallery, "dialog");
      assert.ok(dialog, `Expected a native photo viewer dialog in "${name}".`);
      assert.ok(dialog.attribs?.["aria-label"], "The native dialog should have an accessible name.");
      const photos = footerElements(gallery, "a")
        .filter((anchor) => Object.hasOwn(anchor.attribs ?? {}, "data-gallery-photo"));
      assert.equal(photos.length, imageCount);
      for (const [index, photo] of photos.entries()) {
        const [thumbnail] = footerElements(photo, "img");
        assert.ok(thumbnail, "Each fallback photo anchor should contain its thumbnail.");
        assert.equal(photo.attribs?.href, "/favicon.svg", "The anchor should link directly to a safe local image.");
        assert.equal(thumbnail.attribs?.src, photo.attribs?.href);
        assert.ok(thumbnail.attribs?.alt, "Each thumbnail should have meaningful alternative text.");
        assert.ok(photo.attribs?.["aria-label"], `Photo ${index + 1} should have an accessible link name.`);
      }
    }
    for (const name of ["Static gallery default fixture", "Empty photo view static fixture"]) {
      const gallery = galleryByName(name);
      assert.equal(Object.hasOwn(gallery.attribs ?? {}, "data-gallery-lightbox"), false);
      assert.equal(footerElements(gallery, "dialog").length, 0);
      assert.equal(footerElements(gallery, "a").filter((anchor) =>
        Object.hasOwn(anchor.attribs ?? {}, "data-gallery-photo")).length, 0);
    }

    const motionButton = firstTag(html, /<button\b[^>]*data-video-hero-toggle[^>]*>/, "video motion control");
    assert.match(motionButton, attributePattern("aria-label", "Play background video"));
    assert.match(motionButton, attributePattern("aria-pressed", "false"));

    const instagramSection = firstTag(html, /<section\b[^>]*class="instagram-feed"[^>]*>/, "Instagram section");
    assert.match(instagramSection, attributePattern("aria-labelledby", "instagram-fixture-qa-instagram-feed"));
    assert.match(html, /<h2\b[^>]*id="instagram-fixture-qa-instagram-feed"[^>]*>Fieldwork on Instagram<\/h2>/);

    const profileLink = firstTag(
      html,
      /<a\b(?=[^>]*href="https:\/\/www\.instagram\.com\/fieldworkcoffee\/"[^>]*>)[^>]*>Follow on Instagram[\s\S]*?<\/a>/,
      "Instagram profile link",
    );
    assert.match(profileLink, attributePattern("target", "_blank"));
    assert.match(profileLink, attributePattern("rel", "noopener noreferrer"));
    assert.match(profileLink, /class="sr-only"[^>]*> \(opens in a new tab\)<\/span>/);

    const postLinks = [...html.matchAll(/<a\b(?=[^>]*class="instagram-feed__post")[^>]*>[\s\S]*?<\/a>/g)]
      .map(([link]) => link);
    assert.equal(postLinks.length, 2, "the feed should render the requested two posts");
    const firstPostLink = postLinks[0];
    assert.ok(firstPostLink, "the first Instagram post should render");
    assert.match(firstPostLink, attributePattern("href", "https://www.instagram.com/p/fixture-morning-coffee/"));
    assert.match(firstPostLink, attributePattern("aria-label", "A bright start to the day."));
    assert.match(firstPostLink, attributePattern("target", "_blank"));
    assert.match(firstPostLink, attributePattern("rel", "noopener noreferrer"));
    assert.match(firstPostLink, /<img\b[^>]*alt=""/);

    const embeddedMenu = firstTag(html, /<section\b[^>]*class="menu-page menu-page--embedded"[^>]*>/, "embedded menu");
    assert.match(embeddedMenu, attributePattern("aria-label", "All Day"));
    assert.match(html, /<h2\b[^>]*class="menu-page__title"[^>]*>All Day<\/h2>/);
    assert.match(html, /<h3\b[^>]*class="menu-category__title"[^>]*>Coffee<\/h3>/);
    const categoryNav = html.match(/<nav\b(?=[^>]*data-menu-category-nav)(?=[^>]*aria-label="Menu categories")[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(categoryNav, "the embedded menu should render its category navigation");
    assert.deepEqual([...categoryNav.matchAll(/href="#([^"]+)"/g)].map(([, id]) => id), [
      "coffee", "pastries",
    ]);
    assert.match(html, /<section\b[^>]*id="pastries"/);
    assert.match(html, /<h4\b[^>]*>Slow drip coffee<\/h4>/);
    assert.match(html, /Bright, balanced, and brewed fresh throughout the morning\./);
    assert.match(html, /\$3\.50/);
    const categoryPriceItem = html.match(/<article\b(?=[^>]*class="menu-item menu-item--category-pricing")[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(categoryPriceItem, "the category-priced fixture item should render");
    assert.match(categoryPriceItem, /class="menu-item__category-price" role="cell"[^>]*>\$3\.50<\/div>/);
    assert.match(categoryPriceItem, /class="menu-item__category-price" role="cell"[^>]*>\$4\.25<\/div>/);
    assert.match(categoryPriceItem, /<dt[^>]*>Seasonal<\/dt>[\s\S]*?<dd[^>]*>\$5\.00<\/dd>/);
    assert.equal([...categoryPriceItem.matchAll(/\$5\.00/g)].length, 1, "the unmatched price should render once below its item");
    const itemPriceItem = html.match(/<article\b(?=[^>]*class="menu-item")[^>]*>([\s\S]*?<h4[^>]*>Morning bun<\/h4>[\s\S]*?)<\/article>/)?.[1];
    assert.ok(itemPriceItem, "the item without category pricing columns should render");
    assert.match(itemPriceItem, /<dt[^>]*>Morning<\/dt>[\s\S]*?<dd[^>]*>\$4\.50<\/dd>/);
    assert.match(itemPriceItem, /<dt[^>]*>Afternoon<\/dt>[\s\S]*?<dd[^>]*>\$5\.00<\/dd>/);
    const menuDownload = firstTag(html, /<a\b(?=[^>]*class="menu-page__download")[^>]*>Download Menu<\/a>/, "menu PDF link");
    assert.match(menuDownload, attributePattern("href", "https://files.example.test/menus/all-day-coffee.pdf"));
    assert.match(menuDownload, attributePattern("target", "_blank"));
    assert.match(menuDownload, attributePattern("rel", "noopener noreferrer"));
    assert.doesNotMatch(html, /aria-label="Choose a menu"/, "an embedded menu should not show the page-level menu switcher");

    assert.match(html, /<blockquote><p>Gather around the table\.<\/p><\/blockquote>/);
    assert.match(html, /<u>Made with care\.<\/u>/);
    assert.match(html, /<a href="\/contact\/" class="rich-text__button">Book now<\/a>/);
    assert.match(html, /<img class="rich-text__image" src="\/favicon\.svg" alt="Fieldwork Coffee icon" title="Fieldwork Coffee" width="64" height="64" \/>/);
    assert.match(html, /<img class="rich-text__image" src="\/favicon\.svg" alt="" width="16" height="16" \/>/);
    assert.doesNotMatch(html, /inline-block px-4|text-primary-foreground|alignment="center"/);

    const contactHtml = await readFile(path.join(outputDirectory, "contact", "index.html"), "utf8");
    const aboutHtml = await readFile(path.join(outputDirectory, "about", "index.html"), "utf8");
    const menuHtml = await readFile(path.join(outputDirectory, "menu", "index.html"), "utf8");
    const popupDialogs = (page: string) => footerElements(parseDocument(page), "dialog").filter(
      ({ attribs }) => attribs && Object.hasOwn(attribs, "data-site-alert-popup"),
    );
    const [cornerPopup, centeredPopup] = popupDialogs(aboutHtml);
    assert.equal(cornerPopup?.attribs?.["data-site-alert-popup"], "fixture-about-alert");
    assert.equal(cornerPopup.attribs?.["data-site-alert-position"], "bottom-right");
    assert.equal(centeredPopup?.attribs?.["data-site-alert-popup"], "fixture-center-alert");
    assert.equal(centeredPopup.attribs?.["data-site-alert-position"], "center");
    for (const popup of [cornerPopup, centeredPopup]) {
      assert.equal(popup.attribs?.open, undefined, "dismissal must be checked before showing a popup");
      assert.equal(footerElements(popup, "form")[0]?.attribs?.method, "dialog");
    }
    assert.equal(footerElements(centeredPopup, "a")[0]?.attribs?.["data-ga-event"], "seasonal_notice");
    assert.deepEqual(popupDialogs(menuHtml).map(({ attribs }) => attribs?.["data-site-alert-popup"]), ["fixture-about-alert"]);
    assert.equal(popupDialogs(contactHtml).length, 0);
    const contactBody = contactHtml.match(/<div class="contact-form-section__body"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    assert.ok(contactBody, "Contact Form should render its rich-text body wrapper.");
    assert.match(contactBody, /<a href="\/menu\/" class="rich-text__button">View the menu<\/a>/);
    assert.match(contactBody, /<img class="rich-text__image" src="\/favicon\.svg" alt="Fieldwork Coffee icon" width="64" height="64" \/>/);
    assert.doesNotMatch(contactBody, /attacker-class|position: fixed|inline-block px-4/);

    const stylesheetPaths = [...contactHtml.matchAll(/<link\b[^>]*>/gi)]
      .map(([tag]) => tag.match(/\bhref="([^"#]+\.css(?:\?[^"#]*)?)"/)?.[1])
      .filter((href): href is string => Boolean(href));
    const stylesheets = await Promise.all(stylesheetPaths.map((href) =>
      readFile(path.join(outputDirectory, href.replace(/^\/+/, "")), "utf8"),
    ));
    const contactStyles = stylesheets.join("\n");
    assert.match(contactStyles, /(?:^|})\s*\.rich-text__button\s*\{[^}]*background:\s*var\(--theme-color-action\)/s);
    assert.match(contactStyles, /(?:^|})\s*\.rich-text__image\s*\{[^}]*max-width:\s*100%[^}]*height:\s*auto/s);

    const editorialPages = await Promise.all(["events", "events/community-supper", "press", "menu"]
      .map((slug) => readFile(path.join(outputDirectory, slug, "index.html"), "utf8")));
    const editorialDocuments = [html, ...editorialPages].map((page) => parseDocument(page));
    const editorialStylesheets = new Set(editorialDocuments.flatMap((doc) => footerElements(doc, "link")
      .filter(({ attribs }) => attribs?.rel === "stylesheet").map(({ attribs }) => attribs!.href)));
    const editorialStyles = [
      ...editorialDocuments.flatMap((doc) => footerElements(doc, "style").map(DomUtils.textContent)),
      ...await Promise.all([...editorialStylesheets].map((href) => readFile(path.join(outputDirectory, href), "utf8"))),
    ].join("\n");
    // Metadata remains readable even when sites choose a light background for filled actions.
    for (const [selector, role] of [
      ["event-list__date", "foreground"], ["event-detail__date", "foreground"], ["upcoming-events__date", "foreground"],
      ["featured-editorial__meta-line--strong", "foreground"], ["press-item__meta", "muted"],
      ["recent-press__meta", "muted"], ["menu-item__subtitle", "muted"], ["media-text__subheading", "foreground"],
    ]) {
      assert.match(editorialStyles, new RegExp(`\\.${selector}\\b[^{}]*\\{[^}]*\\bcolor:\\s*var\\(--theme-color-${role}\\)`));
    }
    assert.match(editorialStyles, /\.upcoming-events__tickets\b[^{}]*\{[^}]*background:\s*var\(--color-accent-strong\)/);

    const primaryNavigation = firstTag(html, /<nav\b[^>]*aria-label="Primary navigation"[^>]*>[\s\S]*?<\/nav>/, "primary navigation");
    assert.doesNotMatch(primaryNavigation, /__qa\/rendered-blocks/, "the internal QA page must not enter visible navigation");
    assert.match(primaryNavigation, /href="\/menu\/all-day\/">All Day<\/a>/);
    assert.match(primaryNavigation, /href="\/menu\/all-day\/#coffee">Coffee<\/a>/);
    assert.match(primaryNavigation, /class="site-nav-link site-nav-link--outline" href="\/happenings\/">Happenings<\/a>/);
    assert.match(primaryNavigation, /class="site-nav-link site-nav-link--button" href="\/menu\/">Order online<\/a>/);
    assert.match(html, /<a class="site-mobile-action"[^>]+href="\/menu\/"[^>]*>Order online<\/a>/);

    const footerNavigation = firstTag(html, /<nav\b[^>]*aria-label="Footer navigation"[^>]*>[\s\S]*?<\/nav>/, "footer navigation");
    assert.match(footerNavigation, /href="\/happenings\/">Happenings<\/a>/);
    assert.match(footerNavigation, /href="\/events\/community-supper\/">Community Supper<\/a>/);

    assert.match(html, /<div class="site-topbar__inner">\s*<nav class="site-topbar__social"[^>]*>[\s\S]*?<\/nav>\s*<div class="site-topbar__details">/);
    for (const placement of ["topbar", "footer"]) {
      const socialNavigation = firstTag(html, new RegExp(`<nav class="site-${placement}__social" aria-label="Social media">[\\s\\S]*?<\\/nav>`), `${placement} social navigation`);
      const socialLink = firstTag(socialNavigation, /<a\b[^>]*>/, `${placement} Instagram link`);
      assert.match(socialLink, attributePattern("href", "https://social.example.test/instagram"));
      assert.match(socialLink, attributePattern("aria-label", "Instagram (opens in a new tab)"));
      assert.match(socialLink, attributePattern("target", "_blank"));
      assert.match(socialLink, attributePattern("rel", "noopener noreferrer"));
    }
  } finally {
    for (const key of envKeys) restoreEnv(key, previousEnv.get(key));
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test("API builds render nested navigation and publish saved redirects", async () => {
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "starter-astro-sdk-navigation-"));
  const envKeys = [
    "NODE_ENV",
    "BACKSTAGE_SOURCE",
    "BACKSTAGE_PAGE_MODE",
    "BACKSTAGE_FORM_SUBMISSIONS_ENABLED",
    "BACKSTAGE_API_KEY",
    "BACKSTAGE_ACCOUNT_ID",
    "BACKSTAGE_API_URL",
    "SITE_URL",
    "SITE_INDEXABLE",
    "SITE_FOOTER_LOGO_TREATMENT",
    "SITE_MOBILE_ACTION_LAYOUT",
  ] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  const navigationItems = [
    { id: "home", text: "Home", url: "/", parent_id: null },
    { id: "section", text: "Section", url: "/#section", parent_id: "home" },
    { id: "nested", text: "Nested page", url: "/#private-events-form", parent_id: "section" },
    { id: "secondary", text: "Reservations", url: "/#private-events-form", parent_id: null, style: "outline" },
  ].map((item) => ({
    ...item,
    html: "",
    new_window: false,
    type: "link",
    style: item.style ?? "link",
    children: [],
  }));
  const requestedPaths: string[] = [];
  const formManifest = JSON.parse(await readFile(path.join(root, "src/blocks/contact-form/manifest.json"), "utf8"));
  const logo = { url: "https://media.example.test/site-logo.png", width: 180, height: 60 };
  const responses: Record<string, unknown> = {
    "/websites": {
      data: [{ id: "website-1", app_name: "SDK <Cafe>", header_navigation_id: "navigation-1", logo }],
    },
    "/websites/website-1/routes": ["/"],
    "/pages": {
      data: [{
        id: "home-page",
        title: "Home",
        slug: "home",
        pathname: "/",
        is_home: true,
        blocks: [{
          id: "private-events-form",
          type: "contact-form",
          fields: { form_id: "private-events", html_id: "private-events-form" },
        }],
        settings: null,
        layout: null,
      }],
    },
    "/navigations": { data: [{ id: "navigation-1", name: "Main", items: [] }] },
    "/navigations/navigation-1": {
      data: { id: "navigation-1", name: "Main", items: navigationItems },
    },
    "/locations": { data: [] },
    "/alerts": { data: [] },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/blocks": { data: [formManifest] },
    "/forms/private-events": { data: {
      id: "private-events",
      title: "Private Events",
      action: "https://navigation-backstage.test/api/wa/forms/private-events",
      fields: [{ id: "name", name: "name", label: "Name", type: "text", required: true }],
    } },
    "/redirects": { data: [{
      id: "redirect-1",
      account_id: "test-account-id",
      source_url: "/old-home",
      target_url: "/",
      status_code: 301,
    }] },
  };

  process.env.NODE_ENV = "production";
  process.env.BACKSTAGE_SOURCE = "api";
  process.env.BACKSTAGE_PAGE_MODE = "headless";
  process.env.BACKSTAGE_FORM_SUBMISSIONS_ENABLED = "false";
  process.env.BACKSTAGE_API_KEY = "test-api-key";
  process.env.BACKSTAGE_ACCOUNT_ID = "test-account-id";
  // Keep this build's memoized API fixture separate from the other Headless builds.
  process.env.BACKSTAGE_API_URL = "https://navigation-backstage.test/api";
  process.env.SITE_URL = "https://restaurant.example.test";
  process.env.SITE_INDEXABLE = "false";
  delete process.env.SITE_FOOTER_LOGO_TREATMENT;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const key = `${url.pathname.replace(/^\/api/, "")}${url.search}`;
    requestedPaths.push(key);
    assert.ok(Object.hasOwn(responses, key), `Unexpected mock Backstage request: ${key}`);
    return new Response(JSON.stringify(responses[key]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await build({ root, outDir: outputDirectory, logLevel: "silent" });
    const html = await readFile(path.join(outputDirectory, "index.html"), "utf8");

    assert.match(html, /href="\/#section">Section<\/a>/);
    assert.match(html, /class="site-nav-children site-nav-children--nested"/);
    assert.match(html, /href="\/#private-events-form">Nested page<\/a>/);
    assert.match(html, /class="site-nav-link site-nav-link--outline" href="\/#private-events-form">Reservations<\/a>/);
    assert.doesNotMatch(html, /<a class="site-mobile-action"/);
    assert.match(html, /<section id="private-events-form" class="contact-form-section"/);
    const form = footerElements(parseDocument(html), "form")[0];
    assert.ok(form);
    assert.equal(form.attribs?.action, undefined);
    assert.equal(form.attribs?.method, undefined);
    assert.equal(footerElements(form, "fieldset")[0]?.attribs?.disabled, "");
    assert.equal(await readFile(path.join(outputDirectory, "_redirects"), "utf8"), "/old-home / 301\n");
    assert.equal(requestedPaths.includes("/structured-data"), false, "The API build must not request the removed structured-data endpoint.");
    const jsonLdBody = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(jsonLdBody, "the page should publish the Organization JSON-LD document");
    assert.equal(jsonLdBody.includes("<"), false, "JSON-LD must escape markup-significant site names in the script body.");
    const jsonLd = jsonLdDocuments(html);
    assert.deepEqual(jsonLd.map((document) => document["@type"]), ["Organization"]);
    const organization = oneSchemaOfType(jsonLd, "Organization");
    assert.equal(organization.name, "SDK <Cafe>");

    const assertPrimaryLogos = (markup: string, footerTreatment?: string) => {
      const links = footerElements(parseDocument(markup), "a");
      for (const [className, treatment] of [["site-brand", undefined], ["site-footer__brand", footerTreatment]] as const) {
        const [link] = footerWithClass(links, className);
        assert.equal(link?.attribs?.href, "/");
        assert.equal(link?.attribs?.["aria-label"], "SDK <Cafe> home");
        const [image] = footerElements(link, "img");
        assert.equal(image?.attribs?.src, logo.url);
        assert.equal(image?.attribs?.alt, "");
        assert.equal(image?.attribs?.width, String(logo.width));
        assert.equal(image?.attribs?.height, String(logo.height));
        assert.equal(image?.attribs?.["data-logo-treatment"], treatment);
      }
    };
    assertPrimaryLogos(html);
    process.env.SITE_FOOTER_LOGO_TREATMENT = "invert";
    process.env.SITE_MOBILE_ACTION_LAYOUT = "paired";
    await build({ root, outDir: outputDirectory, logLevel: "silent" });
    const optedIn = await readFile(path.join(outputDirectory, "index.html"), "utf8");
    assertPrimaryLogos(optedIn, "invert");
    assert.doesNotMatch(optedIn, /<nav class="site-mobile-actions"/, "one outlined link is not enough to replace the default");
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of envKeys) restoreEnv(key, previousEnv.get(key));
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test("a Headless restaurant can keep the single menu landing without publishing its duplicate detail", async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-single-menu-"));
  const env = {
    NODE_ENV: "production", ASTRO_TELEMETRY_DISABLED: "1", BACKSTAGE_SOURCE: "api", BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_SITE_PROFILE: "restaurant", BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false",
    BACKSTAGE_API_KEY: "rehearsal-key", BACKSTAGE_ACCOUNT_ID: "rehearsal-account",
    BACKSTAGE_API_URL: "https://single-menu-backstage.test/api", SITE_URL: "https://single-menu.example.test",
    SITE_INDEXABLE: "true", SITE_SINGLE_MENU_ROUTE: "",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, env);
  const home = { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] };
  const menu = {
    id: "dinner", title: "Dinner", slug: "dinner", published_at: "2025-01-01",
    categories: [{ title: "Entrees", items: [{ title: "House pasta", price: "22" }] }],
  };
  const location = { id: "location", slug: "tavern", name: "Tavern", status: "open", menus: [menu] };
  const data = {
    "/": { type: "page", data: home, id: home.id },
    "/menu": { type: "menu", data: menu, id: menu.id, location },
    "/menu/dinner": { type: "menu", data: menu, id: menu.id, location },
    "/location": { type: "location", data: location, id: location.id },
  };
  const responses: Record<string, unknown> = {
    "/websites": { data: [{ id: "website", app_name: "Tavern" }] },
    "/websites/website/routes": Object.keys(data),
    "/pages": { data: [home] }, "/locations": { data: [location] }, "/menus": { data: [menu] },
    "/navigations": { data: [] }, "/redirects": { data: [] }, "/alerts": { data: [] },
  };
  globalThis.fetch = async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "single-menu-backstage.test");
    const endpoint = url.pathname.replace(/^\/api/, "");
    if (endpoint === "/routes/resolve") {
      const pathname = (url.searchParams.get("path") ?? "").replace(/\/$/, "") || "/";
      const route = data[pathname as keyof typeof data];
      assert.ok(route, pathname);
      return Response.json({ ...route, meta: { id: route.id, type: route.type, path: pathname, ...("location" in route && { location }) } });
    }
    assert.ok(Object.hasOwn(responses, endpoint), endpoint);
    return Response.json(responses[endpoint]);
  };

  try {
    for (const mode of ["default", "landing-only", "preview"] as const) {
      process.env.SITE_SINGLE_MENU_ROUTE = mode === "default" ? "" : "landing-only";
      process.env.SITE_INDEXABLE = mode === "preview" ? "false" : "true";
      const output = path.join(outDir, mode);
      await build({ root, outDir: output, logLevel: "silent" });
      const read = (filename: string) => readFile(path.join(output, filename), "utf8");
      const landing = await read("menu/index.html");
      assert.match(landing, /House pasta/);
      const menuDetail = "menu/dinner/index.html";
      if (mode === "default") {
        assert.match(await read(menuDetail), /House pasta/);
        assert.match(await read("sitemap-0.xml"), /\/menu\/dinner\//);
        continue;
      }
      await assert.rejects(read(menuDetail), { code: "ENOENT" });
      const locationPage = await read("location/index.html");
      assert.match(locationPage, /href="\/menu\/"/);
      assert.doesNotMatch(locationPage + landing + await read("llms.txt"), /\/menu\/dinner\//);
      if (mode === "preview") {
        assert.match(landing, /noindex,nofollow/);
        const server = await preview({ root, outDir: output, logLevel: "silent", server: { host: "127.0.0.1", port: 0 } });
        try {
          const origin = `http://127.0.0.1:${server.port}`;
          assert.equal((await previousFetch(origin + "/menu/")).status, 200);
          for (const detail of ["/menu/dinner", "/menu/dinner/"]) {
            assert.equal((await previousFetch(origin + detail, { redirect: "manual" })).status, 404);
          }
        } finally {
          await server.stop();
        }
      } else {
        const sitemap = await read("sitemap-0.xml");
        assert.match(sitemap, /<loc>https:\/\/single-menu\.example\.test\/menu\/<\/loc>/);
        assert.doesNotMatch(sitemap, /\/menu\/dinner\//);
      }
    }
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previousEnv) restoreEnv(key, value);
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Headless API builds preserve a legacy restaurant's menu, visit, and footer links", async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-plural-menus-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://plural-menus-backstage.test/api",
    SITE_URL: "https://restaurant.example.test",
    SITE_INDEXABLE: "false",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const dinnerPdf = "https://cdn.bckstg.app/media/1/dinner.pdf";
  const dinnerSummary = { id: "dinner-id", slug: "dinner", title: "Dinner", published_at: "2026-01-01", pdf_url: dinnerPdf };
  const brunchSummary = { id: "brunch-id", slug: "brunch", title: "Brunch", published_at: "2026-01-01" };
  const drinksSummary = { id: "drinks-id", slug: "drinks", title: "Drinks", published_at: "2026-01-01" };
  const draftSummary = { id: "draft-id", slug: "draft", title: "Unpublished menu", published_at: null };
  const dinner = { ...dinnerSummary, categories: [{ title: "Tavern pies", items: [{ title: "House tavern pie" }] }] };
  const brunch = { ...brunchSummary, categories: [{ title: "Weekend brunch", items: [{ title: "French toast" }] }] };
  const drinks = { ...drinksSummary, categories: [{ title: "Bar", items: [{ title: "Ginger fizz" }] }] };
  const cateringPdf = "https://cdn.bckstg.app/media/2/catering.pdf";
  const catering = { id: "catering-id", slug: "catering", title: "Catering", published_at: "2026-01-01", pdf_url: cateringPdf, categories: [] };
  const home = { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] };
  const waitlist = {
    id: "waitlist", title: "Waitlist", slug: "waitlist", pathname: "/waitlist", is_home: false,
    blocks: [{ id: "message", type: "rich-text", fields: {
      heading: "Get In Line", body: "<p>No locations are currently available to join the waitlist.</p>",
    } }],
  };
  const statement = {
    id: "statement", title: "Accessibility Statement", slug: "accessibility", pathname: "/accessibility", is_home: false,
    blocks: [{ id: "policy", type: "rich-text", fields: {
      heading: "Accessibility Statement",
      body: '<h2>Feedback</h2><p>For assistance, see <a href="/location/">our location and contact information</a>.</p>',
    } }],
  };
  const richTextManifest = JSON.parse(await readFile(path.join(root, "src/blocks/rich-text/manifest.json"), "utf8"));
  const orderUrl = "https://ordering.example.test/tavern";
  const reservationUrl = "https://reservations.example.test/tavern";
  const signupUrl = "https://newsletter.example.test/tavern";
  const branchSignupUrl = "https://newsletter.example.test/branch?store=tavern&source=website";
  const loyaltyUrl = "https://rewards.example.test/tavern";
  const directionsUrl = "https://maps.example.test/tavern";
  const location = {
    id: "location-id", name: "Tavern", slug: "tavern", status: "open", menus: [dinnerSummary, brunchSummary, drinksSummary],
    address: "5 Main Street", city: "Example City", state: "IL", zip: "60173", phone: "847-555-0100",
    map_link: directionsUrl, loyalty_url: loyaltyUrl, email_signup_url: branchSignupUrl, ordering_links: [], waitlist_links: [],
    hours: [{ label: "Regular Hours", notes: " Ask inside for parking <validation>. ", days: [
      { day: "Monday", openTime: "11:00", closeTime: "00:00" },
      { day: "Friday", openTime: "11:00", closeTime: "01:00" },
    ] }, { label: "Patio", notes: "Reopens in spring.", days: [] }],
  };
  const resolutions = new Map<string, unknown>([
    ["/", { type: "page", data: home, meta: { id: "home", type: "page", path: "/" } }],
    ["/waitlist", { type: "page", data: waitlist, meta: { id: waitlist.id, type: "page", path: "/waitlist" } }],
    ["/accessibility", { type: "page", data: statement, meta: { id: statement.id, type: "page", path: "/accessibility" } }],
    ["/location", { type: "location", data: location, meta: { id: location.id, type: "location", path: "/location" } }],
    ["/menus", {
      type: "menu", data: [brunchSummary, draftSummary, dinnerSummary, drinksSummary],
      meta: { id: dinner.id, type: "menu", path: "/menus" },
    }],
    ["/menus/dinner", { type: "menu", data: dinner, meta: { id: dinner.id, type: "menu", path: "/menus/dinner" } }],
    ["/menus/brunch", { type: "menu", data: brunch, meta: { id: brunch.id, type: "menu", path: "/menus/brunch" } }],
    ["/menus/drinks", { type: "menu", data: drinks, meta: { id: drinks.id, type: "menu", path: "/menus/drinks" } }],
    ["/menus/catering", { type: "menu", data: catering, meta: { id: catering.id, type: "menu", path: "/menus/catering" } }],
  ]);
  const navigation = {
    id: "navigation-1", name: "Main",
    items: [
      { id: "menus", parent_id: null, text: "Menus", url: "/menus", type: "link", style: "link", children: [] },
      { id: "reservations", parent_id: null, text: "Reservations", url: reservationUrl, type: "link", style: "link", children: [] },
      { id: "order", parent_id: null, text: "Order Online", url: orderUrl, type: "link", style: "button", children: [] },
    ],
  };
  const footerNavigation = {
    id: "footer-1", name: "Footer",
    items: [
      { id: "statement", parent_id: null, text: statement.title, url: statement.pathname, type: "link", style: "link", children: [] },
      { id: "signup", parent_id: null, text: "Join the newsletter", url: signupUrl, type: "link", style: "button", new_window: true, children: [] },
    ],
  };
  const redirects = [
    ["/menu", "/menus/", 301],
    ["/locations", "/location/", 302],
    ["/locations/tavern", "/location/", 301],
  ] as const;
  const responses: Record<string, unknown> = {
    "/websites": { data: [{
      id: "website-1", app_name: "Tavern Fixture", header_navigation_id: navigation.id, footer_navigation_id: footerNavigation.id,
    }] },
    "/websites/website-1/routes": [...resolutions.keys(), "/menus/dinner", "/menus/brunch", "/menus/drinks"],
    "/pages": { data: [home, waitlist, statement] },
    "/navigations": { data: [navigation, footerNavigation] },
    "/navigations/navigation-1": { data: navigation },
    "/navigations/footer-1": { data: footerNavigation },
    "/locations": { data: [location] },
    "/alerts": { data: [] },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/blocks": { data: [richTextManifest] },
    "/redirects": { data: redirects.map(([source_url, target_url, status_code]) => ({
      account_id: env.BACKSTAGE_ACCOUNT_ID, source_url, target_url, status_code,
    })) },
  };
  const menuReads: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "plural-menus-backstage.test");
    const key = url.pathname.replace(/^\/api/, "");
    if (key === "/routes/resolve") {
      const resolvedPath = (url.searchParams.get("path") ?? "").replace(/\/$/, "") || "/";
      assert.ok(resolutions.has(resolvedPath), `Unexpected resolved path: ${resolvedPath}`);
      return Response.json(resolutions.get(resolvedPath));
    }
    if (key === "/menus") {
      const id = url.searchParams.get("filter[id]");
      if (!id) return Response.json({ data: [brunchSummary, draftSummary, dinnerSummary, drinksSummary] });
      assert.equal(id, dinner.id);
      assert.equal(url.searchParams.get("include"), "categories.items");
      menuReads.push(id);
      return Response.json({ data: [dinner] });
    }
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir, logLevel: "silent" });
    const htmlAt = (pathname: string) => readFile(path.join(outDir, pathname, "index.html"), "utf8");
    const linksIn = (html: string) => footerElements(parseDocument(html), "a").map((link) => link.attribs?.href);
    const landing = await htmlAt("menus");
    assert.match(landing, /<h1\b[^>]*>Dinner<\/h1>/);
    assert.match(landing, /<meta name="robots" content="noindex,nofollow"/);
    assert.match(landing, /House tavern pie/);
    const landingLinks = linksIn(landing);
    assert.ok(landingLinks.includes(dinnerPdf));
    assert.doesNotMatch(landing, /menu-page__pdf/);
    assert.ok(landingLinks.includes("/menus/brunch/"), `Expected a Brunch menu link in: ${landingLinks.join(", ")}`);
    assert.doesNotMatch(landing, /Unpublished menu/);
    assert.match(await htmlAt("menus/dinner"), /House tavern pie/);
    assert.match(await htmlAt("menus/brunch"), /French toast/);
    assert.match(await htmlAt("menus/drinks"), /Ginger fizz/);
    const menuSelectorLinks = (html: string) => {
      const nav = footerElements(parseDocument(html), "nav").find((element) => element.attribs?.["aria-label"] === "Choose a menu");
      assert.ok(nav);
      return footerElements(nav, "a");
    };
    const [activeMenu] = menuSelectorLinks(landing).filter((link) => link.attribs?.["aria-current"] === "page");
    assert.equal(activeMenu?.attribs?.href, "/menus/");
    for (const detail of ["brunch", "drinks"]) {
      const selector = menuSelectorLinks(await htmlAt("menus/" + detail));
      assert.deepEqual(selector.map((link) => link.attribs?.href).sort(), [
        "/menus/brunch/", "/menus/dinner/", "/menus/drinks/",
      ]);
    }
    const cateringHtml = await htmlAt("menus/catering");
    assert.match(cateringHtml, /<h1\b[^>]*>Catering<\/h1>/);
    assert.match(cateringHtml, /<meta name="robots" content="noindex,nofollow"/);
    assert.ok(linksIn(cateringHtml).includes(cateringPdf));
    const viewers = footerWithClass(footerElements(parseDocument(cateringHtml), "div"), "menu-page__pdf");
    assert.equal(viewers.length, 1);
    assert.equal(viewers[0].attribs?.["data-menu-pdf"], cateringPdf);
    const [nativeFrame] = footerElements(viewers[0], "iframe");
    const frame = nativeFrame.attribs!;
    assert.equal(frame.src, undefined);
    assert.equal(frame.hidden, "");
    assert.equal(frame.title, "Catering (PDF viewer)");
    assert.equal(frame.referrerpolicy, "no-referrer");
    const [canvas] = footerElements(viewers[0], "canvas");
    assert.equal(canvas.attribs?.["aria-hidden"], "true");
    assert.equal(canvas.attribs?.hidden, "");
    assert.deepEqual(footerElements(viewers[0], "button").map(footerText), ["Previous", "Next"]);
    const homeLinks = linksIn(await htmlAt(""));
    assert.ok(homeLinks.some((href) => href === "/menus/" || href === "/menus"), `Expected the Menus navigation link in: ${homeLinks.join(", ")}`);
    assert.ok(homeLinks.includes(orderUrl));
    assert.ok(homeLinks.includes(reservationUrl));
    assert.equal(homeLinks.includes(branchSignupUrl), false);
    const visit = await htmlAt("location");
    assert.match(visit, /5 Main Street/);
    assert.match(visit, /11 AM - 12 AM/);
    assert.match(visit, /11 AM - 1 AM/);
    assert.match(visit, /Ask inside for parking &lt;validation&gt;\./);
    const visitNoteGroups = footerWithClass(footerElements(parseDocument(visit), "div"), "schedule-group");
    assert.deepEqual(visitNoteGroups.map((group) => footerElements(group, "p").map(footerText)), [
      ["Ask inside for parking <validation>."], ["Reopens in spring."],
    ]);
    assert.equal(footerElements(visitNoteGroups[1], "dl").length, 0);
    assert.ok(jsonLdDocuments(visit).every((schema) => !JSON.stringify(schema).includes("parking")));
    assert.ok(linksIn(visit).includes(loyaltyUrl));
    const [visitMain] = footerElements(parseDocument(visit), "main");
    const [branchSignup] = footerElements(visitMain, "a").filter(({ attribs }) => attribs?.href === branchSignupUrl);
    assert.ok(branchSignup);
    assert.equal(footerText(branchSignup), "Join the email list (opens in a new tab)");
    assert.equal(branchSignup.attribs?.target, "_blank");
    assert.equal(branchSignup.attribs?.rel, "noopener noreferrer");
    assert.deepEqual(footerElements(visitMain, "form"), []);
    assert.ok(linksIn(visit).includes(directionsUrl));
    assert.ok(linksIn(visit).includes("tel:8475550100"));
    const waitlistPage = await htmlAt("waitlist");
    assert.match(waitlistPage, /<h1\b[^>]*>Get In Line<\/h1>/);
    assert.match(waitlistPage, /No locations are currently available to join the waitlist/);
    const waitlistMain = footerElements(parseDocument(waitlistPage), "main")[0];
    assert.ok(waitlistMain);
    assert.deepEqual(footerElements(waitlistMain, "form"), []);
    assert.deepEqual(footerElements(waitlistMain, "a"), []);
    const statementDoc = parseDocument(await htmlAt("accessibility"));
    const statementMain = footerElements(statementDoc, "main")[0];
    assert.deepEqual(footerElements(statementMain, "h1").map(DomUtils.textContent), [statement.title]);
    assert.deepEqual(footerElements(statementMain, "h2").map(DomUtils.textContent), ["Feedback"]);
    assert.ok(footerElements(statementMain, "a").some((link) => link.attribs?.href === "/location/"));
    for (const page of [parseDocument(await htmlAt("")), statementDoc]) {
      const footer = footerElements(page, "footer")[0];
      const links = footerElements(footer, "a");
      const policyLink = links.find((link) => link.attribs?.href === "/accessibility/");
      assert.ok(policyLink);
      assert.equal(DomUtils.textContent(policyLink), statement.title);
      assert.equal(policyLink.attribs?.class?.includes("site-footer-nav-link--button") ?? false, false);
      const signupLinks = links.filter((link) => link.attribs?.href === signupUrl);
      assert.equal(signupLinks.length, 1);
      const signup = signupLinks[0];
      assert.equal(signup.attribs?.class, "site-footer-nav-link--button");
      assert.equal(signup.attribs?.target, "_blank");
      assert.equal(signup.attribs?.rel, "noopener noreferrer");
      assert.deepEqual(footerElements(footer, "form"), []);
    }
    assert.deepEqual((await readdir(path.join(outDir, "menus"))).sort(), ["brunch", "catering", "dinner", "drinks", "index.html"]);
    for (const path of ["menu", "locations", "locations/tavern", "order-online", "reservations"]) {
      await assert.rejects(htmlAt(path), { code: "ENOENT" });
    }
    assert.equal(await readFile(path.join(outDir, "_redirects"), "utf8"),
      "/menu /menus/ 301\n/locations /location/ 302\n/locations/tavern /location/ 301\n");
    assert.deepEqual(menuReads, [dinner.id]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of previousEnv) restoreEnv(key, value);
    await rm(outDir, { recursive: true, force: true });
  }
});

test("authored service paths show only eligible public branches, with their links and analytics intact", async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-service-choices-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production", BACKSTAGE_SOURCE: "api", BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false", BACKSTAGE_API_KEY: "test-key", BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://service-options-backstage.test/api", SITE_INDEXABLE: "false", SITE_URL: "https://service.example.test",
    SITE_LOCATION_ORDER: "unknown, west, west, hidden, unrouted",
    SITE_LOCATION_CARD_SERVICES: "unknown, waitlist, waitlist",
    SITE_LOCATION_FOOTER_LAYOUT: "photo-grid",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const order = "https://provider.example.test/pickup?store=west&campaign=legacy";
  const delivery = "https://provider.example.test/delivery";
  const reservation = "https://provider.example.test/reservation";
  const waitlist = "https://provider.example.test/waitlist";
  const unavailable = "https://provider.example.test/unlisted";
  const branchStatus = "Now Open <today>";
  const link = (url: string) => [{ url, service: "Provider" }];
  const featuredMedia = { url: "/favicon.svg", alt: "Branch exterior", width: 1200, height: 800 };
  const branch = (id: string, fields: Record<string, unknown>) => ({
    id, name: id, slug: id.toLowerCase(), status: "open", address: "5 Main Street",
    city: "Example City", state: "IL", zip: "60173", phone: "847-555-0100", map_link: "https://maps.example.test/location",
    featured_media: featuredMedia,
    ...fields,
  });
  const locations = [
    branch("West", { status_text: branchStatus, ordering_links: link(order), reservation_links: link(reservation), waitlist_links: link(waitlist) }),
    branch("East", { status_text: "   ", delivery_links: link(delivery), reservation_links: link("javascript:void(0)"), waitlist_links: link("javascript:void(0)") }),
    branch("Hidden", { status_text: "Private status", is_public: false, ordering_links: link(unavailable) }),
    branch("Unrouted", { status_text: "Unrouted status", ordering_links: link(unavailable) }),
  ];
  const options = [
    { id: "order-online", service: "ordering", heading: "Order lunch", expected: [
      [order, "click_to_order", "west", "pickup"], [delivery, "click_to_order", "east", "delivery"],
    ] },
    { id: "reservations", service: "reservation", heading: "Book a table", expected: [
      [reservation, "click_to_reserve", "west", undefined],
    ] },
    { id: "waitlist", service: "waitlist", heading: "Get in line", expected: [
      [waitlist, "click_to_waitlist", "west", undefined],
    ] },
  ];
  const pages = [
    { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] },
    ...options.map(({ id, service, heading }) => ({
      id, title: heading, slug: id, pathname: `/${id}`, is_home: false,
      blocks: [{ id: "list", type: "locations", fields: {
        service, heading, layout: "photo-grid", intro: "<p>Choose your branch.</p>" + (service === "reservation" ? "<p>Monday-Friday up to 6 guests</p>" : ""),
      } }],
    })),
  ];
  const routes = [...pages.map((page) => page.pathname), "/locations", "/locations/west", "/locations/east", "/locations/hidden"];
  const responses: Record<string, unknown> = {
    "/websites": { data: [{ id: "site", app_name: "Service Fixture", location_hours_footer: "show" }] },
    "/websites/site/routes": routes,
    "/pages": { data: pages },
    "/blocks": { data: [locationsManifest] },
    "/locations": { data: locations },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/alerts": { data: [] },
    "/navigations": { data: [] },
    "/redirects": { data: [] },
  };
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "service-options-backstage.test", "no provider or other external requests");
    const key = url.pathname.replace(/^\/api/, "");
    if (key === "/routes/resolve") {
      const route = url.searchParams.get("path")?.replace(/\/$/, "") || "/";
      const page = pages.find(({ pathname }) => pathname === route);
      if (page) return Response.json({ type: "page", data: { id: page.id }, meta: { id: page.id, type: "page", path: route } });
      if (route === "/locations") return Response.json({ type: "locations", data: locations, meta: { id: null, type: "locations", path: route } });
      const location = locations.find(({ slug }) => route === `/locations/${slug}`);
      assert.ok(location && routes.includes(route));
      return Response.json({ type: "location", data: location, meta: { id: location.id, type: "location", path: route } });
    }
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir, logLevel: "silent" });
    const branchHeadings = (doc: Parameters<typeof footerElements>[0]) =>
      footerWithClass([...footerElements(doc, "h2"), ...footerElements(doc, "h3")], "location-card__heading").map(footerText);
    const assertBranchStatus = (container: HtmlNode) => {
      const cards = footerWithClass(footerElements(container, "article"), "location-card");
      for (const card of cards) {
        const notices = footerWithClass(footerElements(card, "p"), "location-card__status");
        assert.deepEqual(notices.map(footerText), branchHeadings(card)[0] === "West" ? [branchStatus] : []);
        assert.equal(footerElements(card, "today").length, 0, "status text must not be interpreted as HTML");
      }
    };
    const assertPhotos = (container: HtmlNode, destinations: string[]) => {
      const photos = footerWithClass(footerElements(container, "a"), "location-card__image");
      assert.deepEqual(photos.map((photo) => photo.attribs?.href), destinations);
      for (const photo of photos) {
        assert.equal(photo.attribs?.target, undefined);
        assert.match(photo.attribs?.["aria-label"] ?? "", /West|East/);
        const [image] = footerElements(photo, "img");
        assert.equal(image?.attribs?.src, featuredMedia.url);
        assert.equal(image?.attribs?.alt, featuredMedia.alt);
        assert.equal(image?.attribs?.width, String(featuredMedia.width));
        assert.equal(image?.attribs?.height, String(featuredMedia.height));
      }
      return photos;
    };
    const assertWaitlistCards = (container: Parameters<typeof footerElements>[0]) => {
      const cards = footerWithClass(footerElements(container, "article"), "location-card");
      assert.deepEqual(branchHeadings(container), ["West", "East"]);
      assertBranchStatus(container);
      assertPhotos(container, ["/locations/west/", "/locations/east/"]);
      const linksByCard = cards.map((card) => footerElements(card, "a"));
      const providerLinks = linksByCard.map((links) =>
        links.filter(({ attribs }) => attribs?.href?.startsWith("https://provider.example.test/")),
      );
      assert.deepEqual(providerLinks.map((links) => links.map(({ attribs }) => attribs?.href)), [[waitlist], []]);
      const [[button]] = providerLinks;
      assert.equal(button.attribs?.target, "_blank");
      assert.equal(button.attribs?.rel, "noopener noreferrer");
      assert.equal(button.attribs?.["data-ga-event"], "click_to_waitlist");
      assert.deepEqual(JSON.parse(button.attribs!["data-ga-params"]), { location: "location_card", store: "west" });
      assert.match(footerText(button), /Join the waitlist.*West.*opens in a new tab/);
      assert.ok(linksByCard.flat().every(({ attribs }) => !attribs?.href?.startsWith("javascript:")));
    };
    const locationsPage = parseDocument(await readFile(path.join(outDir, "locations", "index.html"), "utf8"));
    assertWaitlistCards(footerElements(locationsPage, "main")[0]);
    assertWaitlistCards(footerElements(parseDocument(await readFile(path.join(outDir, "index.html"), "utf8")), "footer")[0]);
    for (const { id, heading, expected } of options) {
      const html = await readFile(path.join(outDir, id, "index.html"), "utf8");
      assert.match(html, /<meta name="robots" content="noindex,nofollow"/);
      const doc = parseDocument(html);
      const main = footerElements(doc, "main")[0];
      assert.deepEqual(footerElements(main, "h1").map(DomUtils.textContent), [heading]);
      assert.deepEqual(branchHeadings(main), id === "order-online" ? ["West", "East"] : ["West"]);
      assertBranchStatus(main);
      assert.match(DomUtils.textContent(main), /Choose your branch/);
      assert.doesNotMatch(DomUtils.textContent(main), /Hidden|Unrouted/);
      if (id === "reservations") assert.match(DomUtils.textContent(main), /Monday-Friday up to 6 guests/);
      assert.deepEqual(footerElements(main, "form"), []);
      const photos = assertPhotos(main, expected.map(([url]) => url!));
      assert.deepEqual(photos.map(({ attribs }) => {
        const params = JSON.parse(attribs!["data-ga-params"]);
        assert.equal(params.location, "location_card");
        return [attribs!.href, attribs!["data-ga-event"], params.store, params.order_type];
      }), expected);
      const anchors = footerElements(main, "a").filter((link) => !photos.includes(link)).map(({ attribs }) => attribs!);
      const providers = anchors.filter(({ href }) => href.startsWith("https://provider.example.test/"));
      assert.deepEqual(providers.map((attributes) => {
        assert.equal(attributes.target, "_blank");
        assert.equal(attributes.rel, "noopener noreferrer");
        const params = JSON.parse(attributes["data-ga-params"]);
        assert.equal(params.location, "location_card");
        return [attributes.href, attributes["data-ga-event"], params.store, params.order_type];
      }), expected);
      assert.ok(anchors.some(({ href }) => href === "https://maps.example.test/location"));
      assert.ok(anchors.some(({ href }) => href === "tel:8475550100"));
      const footer = footerElements(doc, "footer")[0];
      assert.ok(footerWithClass(footerElements(footer, "section"), "location-directory--photo-grid")
        .some(({ attribs }) => attribs?.id === "location"));
      assertWaitlistCards(footer);
    }
    const deliveryPage = parseDocument(await readFile(path.join(outDir, "delivery", "index.html"), "utf8"));
    const deliveryMain = footerElements(deliveryPage, "main")[0];
    assert.ok(footerElements(deliveryMain, "a").some((link) => link.attribs?.href === delivery));
    assertPhotos(deliveryMain, []);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of previousEnv) restoreEnv(name, value);
    await rm(outDir, { recursive: true, force: true });
  }
});

test("authored waitlist page renders its empty state without public location routes", async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-service-empty-state-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production", BACKSTAGE_SOURCE: "api", BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false", BACKSTAGE_API_KEY: "test-key", BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://empty-waitlist-backstage.test/api", SITE_INDEXABLE: "false", SITE_URL: "https://empty-waitlist.example.test",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const heading = "Join the waitlist";
  const intro = "<p>We are preparing the next waitlist location.</p>";
  const emptyMessage = "No locations are currently available to join the waitlist.";
  const home = { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] };
  const waitlistPage = {
    id: "waitlist", title: "Waitlist", slug: "waitlist", pathname: "/waitlist", is_home: false,
    blocks: [{ id: "waitlist-locations", type: "locations", fields: {
      service: "waitlist", heading, intro, layout: "photo-grid",
    } }],
  };
  const hiddenLocation = {
    id: "hidden", name: "Hidden", slug: "hidden", status: "open", is_public: false,
    address: "5 Main Street", city: "Example City", state: "IL", zip: "60173", phone: "847-555-0100",
    map_link: "https://maps.example.test/hidden", waitlist_links: [],
  };
  const pages = [home, waitlistPage];
  const routes = ["/", "/waitlist", "/locations", "/locations/hidden"];
  const responses: Record<string, unknown> = {
    "/websites": { data: [{ id: "site", app_name: "Empty Waitlist Fixture", location_hours_footer: "show" }] },
    "/websites/site/routes": routes,
    "/pages": { data: pages },
    "/blocks": { data: [locationsManifest] },
    "/locations": { data: [hiddenLocation] },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/alerts": { data: [] },
    "/navigations": { data: [] },
    "/redirects": { data: [] },
  };
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "empty-waitlist-backstage.test", "no provider or other external requests");
    const key = url.pathname.replace(/^\/api/, "");
    if (key === "/routes/resolve") {
      const route = url.searchParams.get("path")?.replace(/\/$/, "") || "/";
      const page = pages.find(({ pathname }) => pathname === route);
      if (page) return Response.json({ type: "page", data: { id: page.id }, meta: { id: page.id, type: "page", path: route } });
      if (route === "/locations") return Response.json({ type: "locations", data: [hiddenLocation], meta: { id: null, type: "locations", path: route } });
      assert.equal(route, "/locations/hidden");
      return Response.json({ type: "location", data: hiddenLocation, meta: { id: hiddenLocation.id, type: "location", path: route } });
    }
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir, logLevel: "silent" });
    const html = await readFile(path.join(outDir, "waitlist", "index.html"), "utf8");
    assert.match(html, /<meta name="robots" content="noindex,nofollow"/);
    const doc = parseDocument(html);
    const main = footerElements(doc, "main")[0];
    assert.ok(main);
    assert.deepEqual(footerElements(main, "h1").map(footerText), [heading], "the authored block heading should be the single page heading");
    const directory = footerWithClass(footerElements(main, "section"), "location-directory--photo-grid")[0];
    assert.ok(directory, "the authored Locations block should render without a public location route");
    assert.deepEqual(footerElements(directory, "h1").map(footerText), [heading]);
    assert.deepEqual(footerWithClass(footerElements(directory, "div"), "location-directory__description").map(footerText), [
      "We are preparing the next waitlist location.",
    ]);
    assert.deepEqual(footerWithClass(footerElements(directory, "p"), "location-directory__empty").map(footerText), [emptyMessage]);
    assert.equal(footerWithClass(footerElements(directory, "article"), "location-card").length, 0);
    assert.deepEqual(footerElements(directory, "a"), []);
    assert.deepEqual(footerElements(directory, "form"), []);
    assert.doesNotMatch(footerText(directory), /Hidden/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of previousEnv) restoreEnv(name, value);
    await rm(outDir, { recursive: true, force: true });
  }
});

test("noindex Headless API build renders Garden-shaped converted pages with the selected menu", async () => {
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_SITE_PROFILE: "restaurant",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://garden-conversion-backstage.test/api",
    SITE_URL: "https://garden.example.test",
    SITE_INDEXABLE: "false",
  };
  const selectedMenuId = "garden-selected-menu";
  const galleryImageUrl = "https://media.example.test/gallery.jpg";
  const photo = { url: "/favicon.svg", width: 1200, height: 800 };
  const logo = { url: "/favicon.svg", alt: "Garden Cafe mark", width: 320, height: 180 };
  const pageMetadata = [
    { id: "garden-home", title: "Garden Home", slug: "home", pathname: "/", is_home: true },
    { id: "garden-menu-page", title: "Garden Menu Page", slug: "menu", pathname: "/menu", is_home: false },
    { id: "garden-gallery", title: "Garden Gallery Page", slug: "gallery", pathname: "/gallery", is_home: false },
    { id: "garden-contact", title: "Garden Contact Page", slug: "contact", pathname: "/contact", is_home: false },
  ] as const;
  const editablePages = [
    {
      id: "garden-home", website_id: "garden-site", pathname: "/", layout_id: null,
      blocks: { blocks: [
        { id: "garden-home-hero", type: "hero", data: { content: "Welcome to Garden Cafe", bg_media_id: null, logo_media_id: null } },
        { id: "garden-home-menu", type: "menu", data: { menu_id: selectedMenuId } },
      ] },
    },
    {
      id: "garden-menu-page", website_id: "garden-site", pathname: "/menu", layout_id: null,
      blocks: { blocks: [{ id: "garden-menu-block", type: "menu", data: { menu_id: selectedMenuId } }] },
    },
    {
      id: "garden-gallery", website_id: "garden-site", pathname: "/gallery", layout_id: null,
      blocks: { blocks: [
        { id: "garden-gallery-hero", type: "hero", data: { full_width: true, bg_media_id: [102], logo_media_id: [103] } },
        { id: "garden-gallery-block", type: "gallery", data: { title: "Garden Gallery", max_columns: 3, media_ids: [101] } },
      ] },
    },
    {
      id: "garden-contact", website_id: "garden-site", pathname: "/contact", layout_id: null,
      blocks: { blocks: [
        { id: "garden-contact-hero", type: "hero", data: { content: "Get in touch with Garden Cafe", bg_media_id: null, logo_media_id: null } },
        {
          id: "garden-contact-form", type: "contactForm",
          data: { title: "Contact Garden Cafe", subtitle: "Send us a note.", form_id: "garden-contact", html_id: "garden-contact-form-anchor", stretched: false },
        },
      ] },
    },
  ];
  const migration = buildLegacyMigrationPlan(editablePages);
  assert.deepEqual(migration.report.issues, []);
  assert.ok(migration.plan, "the Garden-shaped legacy pages should produce a migration plan");

  const apiPages = migration.plan.pages.map((plannedPage) => {
    const metadata = pageMetadata.find(({ id }) => id === plannedPage.id);
    assert.ok(metadata, `Expected metadata for converted page ${plannedPage.id}.`);
    return {
      ...metadata,
      settings: null,
      layout: null,
      blocks: plannedPage.blocks.map(({ id, type, data }) => {
        if (id === "garden-gallery-hero") {
          assert.deepEqual(data.image, [102]);
          assert.equal(data.logo, 103);
          return { id, type, fields: { ...data, image: [photo], logo } };
        }
        if (type !== "image-gallery") return { id, type, fields: data };
        // The Headless API expands media IDs into asset objects after saving.
        const images = data.images as Array<{ image: number }>;
        assert.deepEqual(images.map(({ image }) => image), [101]);
        return { id, type, fields: { ...data, images: images.map((img) => ({ ...img, image: { url: galleryImageUrl } })) } };
      }),
    };
  });
  const blockSlugs = [...new Set(apiPages.flatMap(({ blocks }) => blocks.map(({ type }) => type)))];
  const installedDefinitions = await Promise.all(blockSlugs.map(async (slug) => {
    const manifest = JSON.parse(await readFile(path.join(root, "src/blocks", slug, "manifest.json"), "utf8"));
    return { slug: manifest.slug, registry_identity: manifest.registry_identity, schema: manifest.schema };
  }));
  assert.equal(new Set(installedDefinitions.map(({ registry_identity }) => registry_identity)).size, blockSlugs.length);

  const selectedMenu = {
    id: selectedMenuId,
    title: "Garden Selected Menu",
    slug: "garden-selected-menu",
    published_at: "2026-01-01",
    pdf_url: "https://media.example.test/menu.pdf",
    categories: [{
      id: "garden-signatures",
      title: "Garden Signatures",
      items: [{ id: "garden-selected-item", title: "Selected garden tart", price: "12.00" }],
    }],
  };
  const menuReads: string[] = [];
  const resolvedPaths: string[] = [];
  const responses: Record<string, unknown> = {
    "/websites": { data: [{
      id: "website-1", app_name: "Garden Cafe",
      theme_tokens: { tokens: readThemeTokenDeclarations(), values: { action: "#FFFFFF", "primary-foreground": "#000000", link: "#113E34" } },
    }] },
    "/websites/website-1/routes": ["/", "/menu", "/menu", "/gallery", "/contact"],
    "/pages": { data: apiPages },
    "/navigations": { data: [] },
    "/locations": { data: [] },
    "/alerts": { data: [] },
    "/redirects": { data: [] },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/blocks": { data: installedDefinitions },
    "/forms/garden-contact": { data: {
      id: "garden-contact",
      title: "Garden Contact",
      action: "https://provider.invalid/do-not-submit",
      fields: [{ id: "message", name: "message", label: "Message", type: "textarea", required: true }],
    } },
  };

  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-garden-menu-conversion-"));
  const previousFetch = globalThis.fetch;
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET", "the static build must not submit forms or write to Backstage");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "garden-conversion-backstage.test", "the build must not contact a real CMS or provider");
    const key = url.pathname.replace(/^\/api/, "");

    if (key === "/routes/resolve") {
      assert.deepEqual([...url.searchParams.keys()], ["path"]);
      const resolvedPath = url.searchParams.get("path");
      assert.equal(resolvedPath, "/menu/");
      resolvedPaths.push(resolvedPath);
      return Response.json({
        type: "page",
        data: { id: "garden-menu-page" },
        meta: { id: "garden-menu-page", type: "page", path: "/menu/" },
      });
    }

    if (key === "/menus") {
      if (url.search === "") {
        return Response.json({ data: [
          { id: selectedMenuId, title: selectedMenu.title, slug: selectedMenu.slug, published_at: selectedMenu.published_at },
          { id: "garden-global-default", title: "Alternate Global Default", slug: "all-day", is_default: true, published_at: "2026-01-01" },
        ] });
      }
      assert.deepEqual([...url.searchParams.entries()].sort(), [
        ["filter[id]", selectedMenuId],
        ["include", "categories.items"],
      ].sort());
      const id = url.searchParams.get("filter[id]");
      assert.equal(id, selectedMenuId, "only the menu selected in the converted block should be loaded");
      menuReads.push(id);
      return Response.json({ data: [selectedMenu] });
    }

    assert.equal(url.search, "", `Unexpected query for mocked GET ${key}`);
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir, logLevel: "silent" });
    const htmlAt = (pathname: string) => readFile(path.join(outDir, pathname, "index.html"), "utf8");
    const home = await readFile(path.join(outDir, "index.html"), "utf8");
    const menuPage = await htmlAt("menu");
    const galleryPage = await htmlAt("gallery");
    const contactPage = await htmlAt("contact");

    for (const [pathname, html] of [["/", home], ["/menu/", menuPage], ["/gallery/", galleryPage], ["/contact/", contactPage]]) {
      assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="noindex,nofollow"/, `${pathname} should remain noindex`);
      const htmlRoot = firstTag(html, /<html\b[^>]*>/, "html tag");
      for (const [name, value] of [["action", "#FFFFFF"], ["primary-foreground", "#000000"], ["link", "#113E34"]]) {
        assert.match(htmlRoot, new RegExp(`--theme-color-${name}:\\s*${value}`));
      }
    }
    assert.match(home, /Welcome to Garden Cafe/);
    assert.match(home, /<h2\b[^>]*class="menu-page__title"[^>]*>Garden Selected Menu<\/h2>/);
    assert.match(home, /Garden Signatures[\s\S]*Selected garden tart/);
    assert.doesNotMatch(home, /Alternate Global Default/);
    assert.match(menuPage, /<h1\b[^>]*>Garden Menu Page<\/h1>/);
    assert.match(menuPage, /<h2\b[^>]*class="menu-page__title"[^>]*>Garden Selected Menu<\/h2>/);
    assert.match(menuPage, /Garden Signatures[\s\S]*Selected garden tart/);
    assert.doesNotMatch(menuPage, /Alternate Global Default/);
    assert.ok([home, menuPage].every((html) => html.includes(`href="${selectedMenu.pdf_url}"`)));
    assert.match(galleryPage, /<title>Garden Gallery Page/);
    const [convertedHero] = footerWithClass(footerElements(parseDocument(galleryPage), "section"), "hero--centered-logo");
    assert.ok(convertedHero);
    const [convertedLogo] = footerWithClass(footerElements(convertedHero, "img"), "hero__logo");
    assert.equal(convertedLogo?.attribs?.alt, "Garden Cafe mark");
    assert.equal(convertedLogo.attribs?.width, "320");
    assert.ok(galleryPage.includes(`src="${galleryImageUrl}"`));
    assert.ok(galleryPage.includes("data-gallery-photo"));
    assert.match(contactPage, /Get in touch with Garden Cafe/);
    assert.match(contactPage, /<section id="garden-contact-form-anchor" class="contact-form-section"/);
    const form = footerElements(parseDocument(contactPage), "form")[0];
    assert.ok(form);
    assert.equal(form.attribs?.action, undefined);
    assert.equal(form.attribs?.method, undefined);
    assert.equal(footerElements(form, "fieldset")[0]?.attribs?.disabled, "");
    assert.deepEqual(resolvedPaths, ["/menu/"]);
    assert.deepEqual(menuReads, [selectedMenuId]);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previousEnv) restoreEnv(key, value);
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Headless API static build renders only the synthetic legacy form rehearsal contract", async () => {
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "starter-legacy-form-rehearsal-"));
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "true",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://form-rehearsal-backstage.test/api",
    SITE_URL: "https://restaurant.example.test",
    SITE_INDEXABLE: "false",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  const requestedPaths: string[] = [];
  const formManifest = JSON.parse(await readFile(path.join(root, "src/blocks/contact-form/manifest.json"), "utf8"));
  const rehearsal = buildLegacyFormPlan({
    formId: "fixture",
    definition: {
      id: "fixture",
      title: "Example",
      action: "https://production.example.test/forms/do-not-use",
      fields: [
        { id: "name", name: null, label: "Your name", type: "text", required: false },
        { id: "email", name: null, label: "Email address", type: "email", required: false },
        { id: "resume", name: null, label: "Resume", type: "file", required: false },
      ],
    },
    legacyFields: [
      { fieldId: "resume", name: "resume_upload", type: "file", required: true },
      { fieldId: "name", name: "contact_full_name", type: "text", required: false },
      { fieldId: "email", name: "reply_to", type: "text", required: false },
    ],
  });
  assert.ok(rehearsal.plan, "the synthetic legacy mapping should produce a renderable plan");

  const holidayFields = [
    { id: "name", name: "Name", label: "Name", type: "text", required: true },
    { id: "email", name: "Email", label: "Email", type: "email", required: true },
    { id: "phone", name: "Phone #", label: "Phone", type: "phone", required: true },
    { id: "date", name: "Pickup Date", label: "Pickup date", type: "date", required: false },
    { id: "time", name: "Pickup Time", label: "Pickup time", type: "time", required: true },
    { id: "order", name: "Tell us your order. Please?", label: "Order", type: "textarea", required: true },
    { id: "choice", name: "Pickup option?", label: "Pickup option", type: "dropdown", options: ["Warm", "Chilled"] },
    { id: "notes", name: "Any notes?", label: "Notes", type: "textarea" },
  ];
  const responses: Record<string, unknown> = {
    "/websites": { data: [{ id: "website-1", app_name: "Form Rehearsal Cafe" }] },
    "/websites/website-1/routes": ["/", "/holiday"],
    "/pages": { data: [{
      id: "home",
      title: "Home",
      slug: "home",
      pathname: "/",
      is_home: true,
      blocks: [{ id: "rehearsal-form", type: "contact-form", fields: { form_id: "fixture", html_id: "rehearsal-form" } }],
      settings: null,
      layout: null,
    }, {
      id: "holiday-page", title: "Holiday", slug: "holiday", pathname: "/holiday", is_home: false,
      blocks: [{ id: "holiday-form", type: "contact-form", fields: { form_id: "holiday", submission_format: "json" } }],
      settings: null, layout: null,
    }] },
    "/navigations": { data: [] },
    "/locations": { data: [] },
    "/alerts": { data: [] },
    "/modules": { data: [{ key: "cms.custom_blocks", enabled: true }] },
    "/blocks": { data: [formManifest] },
    "/forms/fixture": {
      data: { id: "fixture", title: "Example", action: "/__form-rehearsal", fields: rehearsal.plan.fields },
    },
    "/forms/holiday": {
      data: { id: "holiday", title: "Holiday ordering", action: "/__holiday-rehearsal", fields: holidayFields },
    },
    "/redirects": { data: [] },
  };

  Object.assign(process.env, env);
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET", "the static build must never submit the form");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "form-rehearsal-backstage.test", "the build must not contact production services");
    const key = url.pathname.replace(/^\/api/, "");
    requestedPaths.push(key);
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir: outputDirectory, logLevel: "silent" });
    const html = await readFile(path.join(outputDirectory, "index.html"), "utf8");
    const form = footerElements(parseDocument(html), "form")[0];
    assert.ok(form);
    assert.equal(form.attribs?.action, "/__form-rehearsal");
    assert.equal(form.attribs?.method, "post");
    assert.equal(form.attribs?.enctype, "multipart/form-data");
    assert.equal(form.attribs?.["data-submission-format"], undefined);

    const inputs = footerElements(form, "input");
    assert.deepEqual(inputs.filter((input) => input.attribs?.type !== "hidden").map((input) => input.attribs?.name),
      ["resume_upload", "contact_full_name", "reply_to"]);
    const inputNamed = (name: string): HtmlNode => {
      const input = inputs.find((candidate) => candidate.attribs?.name === name);
      assert.ok(input, `Expected a rendered input named ${name}.`);
      return input;
    };
    const resume = inputNamed("resume_upload");
    assert.equal(resume.attribs?.type, "file");
    assert.equal(resume.attribs?.required, "");
    const name = inputNamed("contact_full_name");
    assert.equal(name.attribs?.type, "text");
    assert.equal(Object.hasOwn(name.attribs ?? {}, "required"), false);
    const email = inputNamed("reply_to");
    assert.equal(email.attribs?.type, "text");
    assert.equal(Object.hasOwn(email.attribs ?? {}, "required"), false);

    const holidayHtml = await readFile(path.join(outputDirectory, "holiday", "index.html"), "utf8");
    assert.match(holidayHtml, /<meta name="robots" content="noindex,nofollow"/);
    const holidayForm = footerElements(parseDocument(holidayHtml), "form")[0];
    assert.ok(holidayForm);
    assert.equal(holidayForm.attribs?.action, "/__holiday-rehearsal");
    assert.equal(holidayForm.attribs?.["data-submission-format"], "json");
    assert.equal(footerElements(holidayForm, "fieldset")[0]?.attribs?.disabled, "");
    const renderedControls: HtmlNode[] = DomUtils.findAll(
      (node: HtmlNode) => ["input", "textarea", "select"].includes(node.name ?? "") && node.attribs?.type !== "hidden",
      holidayForm.children ?? [],
    );
    assert.deepEqual(renderedControls.map((control) => control.attribs?.name), holidayFields.map(({ name }) => name));
    const select = footerElements(holidayForm, "select")[0];
    assert.ok(select);
    const choices = footerElements(select, "option");
    assert.deepEqual(choices.map((option) => option.attribs?.value), ["", "Warm", "Chilled"]);
    assert.equal(choices[0]?.attribs?.disabled, undefined);
    assert.equal(choices[0]?.attribs?.selected, "");
    assert.ok(requestedPaths.includes("/forms/fixture") && requestedPaths.includes("/forms/holiday"));
    assert.ok(requestedPaths.every((requested) => Object.hasOwn(responses, requested)));
    assert.doesNotMatch(html, /production\.example\.test|do-not-use/);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previousEnv) restoreEnv(key, value);
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test("legacy and Headless API builds render authored publisher archives without press detail routes", async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), "starter-press-archive-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "legacy-preview",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://backstage-api.test/api",
    SITE_URL: "https://restaurant.example.test",
    SITE_INDEXABLE: "false",
  };
  const previousEnv = new Map(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);

  const article = { source: "Example Journal", featured_media: null };
  let articleRequests = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET", "archive builds must never write to Backstage");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const requested = url.pathname.replace(/^\/api/, "");
    if (requested === "/routes/resolve") {
      const pathname = url.searchParams.get("path");
      assert.ok(pathname === "/" || pathname === "/press/");
      const id = pathname === "/" ? "home" : "press";
      return Response.json({ type: "page", data: { id }, meta: { id, type: "page", path: pathname } });
    }
    const legacy = process.env.BACKSTAGE_PAGE_MODE === "legacy-preview";
    const responses: Record<string, unknown> = {
      "/websites": { data: [{ id: "website-1", app_name: "Example Cafe" }] },
      "/websites/website-1/routes": ["/", "/press"],
      "/pages": { data: [
        { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] },
        {
          id: "press", title: "Coverage", slug: "press", pathname: "/press", is_home: false,
          blocks: legacy
            ? [{ id: "archive", block: "press", data: { show_all_articles: true, title: "In the Press", articles: [{ title: "Unexpected payload" }] } }]
            : [{ id: "archive", type: "press-archive", fields: { heading: "In the Press" } }],
        },
      ] },
      "/navigations": { data: [] },
      "/locations": { data: [] },
      "/alerts": { data: [] },
      "/redirects": { data: [] },
      "/modules": { data: [{ key: "engagement.press", enabled: true }, { key: "cms.custom_blocks", enabled: true }] },
      "/blocks": { data: [archiveManifest] },
      "/press": { data: [
        { ...article, id: "old", slug: "older-story", title: "Earlier story", url: "https://publisher.example.test/older", published_at: "2024-01-01" },
        { ...article, id: "new", slug: null, title: "Latest story", url: "https://publisher.example.test/new", published_at: "2024-12-01" },
        ...Array.from({ length: 13 }, (_, index) => ({
          ...article, id: `earlier-${index}`, slug: null, title: `Archive story ${index}`,
          url: `https://publisher.example.test/archive-${index}`, published_at: "2023-01-01",
        })),
        { ...article, id: "future", title: "Future draft", published_at: "2999-01-01" },
      ] },
    };
    assert.ok(Object.hasOwn(responses, requested), `Unexpected mock request: ${requested}`);
    if (requested === "/press") articleRequests++;
    return Response.json(responses[requested]);
  }) as typeof globalThis.fetch;

  try {
    for (const mode of ["legacy-preview", "headless"]) {
      process.env.BACKSTAGE_PAGE_MODE = mode;
      const outDir = path.join(output, mode);
      await build({ root, outDir, logLevel: "silent" });

      const dirs = await readdir(path.join(outDir, "press"));
      assert.deepEqual(dirs, ["index.html"], "the authored archive does not generate article pages");
      const html = await readFile(path.join(outDir, "press", "index.html"), "utf8");
      assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
      assert.match(html, /<h1\b[^>]*>In the Press<\/h1>/);
      assert.match(html, /href="https:\/\/publisher\.example\.test\/new"[^>]*target="_blank"[^>]*>Latest story[\s\S]*?href="https:\/\/publisher\.example\.test\/older"/);
      assert.equal([...html.matchAll(/href="https:\/\/publisher\.example\.test\//g)].length, 15);
      assert.doesNotMatch(html, /Future draft|Unexpected payload/);
    }
    assert.equal(articleRequests, 2, "read the one account press collection once in each build");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of previousEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(output, { recursive: true, force: true });
  }
});

test("OpenTable renders safe provider URLs in Headless and Legacy Preview without build-time provider calls", async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), "starter-open-table-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "legacy-preview",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://opentable-backstage.test/api",
    SITE_URL: "https://restaurant.example.test",
    SITE_INDEXABLE: "false",
  };
  const previousEnv = new Map(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  let providerRequests = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET", "reservation builds must never write");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.hostname === "www.opentable.com") {
      providerRequests++;
      throw new Error("OpenTable must not be contacted during a static build");
    }
    assert.equal(url.hostname, "opentable-backstage.test");
    const requested = url.pathname.replace(/^\/api/, "");
    if (requested === "/routes/resolve") {
      const pathname = url.searchParams.get("path");
      assert.ok(pathname === "/" || pathname === "/reservations/");
      const id = pathname === "/" ? "home" : "reservations";
      return Response.json({ type: "page", data: { id }, meta: { id, type: "page", path: pathname } });
    }

    const data = <T,>(value: T) => ({ data: value });
    const legacy = process.env.BACKSTAGE_PAGE_MODE === "legacy-preview";
    const responses: Record<string, unknown> = {
      "/websites": data([{ id: "website-1", app_name: "OpenTable Cafe" }]),
      "/websites/website-1/routes": ["/", "/reservations"],
      "/pages": data([
        { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] },
        {
          id: "reservations", title: "Reservations", slug: "reservations", pathname: "/reservations", is_home: false,
          blocks: legacy
            ? [{ id: "legacy-widget", block: "opentable-widget", data: { rid: "12345", src: "https://evil.test/script.js" } }]
            : [{ id: "headless-widget", type: "open-table-reservations", fields: { rid: "12345" } }],
        },
      ]),
      "/navigations": data([]),
      "/locations": data([]),
      "/alerts": data([]),
      "/redirects": data([]),
      "/modules": data([{ key: "cms.custom_blocks", enabled: true }]),
      "/blocks": data([openTableManifest]),
    };
    assert.ok(Object.hasOwn(responses, requested), `Unexpected mock request: ${requested}`);
    return Response.json(responses[requested]);
  }) as typeof globalThis.fetch;

  try {
    for (const mode of ["legacy-preview", "headless"] as const) {
      process.env.BACKSTAGE_PAGE_MODE = mode;
      const outDir = path.join(output, mode);
      await build({ root, outDir, logLevel: "silent" });
      const html = await readFile(path.join(outDir, "reservations", "index.html"), "utf8");
      const document = parseDocument(html);
      const frame = footerElements(document, "iframe").find((candidate) => candidate.attribs?.title === "OpenTable reservation widget");
      const fallback = footerElements(document, "a").find((candidate) => candidate.attribs?.href === openTableReservationUrl("12345", false));
      assert.ok(frame, `${mode} should render the OpenTable frame`);
      assert.ok(fallback, `${mode} should render the external OpenTable fallback`);
      assert.equal(frame.attribs?.src, openTableReservationUrl("12345", true));
      assert.equal([...html.matchAll(/<h1\b/g)].length, 1, `${mode} should render one primary heading`);
      assert.match(html, /<h1\b[^>]*>Reservations<\/h1>/);
      assert.doesNotMatch(html, /evil\.test|script\.js/);
    }
    assert.equal(providerRequests, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of previousEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(output, { recursive: true, force: true });
  }
});

test("newsletter renders only when submissions are explicitly enabled outside Legacy Preview", async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), "starter-newsletter-"));
  const originalFetch = globalThis.fetch;
  const env = {
    NODE_ENV: "production",
    BACKSTAGE_SOURCE: "api",
    BACKSTAGE_PAGE_MODE: "headless",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false",
    BACKSTAGE_API_KEY: "test-api-key",
    BACKSTAGE_ACCOUNT_ID: "test-account-id",
    BACKSTAGE_API_URL: "https://newsletter-backstage.test/api",
    SITE_URL: "https://restaurant.example.test",
    SITE_INDEXABLE: "false",
  };
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const provider = "https://secure.campaigner.com/CSB/Public/Form.aspx?fid=123456";
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET", "newsletter builds must never write");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.hostname, "newsletter-backstage.test", "never contact Campaigner at build time");
    const requested = url.pathname.replace(/^\/api/, "");
    if (requested === "/routes/resolve") {
      const pathname = url.searchParams.get("path");
      assert.ok(pathname === "/" || pathname === "/email-club/");
      const id = pathname === "/" ? "home" : "email";
      return Response.json({ type: "page", data: { id }, meta: { id, type: "page", path: pathname } });
    }

    const legacy = process.env.BACKSTAGE_PAGE_MODE === "legacy-preview";
    const data = <T,>(value: T) => ({ data: value });
    const responses: Record<string, unknown> = {
      "/websites": data([{ id: "website-1", app_name: "Example Cafe" }]),
      "/websites/website-1/routes": ["/", "/email-club"],
      "/pages": data([
        { id: "home", title: "Home", slug: "home", pathname: "/", is_home: true, blocks: [] },
        { id: "email", title: "Email Club", slug: "email-club", pathname: "/email-club", is_home: false,
          blocks: legacy
            ? [{ id: "signup", block: "html", data: { html: `<iframe title="Join the list" src="${provider}" style="display:none"></iframe>` } }]
            : [{ id: "signup", type: "newsletter-signup", fields: { campaigner_form_id: "123456", title: "Join the list" } }],
        },
      ]),
      "/navigations": data([]),
      "/locations": data([]),
      "/alerts": data([]),
      "/redirects": data([]),
      "/modules": data([{ key: "cms.custom_blocks", enabled: true }]),
      "/blocks": data([newsletterManifest]),
    };
    assert.ok(Object.hasOwn(responses, requested), `Unexpected mock request: ${requested}`);
    return Response.json(responses[requested]);
  }) as typeof globalThis.fetch;

  try {
    for (const [mode, allow] of [["legacy-preview", false], ["headless", false], ["headless", true]] as const) {
      process.env.BACKSTAGE_PAGE_MODE = mode;
      process.env.BACKSTAGE_FORM_SUBMISSIONS_ENABLED = String(mode === "legacy-preview" || allow);
      const outDir = path.join(output, mode + "-" + allow);
      await build({ root, outDir, logLevel: "silent" });
      const html = await readFile(path.join(outDir, "email-club", "index.html"), "utf8");
      assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="noindex,nofollow"/);
      if (allow) {
        const frame = firstTag(html, /<iframe\b[^>]*>/, "hosted newsletter iframe");
        assert.match(frame, attributePattern("title", "Join the list"));
        assert.match(frame, attributePattern("src", provider));
        assert.match(frame, attributePattern("referrerpolicy", "no-referrer"));
        assert.match(html, /<a\b[^>]*href="https:\/\/secure\.campaigner\.com\/CSB\/Public\/Form\.aspx\?fid=123456"[^>]*>Open signup form/);
      } else {
        assert.doesNotMatch(html, /<iframe\b|secure\.campaigner\.com/);
        assert.match(html, /submissions are disabled/i);
      }
      assert.doesNotMatch(html, /display:none/);
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of previousEnv) restoreEnv(key, value);
    await rm(output, { recursive: true, force: true });
  }
});

type HtmlNode = {
  name?: string;
  attribs?: Record<string, string>;
  children?: HtmlNode[];
  parent?: HtmlNode | null;
};

const footerClasses = (node: HtmlNode): string[] => node.attribs?.class?.split(/\s+/).filter(Boolean) ?? [];
const footerElements = (rootNode: HtmlNode, name: string): HtmlNode[] => DomUtils.findAll(
  (node: HtmlNode) => node.name === name,
  rootNode.children ?? [],
) as HtmlNode[];
const footerWithClass = (nodes: HtmlNode[], className: string): HtmlNode[] => nodes.filter((node) => footerClasses(node).includes(className));
const footerText = (node: HtmlNode): string => DomUtils.textContent(node).replace(/\s+/g, " ").trim();
const menuLinks = (node: HtmlNode): HtmlNode[] => footerElements(node, "a")
  .filter((link) => /\/menu(?:\/|$)/.test(link.attribs?.href ?? ""));

const buildLocationFooterFixture = async (
  fixture: string | undefined,
  profile = "",
  footer?: { promotions?: readonly unknown[]; brandLinks?: unknown; partnerBadges?: readonly unknown[] },
) => {
  const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "starter-astro-location-footer-"));
  process.env.NODE_ENV = "production";
  process.env.BACKSTAGE_SOURCE = "fixture";
  if (fixture) process.env.BACKSTAGE_FIXTURE = fixture;
  else delete process.env.BACKSTAGE_FIXTURE;
  process.env.BACKSTAGE_SITE_PROFILE = profile;
  process.env.SITE_INDEXABLE = "false";
  process.env.SITE_URL = "https://starter.example";

  await build({
    root, outDir: outputDirectory, logLevel: "silent",
    vite: footer ? { plugins: [{
      name: "test-footer-configuration",
      enforce: "pre",
      transform(_source, id) {
        if (footer.promotions && id === path.join(root, "src/site/footer-promotions.ts")) {
          return `export const footerPromotions = ${JSON.stringify(footer.promotions)};`;
        }
        if ((footer.brandLinks || footer.partnerBadges) && id === path.join(root, "src/site/footer-brand-links.ts")) {
          return `export const footerBrandLinks = ${JSON.stringify(footer.brandLinks ?? { heading: "", items: [] })};
            export const footerPartnerBadges = ${JSON.stringify(footer.partnerBadges ?? [])};`;
        }
      },
    }] } : undefined,
  });

  return {
    read: async (relativePath: string) => parseDocument(await readFile(path.join(outputDirectory, relativePath), "utf8")),
    readHtml: (relativePath: string) => readFile(path.join(outputDirectory, relativePath), "utf8"),
    cleanup: () => rm(outputDirectory, { recursive: true, force: true }),
  };
};

test("paired mobile quick actions reuse saved Header buttons in order on every page", async () => {
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_FIXTURE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL", "SITE_MOBILE_ACTION_LAYOUT"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  let fixture: Awaited<ReturnType<typeof buildLocationFooterFixture>> | undefined;
  try {
    process.env.SITE_MOBILE_ACTION_LAYOUT = "paired";
    fixture = await buildLocationFooterFixture(undefined, "restaurant");
    for (const file of ["index.html", "about/index.html"]) {
      const page: HtmlNode = await fixture.read(file);
      const footer: HtmlNode = footerElements(page, "footer")[0];
      const [actions] = footerWithClass(footerElements(footer, "nav"), "site-mobile-actions");
      assert.equal(actions?.attribs?.["aria-label"], "Quick actions");
      assert.equal(actions?.attribs?.["data-ga-location"], "mobile_action");
      assert.deepEqual(footerElements(actions, "a").map((link) => [footerText(link), link.attribs?.href, link.attribs?.target]), [
        ["Happenings", "/happenings/", undefined], ["Order online", "/menu/", undefined],
      ]);
      assert.equal(footerWithClass(footerElements(footer, "a"), "site-mobile-action").length, 0);
    }
  } finally {
    await fixture?.cleanup();
    for (const [key, value] of previousEnv) restoreEnv(key, value);
  }
});

test("configured footer promotions preserve both external actions after visit details across CMS pages", async () => {
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_FIXTURE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const rewards = "https://loyalty.example.test/signup?location=one&campaign=legacy";
  const newsletter = "https://newsletter.example.test/existing-list";
  const promotions = [
    { heading: "Join the rewards program", body: "<p>Earn <strong>points</strong>.</p><script>unsafeFooter()</script>", action: { label: "Sign up", href: rewards } },
    { heading: "Stay in touch", body: "<p>Get event news.</p>", action: { label: "Join the email list", href: newsletter } },
    { heading: "Before visiting", placement: "before-location-hours", action: { label: "Learn more", href: "https://info.example.test/before-visiting" } },
    ...["//other.example.test/signup", "https:///other.example.test", "https://user@other.example.test/signup", "javascript:void(0)", "http://other.example.test/signup"].map((href) =>
      ({ heading: "Unapproved promotion", action: { label: "Unapproved promotion", href } })),
  ];
  let fixture: Awaited<ReturnType<typeof buildLocationFooterFixture>> | undefined;
  try {
    fixture = await buildLocationFooterFixture("location-footer-show", "restaurant", { promotions });
    for (const file of ["index.html", "about/index.html"]) {
      const html: string = await fixture.readHtml(file);
      assert.match(html, /<meta name="robots" content="noindex,nofollow"/);
      assert.doesNotMatch(html, /unsafeFooter|Unapproved promotion/);
      const page: HtmlNode = parseDocument(html);
      assert.equal(footerElements(page, "h1").length, 1);
      const footer = footerElements(page, "footer")[0];
      const [before, ...panels] = footerWithClass(footerElements(footer, "section"), "call-to-action");
      assert.deepEqual([before, ...panels].map((panel) => footerText(footerElements(panel, "h2")[0])), ["Before visiting", "Join the rewards program", "Stay in touch"]);
      assert.equal(footerText(footerElements(panels[0], "strong")[0]), "points");
      for (const [index, href, label] of [[0, rewards, "Sign up"], [1, newsletter, "Join the email list"]] as const) {
        const [action] = footerElements(panels[index], "a");
        assert.equal(action.attribs?.href, href);
        assert.equal(action.attribs?.target, "_blank");
        assert.equal(action.attribs?.rel, "noopener noreferrer");
        assert.equal(footerText(action), `${label} (opens in a new tab)`);
      }
      const children = footer.children ?? [];
      const locationIndex = children.findIndex(({ attribs }) => attribs?.id === "location");
      const baseIndex = children.findIndex((node) => footerClasses(node).includes("site-footer__base"));
      assert.ok(children.indexOf(before) >= 0 && children.indexOf(before) < locationIndex);
      assert.ok(locationIndex < children.indexOf(panels[0]));
      assert.ok(children.indexOf(panels[1]) < baseIndex);
      assert.deepEqual(footerElements(footer, "form"), []);
      assert.deepEqual(footerElements(footer, "script"), []);
    }
    const notFound = await fixture.read("404.html");
    assert.equal(footerWithClass(footerElements(footerElements(notFound, "footer")[0], "section"), "call-to-action").length, 0);
  } finally {
    await fixture?.cleanup();
    for (const [key, value] of previousEnv) restoreEnv(key, value);
  }
});

test("footer sister links and partner badges render as separate ordered rows", async () => {
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_FIXTURE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const links = [
    { href: "https://cafe.example.test/?ref=a&branch=west", label: "Visit the Cafe", logo: { url: "/favicon.svg", width: 150, height: 40 }, tone: "dark" },
    { href: "https://tavern.example.test/", label: "Visit the Tavern", logo: { url: "https://media.example.test/logo.png", width: 120, height: 90 } },
  ];
  const badges = [
    { href: "https://visitors.example.test/", label: "Tourism partner", logo: { url: "/favicon.svg", width: 120, height: 120 } },
    { href: "https://awards.example.test/?venue=123&year=2024", label: "Guest Choice 2024", logo: { url: "/favicon.svg", width: 90, height: 90 } },
  ];
  let fixture: Awaited<ReturnType<typeof buildLocationFooterFixture>> | undefined;
  try {
    fixture = await buildLocationFooterFixture("location-footer-show", "restaurant", {
      promotions: [{ heading: "Promotions first", action: { label: "Sign up", href: "https://promo.example.test/" } }],
      brandLinks: {
        heading: "Visit our sister locations",
        items: [
          links[0],
          { ...links[0], label: "Unsafe destination", href: "https://user@unsafe.example.test/" },
          { ...links[0], label: "Unsafe image", logo: { ...links[0].logo, url: "/\t/unsafe.example.test/logo.png" } },
          { ...links[0], label: "Insecure image", logo: { ...links[0].logo, url: "http://unsafe.example.test/logo.png" } },
          links[1],
        ],
      },
      partnerBadges: [
        badges[0],
        { ...badges[0], href: "http://unsafe.example.test/", label: "Insecure badge" },
        { ...badges[1], label: " " },
        badges[1],
      ],
    });
    for (const file of ["index.html", "about/index.html"]) {
      const html: string = await fixture.readHtml(file);
      assert.match(html, /<meta name="robots" content="noindex,nofollow"/);
      assert.doesNotMatch(html, /unsafe\.example\.test|Unsafe image|Insecure image/);
      const page: HtmlNode = parseDocument(html);
      assert.equal(footerElements(page, "h1").length, 1);
      const footer = footerElements(page, "footer")[0];
      const rows = footerWithClass(footerElements(footer, "section"), "image-link-grid--logo-row");
      assert.equal(rows.length, 2);
      const [logoRow, badgeRow] = rows;
      assert.equal(footerText(footerElements(logoRow, "h2")[0]), "Visit our sister locations");
      const anchors = footerElements(logoRow, "a");
      assert.equal(anchors.length, 2);
      anchors.forEach((anchor, index) => {
        const { href, label, logo, tone } = links[index];
        assert.equal(anchor.attribs?.href, href);
        assert.equal(anchor.attribs?.["aria-label"], label);
        assert.equal(anchor.attribs?.target, undefined);
        const image = footerElements(anchor, "img")[0];
        assert.equal(image.attribs?.src, logo.url);
        assert.equal(image.attribs?.alt, "");
        assert.equal(image.attribs?.width, String(logo.width));
        assert.equal(image.attribs?.height, String(logo.height));
        assert.equal(image.attribs?.loading, "lazy");
        assert.equal(image.attribs?.["data-logo-tone"], tone);
      });
      assert.equal(badgeRow.attribs?.["aria-label"], "Partner and award badges");
      assert.equal(footerElements(badgeRow, "h2").length, 0);
      assert.deepEqual(footerElements(badgeRow, "a").map(({ attribs }) => [
        attribs?.href, attribs?.["aria-label"], attribs?.target, attribs?.rel,
      ]), badges.map(({ href, label }) => [href, `${label} (opens in a new tab)`, "_blank", "noopener noreferrer"]));
      const children = footer.children ?? [];
      const promo = children.find((node) => footerClasses(node).includes("call-to-action"));
      const base = children.find((node) => footerClasses(node).includes("site-footer__base"));
      assert.ok(promo && base && children.indexOf(promo) < children.indexOf(logoRow));
      assert.ok(children.indexOf(logoRow) < children.indexOf(badgeRow) && children.indexOf(badgeRow) < children.indexOf(base));
    }
    const missing: HtmlNode = await fixture.read("404.html");
    assert.equal(footerWithClass(footerElements(missing, "section"), "image-link-grid--logo-row").length, 0);
  } finally {
    await fixture?.cleanup();
    for (const [key, value] of previousEnv) restoreEnv(key, value);
  }
});

test("renders the global Location & Hours policy without duplicating authored or generated location surfaces", async () => {
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_FIXTURE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL", "SITE_LOCATION_CARD_SERVICES"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));

  try {
    process.env.SITE_LOCATION_CARD_SERVICES = "";
    const legacy = await buildLocationFooterFixture(undefined);
    const legacyHome = await legacy.read("index.html");
    const legacyAbout = await legacy.read("about/index.html");
    assert.equal(footerWithClass(footerElements(legacyHome, "section"), "location-hours").length, 1);
    assert.equal(footerWithClass(footerElements(legacyHome, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(legacyAbout, "section"), "location-hours").length, 1);
    for (const page of [legacyHome, legacyAbout]) {
      assert.equal(footerElements(page, "section").filter((section) => section.attribs?.id === "location").length, 1);
      assert.deepEqual(footerWithClass(footerElements(page, "p"), "schedule-group__notes").map(footerText), ["Ask inside about parking validation."]);
      assert.equal(footerWithClass(footerElements(footerElements(page, "footer")[0], "section"), "call-to-action").length, 0);
      assert.equal(footerWithClass(footerElements(footerElements(page, "footer")[0], "section"), "image-link-grid--logo-row").length, 0);
    }
    await legacy.cleanup();

    const shown = await buildLocationFooterFixture("location-footer-show");
    const shownHome = await shown.read("index.html");
    const shownAbout = await shown.read("about/index.html");
    const shownLocation = await shown.read("location/index.html");
    const shownHomePanels = footerWithClass(footerElements(shownHome, "section"), "location-directory--visit-panel");
    assert.equal(shownHomePanels[0]?.attribs?.id, "location");
    assert.equal(shownHomePanels.length, 1);
    const [shownHomePanel] = shownHomePanels;
    assert.ok(shownHomePanel);
    assert.equal(shownHomePanel.parent?.name, "footer");
    assert.ok(footerElements(shownHomePanel, "address").length > 0);
    assert.ok(footerElements(shownHomePanel, "dl").length > 0);
    for (const page of [shownHome, shownAbout, shownLocation]) {
      assert.deepEqual(footerWithClass(footerElements(page, "p"), "schedule-group__notes").map(footerText), ["Ask inside about parking validation."]);
    }
    assert.ok(footerElements(shownHomePanel, "a").some((link) => link.attribs?.href === "/location/"));
    assert.deepEqual(menuLinks(shownHomePanel), [], "The shared footer is for visit details, not menu navigation.");
    assert.equal(footerWithClass(footerElements(shownHome, "section"), "location-hours").length, 0);
    assert.equal(footerWithClass(footerElements(shownAbout, "section"), "location-directory--visit-panel").length, 1);
    assert.equal(footerWithClass(footerElements(shownLocation, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(shownLocation, "section"), "location-hours").length, 0);
    await shown.cleanup();

    const hidden = await buildLocationFooterFixture("location-footer-hide");
    const hiddenHome = await hidden.read("index.html");
    const hiddenAbout = await hidden.read("about/index.html");
    assert.equal(footerWithClass(footerElements(hiddenHome, "section"), "location-hours").length, 0);
    assert.equal(footerWithClass(footerElements(hiddenHome, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(hiddenAbout, "section"), "location-hours").length, 0);
    assert.equal(footerWithClass(footerElements(hiddenAbout, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(hiddenAbout, "p"), "schedule-group__notes").length, 0);
    await hidden.cleanup();

    const multi = await buildLocationFooterFixture("multi-location-show", "restaurant");
    const multiHome = await multi.read("index.html");
    const multiAbout = await multi.read("about/index.html");
    const multiContact = await multi.read("contact/index.html");
    const multiGuide = await multi.read("visit-guide/index.html");
    const multiLocations = await multi.read("locations/index.html");
    const multiMenuChooser = await multi.read("menu/index.html");
    const marketMenu = await multi.read("locations/market-street/menu/market-all-day/index.html");

    assert.equal(footerWithClass(footerElements(multiHome, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(multiHome, "section"), "location-directory--photo-grid").length, 1);
    assert.equal(footerWithClass(footerElements(multiAbout, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(multiAbout, "section"), "location-directory--compact").length, 1);
    assert.equal(footerWithClass(footerElements(multiContact, "section"), "location-directory--visit-panel").length, 1);
    assert.equal(footerWithClass(footerElements(multiContact, "section"), "location-directory--visit-summary").length, 0);
    const [summary] = footerWithClass(footerElements(multiGuide, "section"), "location-directory--visit-summary");
    assert.ok(summary);
    assert.equal(summary.parent?.name, "footer");
    assert.equal(footerElements(summary, "article").length, 5);
    assert.equal(footerElements(summary, "img").length, 0);
    assert.equal(footerElements(summary, "iframe").length, 0);
    assert.equal(footerElements(summary, "dl").length, 0);
    assert.deepEqual(menuLinks(summary), []);
    assert.equal(footerWithClass(footerElements(summary, "ul"), "location-actions").length, 0);
    assert.equal(footerWithClass(footerElements(multiContact, "section"), "contact-locations").length, 1);
    assert.equal(footerWithClass(footerElements(multiAbout, "section"), "contact-locations").length, 0);
    assert.equal(footerWithClass(footerElements(multiLocations, "section"), "location-directory--visit-panel").length, 0);
    assert.equal(footerWithClass(footerElements(multiMenuChooser, "section"), "location-directory--visit-panel").length, 0);
    assert.ok(menuLinks(multiMenuChooser).length > 0, "The menu chooser retains location menu links.");

    assert.deepEqual(footerElements(marketMenu, "h1").map(footerText), ["Market All Day \u2014 Market Street"]);
    const marketPanels = footerWithClass(footerElements(marketMenu, "section"), "location-directory--visit-panel");
    assert.equal(marketPanels.length, 1);
    const marketPanel = marketPanels[0];
    assert.ok(marketPanel);
    assert.ok(footerElements(marketPanel, "dl").length > 0, "The branch-scoped footer keeps its full hours.");
    assert.deepEqual(menuLinks(marketPanel), []);
    assert.deepEqual(
      footerElements(marketPanel, "h3").map(footerText).filter((heading) => heading !== "Regular Hours" && heading !== "Brunch Hours"),
      ["Market Street"],
    );
    await multi.cleanup();
  } finally {
    for (const key of envKeys) restoreEnv(key, previousEnv.get(key));
  }
});

test("publishes page-specific JSON-LD only for visible supported routes", async () => {
  const envKeys = ["NODE_ENV", "BACKSTAGE_SOURCE", "BACKSTAGE_FIXTURE", "BACKSTAGE_SITE_PROFILE", "SITE_INDEXABLE", "SITE_URL"] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));

  try {
    const legacy = await buildLocationFooterFixture(undefined, "restaurant");
    try {
      const home = jsonLdDocuments(await legacy.readHtml("index.html"));
      assert.equal(home.length, 2);
      assert.equal(oneSchemaOfType(home, "Organization").name, "Fieldwork Coffee");
      assert.equal(oneSchemaOfType(home, "Restaurant").name, "Main Street");

      const eventHtml = await legacy.readHtml("events/community-supper/index.html");
      const event = jsonLdDocuments(eventHtml);
      assert.deepEqual(event.map((document) => document["@type"]), ["Event"]);
      const eventSchema = oneSchemaOfType(event, "Event");
      assert.equal(eventSchema.name, "Community supper");
      assert.equal(Object.hasOwn(eventSchema, "location"), false, "A single location is not a confirmed venue.");
      assert.doesNotMatch(eventHtml, /<address class="event-detail__location"/);

      for (const relativePath of [
        "events/index.html",
        "press/index.html",
        "press/community-supper-in-the-neighborhood/index.html",
        "404.html",
      ]) {
        assert.deepEqual(jsonLdDocuments(await legacy.readHtml(relativePath)), [], `${relativePath} should not emit JSON-LD.`);
      }
    } finally {
      await legacy.cleanup();
    }

    const shown = await buildLocationFooterFixture("location-footer-show", "restaurant");
    try {
      const home = jsonLdDocuments(await shown.readHtml("index.html"));
      assert.equal(home.length, 2);
      assert.equal(oneSchemaOfType(home, "Organization").name, "Fieldwork Coffee");
      assert.equal(oneSchemaOfType(home, "Restaurant").name, "Main Street");
    } finally {
      await shown.cleanup();
    }

    const hidden = await buildLocationFooterFixture("location-footer-hide", "restaurant");
    try {
      const home = jsonLdDocuments(await hidden.readHtml("index.html"));
      assert.deepEqual(home.map((document) => document["@type"]), ["Organization"]);
      assert.equal(schemasOfType(home, "Restaurant").length, 0);
    } finally {
      await hidden.cleanup();
    }

    const multi = await buildLocationFooterFixture("multi-location-show", "restaurant");
    try {
      const home = jsonLdDocuments(await multi.readHtml("index.html"));
      assert.deepEqual(home.map((document) => document["@type"]), ["Organization"]);

      const location = jsonLdDocuments(await multi.readHtml("locations/market-street/index.html"));
      assert.deepEqual(location.map((document) => document["@type"]), ["Restaurant"]);
      const locationSchema = oneSchemaOfType(location, "Restaurant");
      assert.equal(locationSchema.name, "Market Street");
      assert.deepEqual(locationSchema.hasMenu, [
        "https://starter.example/locations/market-street/menu/market-all-day/",
        "https://starter.example/locations/market-street/menu/market-brunch/",
      ]);
      assert.ok(Array.isArray(locationSchema.openingHoursSpecification));
      assert.ok(locationSchema.openingHoursSpecification.some((hours) =>
        hours.validFrom === "2030-12-25" && hours.opens === "00:00" && hours.closes === "00:00",
      ), "Dated holiday exceptions stay in JSON-LD.");
      assert.ok(locationSchema.openingHoursSpecification.every((hours) => hours.opens !== "09:00"),
        "Brunch hours are not business opening hours.");
      assert.match(await multi.readHtml("locations/market-street/index.html"), />Brunch Hours<\//,
        "The service schedule remains visible.");
      assert.ok(locationSchema.openingHoursSpecification.some((hours) =>
        typeof hours === "object"
        && hours !== null
        && (hours as Record<string, unknown>).dayOfWeek === "https://schema.org/Monday"
        && (hours as Record<string, unknown>).opens === "11:00"
        && (hours as Record<string, unknown>).closes === "21:00",
      ));

      const menuHtml = await multi.readHtml("locations/market-street/menu/market-all-day/index.html");
      const menu = jsonLdDocuments(menuHtml);
      assert.deepEqual(menu.map((document) => document["@type"]), ["Menu"]);
      const menuSchema = oneSchemaOfType(menu, "Menu");
      assert.equal(menuSchema.name, "Market All Day");
      const sections = menuSchema.hasMenuSection;
      assert.ok(Array.isArray(sections));
      const items = sections.flatMap((section) => {
        if (typeof section !== "object" || section === null) return [];
        const menuItems = (section as Record<string, unknown>).hasMenuItem;
        return Array.isArray(menuItems) ? menuItems : [];
      });
      assert.equal(items.length, 1);
      const [item] = items;
      assert.ok(item && typeof item === "object" && !Array.isArray(item));
      assert.equal((item as Record<string, unknown>).name, "Charred squash toast");
      const offers = (item as Record<string, unknown>).offers;
      assert.ok(Array.isArray(offers));
      assert.equal((offers[0] as Record<string, unknown>).price, "12.00");
      assert.doesNotMatch(JSON.stringify(menuSchema), /Review|River white bean stew|Market biscuit plate/);

      const multiEventsHtml = await multi.readHtml("events/index.html");
      const multiEvents = jsonLdDocuments(multiEventsHtml);
      assert.deepEqual(multiEvents, [], "The multi-location event list should not emit JSON-LD.");
      const multiEventHtml = await multi.readHtml("events/community-supper/index.html");
      const multiEvent = jsonLdDocuments(multiEventHtml);
      assert.deepEqual(multiEvent.map((document) => document["@type"]), ["Event"]);
      const multiEventSchema = oneSchemaOfType(multiEvent, "Event");
      assert.deepEqual(multiEventSchema.location, {
        "@type": "Place",
        name: "Riverfront",
        address: {
          "@type": "PostalAddress",
          streetAddress: "12 Tasting Lane",
          addressLocality: "Example City",
          addressRegion: "IL",
          postalCode: "60601",
        },
      });
      assert.match(multiEventHtml, /<address class="event-detail__location"[^>]*>\s*<strong[^>]*>Riverfront<\/strong>\s*<span[^>]*>12 Tasting Lane<\/span>/);

      const privateEventHtml = await multi.readHtml("events/kitchen-workshop/index.html");
      const privateEventSchema = oneSchemaOfType(jsonLdDocuments(privateEventHtml), "Event");
      assert.equal(Object.hasOwn(privateEventSchema, "location"), false, "A private location must not appear as a venue.");
      assert.doesNotMatch(privateEventHtml, /Private Test Kitchen|<address class="event-detail__location"/);

      const customEventHtml = await multi.readHtml("events/market-festival/index.html");
      const customEventSchema = oneSchemaOfType(jsonLdDocuments(customEventHtml), "Event");
      assert.deepEqual(customEventSchema.location, {
        "@type": "Place",
        name: "Union Hall",
        address: {
          "@type": "PostalAddress",
          streetAddress: "19 Central Street",
          addressLocality: "Example City",
          addressRegion: "IL",
          postalCode: "60607",
          addressCountry: "US",
        },
      });
      assert.match(customEventHtml, /<address class="event-detail__location"[^>]*>\s*<strong[^>]*>Union Hall<\/strong>\s*<span[^>]*>19 Central Street<\/span>/);

      const timeLabels = (html: string) => Array.from(
        html.matchAll(/<time\b[^>]*\bdatetime="([^"]+)"[^>]*>([^<]*)<\/time>/g),
        ([, timestamp, label]) => [timestamp, label],
      );
      const schedules = [
        [
          ["2099-07-10T22:00:00Z", "Friday, July 10, 2099"],
          ["2099-07-11T22:00:00Z", "Saturday, July 11, 2099"],
          ["2099-07-10T22:00:00Z", "5:00 PM"],
          ["2099-07-11T22:00:00Z", "5:00 PM"],
        ],
        [
          ["2099-07-12T22:00:00Z", "Sunday, July 12, 2099"],
          ["2099-07-12T22:00:00Z", "5:00 PM"],
          ["2099-07-13T01:00:00Z", "8:00 PM"],
        ],
        [
          ["2099-07-15T22:00:00Z", "Wednesday, July 15, 2099"],
          ["2099-07-15T22:00:00Z", "5:00 PM"],
        ],
      ];
      const cards = [...multiEventsHtml.matchAll(/<article class="event-list__item"[^>]*>[\s\S]*?<\/article>/g)];
      assert.deepEqual(cards.map(([html]) => timeLabels(html)), schedules);
      assert.deepEqual([multiEventHtml, privateEventHtml, customEventHtml].map(timeLabels), schedules);
    } finally {
      await multi.cleanup();
    }

    const generic = await buildLocationFooterFixture("multi-location-show");
    try {
      const location = jsonLdDocuments(await generic.readHtml("locations/market-street/index.html"));
      assert.deepEqual(location.map((document) => document["@type"]), ["LocalBusiness"]);
    } finally {
      await generic.cleanup();
    }
  } finally {
    for (const key of envKeys) restoreEnv(key, previousEnv.get(key));
  }
});

test("Circle-shaped Headless conversion retains promos, forms, and an explicit case-only redirect", async () => {
  const block = (id: string, type: string, data: Record<string, unknown>) => ({ id, type, data });
  const page = (id: string, pathname: string, blocks: ReturnType<typeof block>[]) => ({
    id, website_id: "website", pathname, layout_id: null, blocks: { blocks },
  });
  const { plan, report } = buildLegacyMigrationPlan([
    page("home", "/", [
      block("home-hero", "hero", { content: "Welcome", full_width: true, stretched: false }),
      block("posters", "imageGrid", { title: "Posters", max_columns: "2", media_ids: [102, 101], stretched: false }),
    ]),
    page("contact", "/contact", [
      block("contact-hero", "hero", { content: "Contact", stretched: false }),
      block("contact-form", "form", { form_id: "contact-form-record" }),
    ]),
    page("holiday", "/holiday", [
      block("holiday-hero", "hero", { content: "Holiday catering" }),
      block("holiday-form", "form", { form_id: "holiday-form-record" }),
    ]),
    page("parties", "/private-parties", []),
    page("qoh", "/QOH", [
      block("qoh-hero", "hero", { content: "Neighborhood fundraiser" }),
      block("qoh-rules", "textEditor", { content: "<p>Read the event rules.</p>" }),
    ]),
  ]);
  assert.deepEqual(report.issues, []);
  assert.ok(plan);
  assert.equal(plan.pages.find(({ id }) => id === "qoh")?.pathname, "/QOH");
  const asset = (id: number) => `https://media.example.test/${id}.jpg`;
  const partyImage = asset(103);
  const pages = plan.pages.map(({ id, pathname, blocks }) => ({
    id, pathname: id === "qoh" ? "/qoh" : pathname, title: id, slug: id, is_home: id === "home",
    blocks: blocks.map(({ id, type, data }) => {
      const fields = type === "image-gallery" ? {
        ...data,
        // The rendered Headless response expands installed gallery media IDs.
        images: (data.images as Array<{ image: number }>).map((item) => ({ ...item, image: { url: asset(item.image) } })),
      } : data;
      return { id, type, fields };
    }),
  }));
  const blockTypes = new Set(pages.flatMap(({ blocks }) => blocks.map(({ type }) => type)));
  const manifests = loadBlockManifests().filter(({ slug }) => blockTypes.has(slug));
  const nav = { id: "nav", name: "Main", items: [{
    id: "party-image", parent_id: null, type: "link", style: "link", text: "Private Parties",
    url: partyImage, new_window: true,
  }] };
  const data = (value: unknown) => ({ data: value });
  const form = (id: string, title: string, field: Record<string, unknown>) =>
    data({ id, title, action: "/__fixture-do-not-submit", fields: [field] });
  const responses: Record<string, unknown> = {
    "/websites": data([{ id: "website", app_name: "Example Tavern", header_navigation_id: nav.id }]),
    "/websites/website/routes": pages.map(({ pathname }) => pathname),
    "/pages": data(pages),
    "/navigations": data([nav]),
    "/navigations/nav": data(nav),
    "/locations": data([]),
    "/alerts": data([]),
    "/modules": data([{ key: "cms.custom_blocks", enabled: true }]),
    "/blocks": data(manifests),
    "/redirects": data([{ account_id: "fixture-account", source_url: "/QOH", target_url: "/qoh/", status_code: 301 }]),
    "/forms/contact-form-record": form("contact-form-record", "Contact", { id: "name", label: "Name", type: "text" }),
    "/forms/holiday-form-record": form("holiday-form-record", "Holiday", {
      id: "pickup", name: "pickup_date", label: "Pickup Date", type: "date",
    }),
  };
  const env = {
    NODE_ENV: "production", BACKSTAGE_SOURCE: "api", BACKSTAGE_PAGE_MODE: "headless", SITE_INDEXABLE: "false",
    BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false", BACKSTAGE_API_URL: "https://circle-rehearsal.test/api",
    BACKSTAGE_API_KEY: "fixture-key", BACKSTAGE_ACCOUNT_ID: "fixture-account", SITE_URL: "https://tavern.example.test",
  };
  const outDir = await mkdtemp(path.join(os.tmpdir(), "starter-circle-rehearsal-"));
  const previousFetch = globalThis.fetch;
  const previousEnv = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  globalThis.fetch = (async (input: RequestInfo | URL, options: RequestInit = {}) => {
    assert.equal(options.method ?? "GET", "GET");
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.origin, "https://circle-rehearsal.test");
    const key = url.pathname.replace(/^\/api/, "");
    assert.equal(url.search, "");
    assert.ok(Object.hasOwn(responses, key), `Unexpected mocked Backstage request: ${key}`);
    return Response.json(responses[key]);
  }) as typeof fetch;

  try {
    await build({ root, outDir, logLevel: "silent" });
    const htmlAt = (route: string) => readFile(path.join(outDir, route, "index.html"), "utf8");
    for (const route of ["", "contact", "holiday", "private-parties", "qoh"]) {
      assert.match(await htmlAt(route), /<meta name="robots" content="noindex,nofollow"/);
    }
    const home = await htmlAt("");
    assert.match(home, /image-gallery__grid--contain[^>]*--gallery-columns: 2/);
    const imageSources = [...home.matchAll(/<img\b[^>]*src="([^"]+)"/g)].map(([, src]) => src).filter((src) => src.startsWith("https://media.example.test/"));
    assert.deepEqual(imageSources, [asset(102), asset(101)]);
    assert.ok(footerElements(parseDocument(home), "a").some((link) =>
      link.attribs?.href === partyImage && DomUtils.textContent(link) === "Private Parties",
    ));
    const holiday = await htmlAt("holiday");
    assert.match(holiday, /<fieldset\b[^>]*disabled/);
    assert.match(holiday, /name="pickup_date"/);
    assert.doesNotMatch(holiday, /__fixture-do-not-submit/);
    assert.match(await htmlAt("qoh"), /Read the event rules/);
    assert.ok(!(await readdir(outDir)).includes("QOH"));
    assert.equal(await readFile(path.join(outDir, "_redirects"), "utf8"), "/QOH /qoh/ 301\n");
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnv) restoreEnv(name, value);
    await rm(outDir, { recursive: true, force: true });
  }
});
