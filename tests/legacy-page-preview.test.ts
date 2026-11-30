import assert from "node:assert/strict";
import test from "node:test";
import { fixtureSiteContent } from "../src/fixtures/site-content";
import { attachMenusToBlocks, normalizePage } from "../src/lib/backstage/content";
import {
  assertLegacyPreviewConfiguration,
  collectLegacyPageMediaIds,
  normalizeLegacyPreviewPages,
} from "../src/lib/backstage/legacy-page-preview";

test("adapts the supported legacy PHP block types", () => {
  const pages = normalizeLegacyPreviewPages([{
    id: 1,
    title: "Home",
    slug: "/",
    pathname: "/",
    is_home: true,
    blocks: [
      { id: 1, block: "hero", data: { full_width: true, content: "" } },
      { id: 2, block: "textEditor", data: { content: "<p>Welcome</p>" } },
      { id: 3, block: "imageGrid", data: { title: "Specials", max_columns: "3", media_ids: [] } },
      { id: 4, block: "media_with_text", data: { title: "About", media_on_right: true, full_width: true } },
      { id: 5, block: "events_latest", data: { title: "Events", count: "3" } },
      { id: 6, block: "form", data: { form_id: "form-1", title: "Contact", subtitle: "Say hello" } },
      { id: 7, block: "contactForm", data: { form: { id: "form-2" } } },
    ],
  }]);

  assert.deepEqual(pages[0].blocks.map((block) => block.type), [
    "hero", "rich-text", "image-gallery", "media-with-text", "upcoming-events", "contact-form", "contact-form",
  ]);
  assert.equal(pages[0].blocks[0].variant, "full-bleed-image");
  assert.equal(pages[0].blocks[1].fields.body, "<p>Welcome</p>");
  assert.equal(pages[0].blocks[2].fields.columns, "3");
  assert.equal(pages[0].blocks[3].fields.image_position, "right");
  assert.equal(pages[0].blocks[3].fields.section_width, "full-width");
  assert.equal(pages[0].blocks[4].fields.count, 3);
  assert.equal(pages[0].blocks[5].fields.form_id, "form-1");
  assert.equal(pages[0].blocks[6].fields.form_id, "form-2");
});

test("resolves legacy media IDs and collects only unresolved IDs for lookup", () => {
  const rawPages = [{
    id: "home",
    title: "Home",
    slug: "/",
    pathname: "/",
    blocks: [{ id: "hero", block: "hero", data: { bg_media_id: [{ id: 12 }, { id: 13, url: "https://cdn.example.test/13.jpg" }] } }],
  }];
  const media = { id: 12, url: "https://cdn.example.test/12.jpg", alt: "Front door" };

  assert.deepEqual(collectLegacyPageMediaIds(rawPages), ["12"]);
  const pages = normalizeLegacyPreviewPages(rawPages, new Map([["12", media]]));
  assert.deepEqual(pages[0].blocks[0].fields.image, [media, { id: 13, url: "https://cdn.example.test/13.jpg" }]);
  assert.equal(pages[0].blocks[0].fields.imageRotation, "automatic");
});

const legacyPage = (pathname: string, blocks: unknown[]) => ({
  id: pathname, title: "Example restaurant", slug: pathname.slice(1) || "/",
  pathname, is_home: pathname === "/", blocks,
});

test("maps only the supported newsletter iframe and preserves the existing page path", () => {
  const [page] = normalizeLegacyPreviewPages([legacyPage("/email-club", [{
    id: "newsletter", block: "html",
    data: { html: '<iframe title="Join the list" src="https://secure.campaigner.com/CSB/Public/Form.aspx?fid=2345"></iframe>' },
  }])]);
  assert.equal(page.pathname, "/email-club");
  assert.deepEqual(page.blocks, [{
    id: "newsletter", type: "newsletter-signup", fields: { campaigner_form_id: "2345", title: "Join the list" },
  }]);
  assert.throws(() => normalizeLegacyPreviewPages([legacyPage("/email-club", [{
    id: "newsletter", block: "html", data: { html: "<div>custom markup</div>" },
  }])]), /\/email-club.*not a supported Campaigner signup/);
});

test("adapts the full legacy press archive without trusting embedded article records", () => {
  const [page] = normalizeLegacyPreviewPages([legacyPage("/press", [{
    id: "press-1", block: "press",
    data: { title: "In the Press", show_all_articles: "1", articles: [{ id: "not-from-account-read" }] },
  }])]);
  assert.deepEqual(page.blocks, [{ id: "press-1", type: "press-archive", fields: { heading: "In the Press" } }]);

  assert.throws(() => normalizeLegacyPreviewPages([legacyPage("/press", [{
    id: "press-1", block: "press", data: { show_all_articles: false, articles: [{ press_id: "id-1" }] },
  }])]), /show_all_articles.*curated/);
});

test("maps legacy hero-video media and poster arrays to the existing Video Hero block", () => {
  const rawPages = [legacyPage("/", [{
    id: "hero-video",
    block: "hero-video",
    data: { media: [12], poster: [13] },
  }])];
  const video = { id: 12, url: "https://cdn.example.test/hero.mp4", file_name: "hero.mp4" };
  const poster = { id: 13, url: "/hero-poster.jpg" };

  assert.deepEqual(collectLegacyPageMediaIds(rawPages), ["12", "13"]);
  const pages = normalizeLegacyPreviewPages(rawPages, new Map([["12", video], ["13", poster]]));

  assert.deepEqual(pages[0].blocks[0], {
    id: "hero-video",
    type: "video-hero",
    fields: {
      eyebrow: "",
      heading: "",
      body: "",
      video,
      poster,
    },
  });
});

test("resolves embedded legacy hero-video media URLs", () => {
  const pages = normalizeLegacyPreviewPages([legacyPage("/video", [{
    id: "video-1",
    block: "hero-video",
    data: {
      media: [{ url: "https://cdn.example.test/embedded.mp4" }],
      poster: [{ url: "/embedded-poster.jpg" }],
    },
  }])]);

  assert.deepEqual(pages[0].blocks[0].fields.video, { url: "https://cdn.example.test/embedded.mp4" });
  assert.deepEqual(pages[0].blocks[0].fields.poster, { url: "/embedded-poster.jpg" });
});

test("reports legacy video conversion gaps with page and block context", () => {
  const check = (data: unknown, message: RegExp) => assert.throws(
    () => normalizeLegacyPreviewPages([legacyPage("/video", [{ id: "video-1", block: "hero-video", data }])]),
    message,
  );

  check({}, /\/video block "hero-video" \(video-1\).*requires exactly one media asset/);
  check({ media: [{ url: "https://cdn.example.test/hero.jpg" }] }, /\/video block "hero-video" \(video-1\).*media\[0\].*supported video/);
  check({ media: ["/first.mp4", "/second.mp4"] }, /\/video block "hero-video" \(video-1\).*2 media assets.*exactly one/);
  check({ media: ["/hero.mp4"], poster: ["/one.jpg", "/two.jpg"] }, /\/video block "hero-video" \(video-1\).*2 poster assets.*exactly one/);
});

test("preserves legacy form anchors, keeps case-sensitive IDs, and rejects collisions", () => {
  const pages = normalizeLegacyPreviewPages([legacyPage("/private-events", [
    { id: "contact", block: "contactForm", data: { form_id: "form-1", html_id: "private-events-form" } },
    { id: "form", block: "form", data: { form_id: "form-2", html_id: "Private-events-form" } },
  ])]);

  assert.equal(pages[0].blocks[0].fields.html_id, "private-events-form");
  assert.equal(pages[0].blocks[1].fields.html_id, "Private-events-form");

  const check = (htmlIds: unknown[], message: RegExp) => assert.throws(
    () => normalizeLegacyPreviewPages([legacyPage("/private-events", htmlIds.map((html_id, index) => ({
      id: `form-${index}`,
      block: "form",
      data: { form_id: `form-${index}`, html_id },
    })))]),
    message,
  );

  check(["private-events-form", "private-events-form"], /\/private-events.*duplicate HTML ID "private-events-form"/);
  check(["private events"], /\/private-events block "contact-form" \(form-0\).*without whitespace/);
  check([false], /\/private-events block "contact-form" \(form-0\).*invalid html_id/);
  check(["main-content"], /\/private-events block "contact-form" \(form-0\).*reserved HTML ID "main-content"/);
});

test("converts a Garden-style home, menu, gallery, and contact without copying menu data", () => {
  const menu = fixtureSiteContent.menus[0];
  const staleMenu = { id: "other-menu", categories: [] };
  const entry = { block: "menu", data: { menu_id: menu.id, menu: staleMenu } };
  const rawPages = [
    legacyPage("/", [
      { id: "hero", block: "hero", data: { full_width: "1", bg_media_id: [12, "13"], logo_media_id: [14] } },
      { id: "home-menu", ...entry },
    ]),
    legacyPage("/menu", [{ id: "menu", ...entry }]),
    legacyPage("/gallery", [
      { id: "photos", block: "gallery", data: { title: "Restaurant gallery", media_ids: [{ id: 13 }, 12] } },
    ]),
    legacyPage("/contact", [
      { id: "contact", block: "contactForm", data: { form_id: "contact-form-id", title: "Contact" } },
    ]),
  ];
  const first = { url: "/room.jpg", alt: "Dining room" };
  const second = { url: "/patio.jpg", alt: "Patio" };
  const logo = { url: "/logo.png", alt: "Restaurant logo" };
  const media = new Map([["12", first], ["13", second], ["14", logo]]);

  assert.deepEqual(collectLegacyPageMediaIds(rawPages), ["12", "13", "14"]);
  const pages = normalizeLegacyPreviewPages(rawPages, media).map(normalizePage);
  attachMenusToBlocks(pages, [menu]);
  assert.deepEqual(pages.map((page) => [page.pathname, page.blocks.map((block) => block.id)]), [
    ["/", ["hero", "home-menu"]], ["/menu", ["menu"]], ["/gallery", ["photos"]], ["/contact", ["contact"]],
  ]);
  assert.equal(pages[0].blocks[0].variant, "full-bleed-image");
  assert.deepEqual(pages[0].blocks[0].fields.image, [first, second]);
  assert.equal(pages[0].blocks[0].fields.logo, logo);
  for (const block of [pages[0].blocks[1], pages[1].blocks[0]]) {
    assert.deepEqual(block.fields, { menu_id: menu.id });
    assert.equal(block.menu, menu);
  }
  assert.deepEqual(pages[2].blocks[0].fields, {
    heading: "Restaurant gallery", columns: "3", image_fit: "cover", photo_view: "lightbox",
    images: [
      { image: second, imageAlt: "Patio", caption: "" },
      { image: first, imageAlt: "Dining room", caption: "" },
    ],
  });
  assert.equal(pages[3].blocks[0].fields.form_id, "contact-form-id");
});

test("keeps a Circle-style promotional grid uncropped and retains its column count", () => {
  const pages = normalizeLegacyPreviewPages([legacyPage("/", [{
    id: "posters", block: "imageGrid", data: { max_columns: 2, media_ids: [{ url: "/special.png", alt: "Weekly specials" }] },
  }])]);
  assert.deepEqual(pages[0].blocks[0].fields, {
    heading: "", columns: "2", image_fit: "contain",
    images: [{ image: { url: "/special.png", alt: "Weekly specials" }, imageAlt: "Weekly specials", caption: "" }],
  });
  assert.equal(Object.hasOwn(pages[0].blocks[0].fields, "photo_view"), false);
});

test("keeps existing nightly specials in page order without adding a currency or requiring a menu", () => {
  const pages = normalizeLegacyPreviewPages([legacyPage("/weekly-specials", [
    { id: "first", block: "simpleMenuItem", data: { title: " Ricotta gnocchi ", price: "25", description: "With sage and brown butter" } },
    { id: "second", block: "nonnopinos:simple_menu_item", data: { title: "Grilled trout", price: "Market price", description: "<p>With <em>lemon</em></p>" } },
  ])]).map(normalizePage);
  assert.deepEqual(pages[0].blocks, [
    { id: "first", type: "menu-special", fields: { title: " Ricotta gnocchi ", price: "25", description: "With sage and brown butter" }, variant: null },
    { id: "second", type: "menu-special", fields: { title: "Grilled trout", price: "Market price", description: "<p>With <em>lemon</em></p>" }, variant: null },
  ]);
});

test("maps Nonnopinos home features in place with resolved images and safe links", () => {
  const rawPages = [legacyPage("/", [
    { id: "before", block: "textEditor", data: { content: "Before" } },
    {
      id: "home-feature",
      block: "nonnopinos:home_feature",
      data: {
        title: "At the table",
        subtitle: "Dinner & drinks <tonight>",
        box_1_text: "Weekly specials",
        box_1_image: [41],
        box_1_url: "/weekly-specials",
        box_2_text: "Private dining",
        box_2_image: [42],
        box_2_url: "file:///private/customer-records/private-menu.pdf",
        box_3_text: "Handmade pasta",
        box_3_image: [43],
      },
    },
    { id: "after", block: "imageGrid", data: { media_ids: [] } },
  ])];
  const firstImage = { id: 41, url: "https://images.example.test/weekly-specials.jpg", alt: "Weekly specials" };
  const secondImage = { id: 42, url: "https://images.example.test/private-dining.jpg", alt: "Private dining room" };
  const thirdImage = { id: 43, url: "https://images.example.test/handmade-pasta.jpg", alt: "Handmade pasta" };
  const media = new Map([["41", firstImage], ["42", secondImage], ["43", thirdImage]]);

  assert.deepEqual(collectLegacyPageMediaIds(rawPages).sort(), ["41", "42", "43"]);
  const [page] = normalizeLegacyPreviewPages(rawPages, media);

  assert.deepEqual(page.blocks.map(({ type }) => type), ["rich-text", "card-grid", "image", "image-gallery"]);
  assert.deepEqual(page.blocks.map(({ id }) => id).filter((id) => id === "before" || id === "after"), ["before", "after"]);

  const feature = page.blocks[1];
  assert.equal(feature.fields.eyebrow, "Dig In");
  assert.equal(feature.fields.heading, "At the table");
  assert.equal(feature.fields.intro, "Dinner &amp; drinks &lt;tonight&gt;");
  const cards = feature.fields.cards as Array<Record<string, unknown>>;
  assert.equal(cards.length, 2);
  assert.equal(cards[0].title, "Weekly specials");
  assert.deepEqual(cards[0].image, firstImage);
  assert.equal(cards[0].imageAlt, "Weekly specials");
  assert.equal(cards[0].link_url, "/weekly-specials/");
  assert.equal(cards[1].title, "Private dining");
  assert.deepEqual(cards[1].image, secondImage);
  assert.equal(cards[1].imageAlt, "Private dining room");
  assert.equal(cards[1].link_url, "");

  assert.equal(page.blocks[2].type, "image");
  assert.deepEqual(page.blocks[2].fields.image, thirdImage);
  assert.equal(page.blocks[2].fields.imageAlt, "Handmade pasta");
  assert.equal(page.blocks[2].fields.caption, "Handmade pasta");
  assert.doesNotMatch(JSON.stringify(page), /file:\/\/|customer-records|private-menu/);
});

test("reports legacy conversion gaps with page, block, and field context", () => {
  const check = (block: string, data: unknown, message: RegExp) =>
    assert.throws(() => normalizeLegacyPreviewPages([legacyPage("/specials", [{ id: "b1", block, data }])]), message);

  check("gallery", { media_ids: [{ url: "/first.jpg" }, "42"] }, /\/specials block "gallery" \(b1\).*media_ids\[1\].*media 42/);
  check("hero", { bg_media_id: "javascript:invalid" }, /\/specials block "hero" \(b1\).*bg_media_id\[0\]/);
  check("hero", { slides: [{ link: "/order" }] }, /\/specials block "hero" \(b1\).*unsupported legacy slides format/);
  check("imageGrid", { max_columns: 6 }, /\/specials block "imageGrid" \(b1\).*max_columns/);
  check("menu", { menu: { id: "ignored" } }, /\/specials block "menu" \(b1\).*menu_id/);
  check("simpleMenuItem", { price: 21 }, /\/specials block "simpleMenuItem" \(b1\).*no dish title/);
});

test("fails on unsupported legacy block types instead of silently dropping content", () => {
  assert.throws(
    () => normalizeLegacyPreviewPages([{
      id: "page-1", title: "Home", slug: "/", pathname: "/", blocks: [{ id: "block-1", block: "custom_old_block", data: {} }],
    }]),
    /Home|unsupported block "custom_old_block"/,
  );
});

test("legacy preview is API-only and cannot build indexable output", () => {
  assert.equal(assertLegacyPreviewConfiguration("api", "legacy-preview", false), true);
  assert.equal(assertLegacyPreviewConfiguration("api", " legacy-preview ", false), true);
  assert.equal(assertLegacyPreviewConfiguration("api", undefined, true), false);
  assert.throws(() => assertLegacyPreviewConfiguration("fixture", "legacy-preview", false), /requires BACKSTAGE_SOURCE="api"/);
  assert.throws(() => assertLegacyPreviewConfiguration("api", " legacy-preview ", true), /cannot be indexable/);
  assert.throws(() => assertLegacyPreviewConfiguration("api", "unknown", false), /Unsupported BACKSTAGE_PAGE_MODE/);
});
