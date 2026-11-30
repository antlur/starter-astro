import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildLegacyMigrationPlan } from "../src/lib/backstage/legacy-migration-plan";

const page = (id: string, pathname: string, blocks: unknown[]) => ({
  id,
  website_id: "site-1",
  pathname,
  layout_id: null,
  blocks: { blocks },
});

const block = (id: string, type: string, data: Record<string, unknown>, extra = {}) => ({ id, type, data, ...extra });

const mapped = (plan: NonNullable<ReturnType<typeof buildLegacyMigrationPlan>["plan"]>, id: string) =>
  plan.pages.flatMap(({ blocks }) => blocks).find((candidate) => candidate.id === id)!;

const rejected = (value: unknown) => {
  const result = buildLegacyMigrationPlan(value);
  assert.equal(result.plan, null);
  assert.ok(result.report.issues.length > 0);
  return result;
};

const runPlanCli = (value: unknown) => spawnSync(process.execPath, [
  "--import", "tsx", fileURLToPath(new URL("../scripts/legacy-preflight.ts", import.meta.url)), "--plan", "-",
], { encoding: "utf8", input: JSON.stringify(value) });

test("builds editable block mappings with raw media IDs and known legacy defaults", () => {
  const result = buildLegacyMigrationPlan([
    page("home", "/", [
      block("hero-wide", "hero", {
        content: "<p>Welcome</p>", bg_media_id: [101, "102"], logo_media_id: [103], full_width: true, stretched: false,
      }, { tunes: { FullWidthTune: { fullWidth: false } } }),
      block("hero-standard", "hero", { content: "Standard", bg_media_id: null, logo_media_id: [] }),
      block("gallery", "gallery", { title: "Gallery", max_columns: 4, media_ids: [201, "202"] }),
      block("image-grid", "imageGrid", { title: "Posters", media_ids: [301], stretched: false }),
      block("text", "textEditor", { content: "<p>Details</p>" }),
      block("form-with-anchor", "form", {
        title: "Contact", subtitle: "Get in touch", form_id: "form-1", html_id: "contact-form",
      }),
      block("form-without-anchor", "contactForm", { form_id: "form-2", stretched: false }),
    ]),
  ]);

  assert.deepEqual(result.report.issues, []);
  assert.equal(result.plan?.version, 1);
  assert.equal(result.plan?.websiteId, "site-1");
  assert.equal(result.plan?.cutoverVerified, false);
  assert.deepEqual(result.plan?.pages.map(({ id, pathname }) => ({ id, pathname })), [{ id: "home", pathname: "/" }]);

  assert.equal(mapped(result.plan!, "hero-wide").registryIdentity, "starter-astro:hero@1");
  assert.deepEqual(mapped(result.plan!, "hero-wide").data, {
    variant: "full-bleed-image", imageRotation: "automatic", heading: "", body: "<p>Welcome</p>", image: [101, "102"], logo: 103,
  });
  assert.deepEqual(mapped(result.plan!, "hero-standard").data, {
    heading: "", body: "Standard", image: [], logo: null,
  });

  const gallery = mapped(result.plan!, "gallery");
  assert.equal(gallery.registryIdentity, "starter-astro:image-gallery@1");
  assert.equal(gallery.data.heading, "Gallery");
  assert.equal(gallery.data.columns, "4");
  assert.equal(gallery.data.image_fit, "cover");
  assert.equal(gallery.data.photo_view, "lightbox");
  assert.deepEqual((gallery.data.images as Array<{ image: unknown }>).map(({ image }) => image), [201, "202"]);

  const imageGrid = mapped(result.plan!, "image-grid");
  assert.equal(imageGrid.data.columns, "3");
  assert.equal(imageGrid.data.image_fit, "contain");
  assert.equal(Object.hasOwn(imageGrid.data, "stretched"), false);
  assert.equal(Object.hasOwn(imageGrid.data, "photo_view"), false);
  assert.deepEqual((imageGrid.data.images as Array<{ image: unknown }>).map(({ image }) => image), [301]);

  assert.deepEqual(mapped(result.plan!, "text").data, { body: "<p>Details</p>" });
  assert.deepEqual(mapped(result.plan!, "form-with-anchor").data, {
    heading: "Contact", body: "Get in touch", form_id: "form-1", html_id: "contact-form",
  });
  assert.equal(mapped(result.plan!, "form-without-anchor").data.form_id, "form-2");
  assert.equal(Object.hasOwn(mapped(result.plan!, "form-without-anchor").data, "html_id"), false);
  assert.equal(Object.hasOwn(mapped(result.plan!, "form-without-anchor").data, "stretched"), false);

  const cli = runPlanCli([page("cli-home", "/", [block("hero", "hero", { content: "CLI" })])]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).pages[0].blocks[0].registryIdentity, "starter-astro:hero@1");
});

test("accepts disabled width tunes without a width field and rejects active or unrelated tunes", () => {
  for (const [id, data] of [
    ["hero-absent", { content: "Disabled" }],
    ["hero-null", { content: "Disabled", full_width: null }],
  ] as const) {
    const result = buildLegacyMigrationPlan([page("home", "/", [
      block(id, "hero", data, { tunes: { FullWidthTune: { fullWidth: false } } }),
    ])]);
    assert.deepEqual(result.report.issues, []);
    assert.deepEqual(mapped(result.plan!, id).data, {
      heading: "", body: "Disabled", image: [], logo: null,
    });
  }

  const active = rejected([page("home", "/", [
    block("active", "hero", { content: "Active" }, { tunes: { FullWidthTune: { fullWidth: true } } }),
  ])]);
  assert.ok(active.report.issues.some(({ field }) => field === "tunes"));

  for (const tunes of [
    { FullWidthTune: { fullWidth: "false" } },
    { FullWidthTune: { fullWidth: false, extra: true } },
    { OtherTune: { fullWidth: false } },
  ]) {
    const result = rejected([page("home", "/", [
      block("invalid-tune", "hero", { content: "Invalid", full_width: true }, { tunes }),
    ])]);
    assert.ok(result.report.issues.some(({ field }) => field === "tunes"));
  }
});

test("preserves shared selected menus as editable references in their original page order", () => {
  const menuId = "12345678-90AB-4abc-acbd-123456789012";
  const result = buildLegacyMigrationPlan([
    page("home", "/", [
      block("hero", "hero", { content: "Welcome" }),
      block("home-menu", "menu", { menu_id: menuId }),
    ]),
    page("menus", "/menu", [block("page-menu", "menu", { menu_id: menuId })]),
  ]);
  assert.deepEqual(result.report.issues, []);
  assert.deepEqual(result.plan?.pages.map(({ pathname, blocks }) => [pathname, blocks.map(({ id }) => id)]), [
    ["/", ["hero", "home-menu"]], ["/menu", ["page-menu"]],
  ]);
  for (const id of ["home-menu", "page-menu"]) {
    assert.deepEqual(mapped(result.plan!, id), {
      id, type: "menu", registryIdentity: "starter-astro:menu@1", data: { menu_id: menuId },
    });
  }
});

test("rejects missing, malformed, or rendered menu selections without leaking source values", () => {
  for (const menuId of [undefined, "", " menu-1 ", "../private-selection", 42, ["menu-1", "menu-2"], { id: "menu-1" }]) {
    const result = rejected([page("menu", "/menu", [block("old-menu", "menu", { menu_id: menuId })])]);
    assert.deepEqual(result.report.issues, [{
      code: "invalid-value", pathname: "/menu", blockId: "old-menu", blockType: "menu", field: "menu_id",
    }]);
    assert.doesNotMatch(JSON.stringify(result), /private-selection|menu-1|menu-2/);
  }
  const rendered = rejected([page("menu", "/menu", [block("old-menu", "menu", {
    menu_id: "menu-1", menu: { id: "menu-2", title: "Unrelated menu" },
  })])]);
  assert.ok(rendered.report.issues.some(({ field }) => field === "menu"));
  assert.doesNotMatch(JSON.stringify(rendered), /Unrelated menu|menu-1|menu-2/);
});

test("converts a full press archive and a standalone hosted signup without carrying embed HTML", () => {
  const result = buildLegacyMigrationPlan([
    page("press", "/press", [block("archive", "press", { title: "In the Press", show_all_articles: true })]),
    page("club", "/email-club", [
      block("intro", "textEditor", { content: "<p>Join our newsletter.</p>" }),
      block("signup", "html", {
        html: '<iframe src="https://secure.campaigner.com/CSB/Public/Form.aspx?fid=123456" title="Join &amp; save" style="height:450px"></iframe>',
      }),
    ]),
  ]);

  assert.deepEqual(result.report.issues, []);
  assert.deepEqual(result.plan?.pages, [
    { id: "press", pathname: "/press", blocks: [
      { id: "archive", type: "press-archive", registryIdentity: "starter-astro:press-archive@1", data: { heading: "In the Press" } },
    ] },
    { id: "club", pathname: "/email-club", blocks: [
      { id: "intro", type: "rich-text", registryIdentity: "starter-astro:rich-text@1", data: { body: "<p>Join our newsletter.</p>" } },
      { id: "signup", type: "newsletter-signup", registryIdentity: "starter-astro:newsletter-signup@1",
        data: { campaigner_form_id: "123456", title: "Join & save" } },
    ] },
  ]);
});

test("reports curated press and unsupported email club markup without exposing source values", () => {
  const result = rejected([
    page("press", "/press", [
      block("curated", "press", { title: "Private press heading", show_all_articles: false }),
      block("missing", "press", {}),
    ]),
    page("club", "/email-club", [block("mixed", "html", {
      html: '<p>Private embed content</p><iframe src="https://secure.campaigner.com/CSB/Public/Form.aspx?fid=123456"></iframe>',
    })]),
  ]);
  assert.deepEqual(result.report.issues, [
    { code: "unsupported-configuration", pathname: "/press", blockId: "curated", blockType: "press", field: "show_all_articles" },
    { code: "unsupported-configuration", pathname: "/press", blockId: "missing", blockType: "press", field: "show_all_articles" },
    { code: "unsupported-configuration", pathname: "/email-club", blockId: "mixed", blockType: "html", field: "html" },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /Private|123456/);
});

test("converts a full-width hero, homepage feature and nightly specials into editable blocks", () => {
  const result = buildLegacyMigrationPlan([
    page("home", "/", [
      block("hero", "hero", { bg_media_id: "10", logo_media_id: 11, full_width: true, stretched: true }),
      block("feature", "nonnopinos:home_feature", {
        title: "At the table", subtitle: "Dinner & drinks <tonight>",
        box_1_text: "Nightly Specials", box_1_image: "21", box_1_url: "/weekly-specials",
        box_2_text: "Catering", box_2_image: 22, box_2_url: "",
        box_3_text: "Our dining room", box_3_image: [23],
      }),
      block("after", "textEditor", { content: "<p>Visit us.</p>" }),
    ]),
    page("specials", "/weekly-specials", [
      block("first", "simpleMenuItem", { title: "Pasta ", description: "<p>Roasted tomatoes</p>", price: "25" }),
      block("second", "nonnopinos:simple_menu_item", { title: "Trout", description: "Lemon sauce", price: "29.50" }),
    ]),
  ]);

  assert.deepEqual(result.report.issues, []);
  const plan = result.plan!;
  assert.deepEqual(plan.pages.map(({ pathname, blocks }) => [pathname, blocks.map(({ id }) => id)]), [
    ["/", ["hero", "feature", "feature:photo", "after"]], ["/weekly-specials", ["first", "second"]],
  ]);
  assert.deepEqual(mapped(plan, "hero").data, {
    variant: "full-bleed-image", heading: "", body: "", image: ["10"], logo: 11,
  });
  assert.deepEqual(mapped(plan, "feature"), {
    id: "feature", type: "card-grid", registryIdentity: "starter-astro:card-grid@1",
    data: {
      eyebrow: "Dig In", heading: "At the table", intro: "Dinner &amp; drinks &lt;tonight&gt;",
      cards: [
        { title: "Nightly Specials", image: "21", imageAlt: "", link_label: "Nightly Specials", link_url: "/weekly-specials/" },
        { title: "Catering", image: 22, imageAlt: "", link_label: "Catering", link_url: "" },
      ],
    },
  });
  assert.deepEqual(mapped(plan, "feature:photo"), {
    id: "feature:photo", type: "image", registryIdentity: "starter-astro:image@1",
    data: { image: 23, imageAlt: "", caption: "Our dining room" },
  });
  assert.deepEqual(plan.pages[1].blocks.map(({ registryIdentity, data }) => [registryIdentity, data]), [
    ["starter-astro:menu-special@1", { title: "Pasta ", description: "<p>Roasted tomatoes</p>", price: "25" }],
    ["starter-astro:menu-special@1", { title: "Trout", description: "Lemon sauce", price: "29.50" }],
  ]);
});

test("maps raw video hero media and poster IDs without changing the block or its order", () => {
  const result = buildLegacyMigrationPlan([page("home", "/", [
    block("video", "hero-video", { media: ["121"], poster: [122] }),
    block("copy", "textEditor", { content: "<p>Visit us.</p>" }),
    block("poster-optional", "hero-video", { media: 123, poster: [] }),
  ])]);
  assert.deepEqual(result.report.issues, []);
  assert.deepEqual(result.plan?.pages[0].blocks.map(({ id }) => id), ["video", "copy", "poster-optional"]);
  assert.deepEqual(mapped(result.plan!, "video"), {
    id: "video", type: "video-hero", registryIdentity: "starter-astro:video-hero@1",
    data: { eyebrow: "", heading: "", body: "", video: "121", poster: 122 },
  });
  assert.deepEqual(mapped(result.plan!, "poster-optional").data, { eyebrow: "", heading: "", body: "", video: 123, poster: null });
});

test("blocks missing, ambiguous, or rendered video hero assets without logging their values", () => {
  for (const [field, data, code] of [
    ["media", {}, "invalid-value"],
    ["media", { media: [] }, "invalid-value"],
    ["media", { media: [0] }, "invalid-value"],
    ["media", { media: [1, 2] }, "multiple-media"],
    ["media", { media: [{ id: 1, url: "https://private.invalid/video.mp4" }] }, "invalid-value"],
    ["poster", { media: 1, poster: [2, 3] }, "multiple-media"],
    ["poster", { media: 1, poster: "https://private.invalid/poster.jpg" }, "invalid-value"],
  ] as const) {
    const result = rejected([page("home", "/", [block("video", "hero-video", data)])]);
    assert.deepEqual(result.report.issues, [{ pathname: "/", blockId: "video", blockType: "hero-video", code, field }]);
    assert.doesNotMatch(JSON.stringify(result), /private\.invalid/);
  }
});

test("reports unpublishable home feature links, fields and derived IDs instead of dropping content", () => {
  const unsafeLink = rejected([page("home", "/", [block("feature", "nonnopinos:home_feature", {
    box_2_text: "Catering", box_2_url: "file:///private/local-catering-menu.pdf",
  })])]);
  assert.deepEqual(unsafeLink.report.issues.map(({ code, field }) => [code, field]), [["unsupported-configuration", "box_2_url"]]);
  assert.doesNotMatch(JSON.stringify(unsafeLink), /local-catering-menu|Catering/);

  const invalidFields = rejected([page("home", "/", [
    block("hero", "hero", { stretched: true, full_width: false }),
  ])]);
  assert.deepEqual(invalidFields.report.issues.map(({ code, field }) => [code, field]), [["unsupported-configuration", "stretched"]]);

  const malformed = rejected([page("home", "/", [
    block("feature", "nonnopinos:home_feature", {
      box_1_image: 4, box_2_text: "Catering", box_2_image: "../private", box_3_text: "Dining room",
    }),
    block("special", "simpleMenuItem", { title: " ", price: 25 }),
  ])]);
  assert.deepEqual(malformed.report.issues.map(({ field }) => field), ["box_2_image", "box_1_text", "box_3_image", "price", "title"]);
  assert.doesNotMatch(JSON.stringify(malformed), /Catering|Dining room|\/private|25/);

  const collision = rejected([page("home", "/", [
    block("feature", "nonnopinos:home_feature", { box_3_image: 6 }),
    block("feature:photo", "textEditor", { content: "Already exists" }),
  ])]);
  assert.deepEqual(collision.report.issues.map(({ code, field }) => [code, field]), [["unsupported-configuration", "box_3_image"]]);
});

test("reports structural mapping gaps before conversion and redacts source values", () => {
  const privateValue = "private-customer-content-9f31";
  const result = rejected([page("home", "/", [
    block("hero", "hero", {
      content: privateValue,
      private_field: privateValue,
    }),
    block("widget", "legacy:unsupported-widget", { embed: privateValue }),
  ])]);

  assert.ok(result.report.issues.some((issue) => issue.pathname === "/" && issue.blockId === "hero" && issue.field === "private_field"));
  assert.ok(result.report.issues.some((issue) => issue.pathname === "/" && issue.blockType === "legacy:unsupported-widget"));
  assert.doesNotMatch(JSON.stringify(result), /private-customer-content-9f31/);

  const renderedMedia = [page("home", "/", [
    block("hero", "hero", {
      content: "Private caption",
      bg_media_id: [{ id: 77, url: `https://media.invalid/${privateValue}.jpg` }],
    }),
  ])];
  const mediaResult = rejected(renderedMedia);
  assert.ok(mediaResult.report.issues.some((issue) => issue.pathname === "/" && issue.blockId === "hero" && issue.field === "bg_media_id"));
  assert.doesNotMatch(JSON.stringify(mediaResult), /Private caption|private-customer-content-9f31|media\.invalid|77/);

  const blockedCli = runPlanCli(renderedMedia);
  assert.equal(blockedCli.status, 2, blockedCli.stderr);
  assert.equal(blockedCli.stdout, "");
  assert.doesNotMatch(blockedCli.stderr, /private-customer-content-9f31|media\.invalid/);
});

test("rejects active or malformed legacy stretch flags", () => {
  for (const type of ["hero", "imageGrid", "contactForm"]) {
    for (const stretched of [true, "false", 0]) {
      const result = rejected([page("home", "/", [block("stretch", type, { stretched })])]);
      assert.deepEqual(result.report.issues, [{
        code: "unsupported-configuration", pathname: "/", blockId: "stretch", blockType: type, field: "stretched",
      }]);
    }
  }
});

test("rejects duplicate block IDs and paths, unsafe or duplicate anchors, and unknown tunes", () => {
  assert.throws(() => buildLegacyMigrationPlan([page("home", "/", [
    block("duplicate", "textEditor", { content: "One" }),
    block("duplicate", "textEditor", { content: "Two" }),
  ])]));

  assert.throws(() => buildLegacyMigrationPlan([
    page("home", "/", []),
    page("another-home", "/", []),
  ]));

  const badAnchor = rejected([page("contact", "/contact", [
    block("form", "form", { form_id: "form-1", html_id: "not a valid anchor" }),
  ])]);
  assert.deepEqual(badAnchor.report.issues, [{ code: "invalid-anchor", pathname: "/contact", field: "html_id" }]);

  const duplicateAnchors = rejected([page("contact", "/contact", [
    block("form-1", "form", { form_id: "form-1", html_id: "contact-form" }),
    block("form-2", "contactForm", { form_id: "form-2", html_id: "contact-form" }),
  ])]);
  assert.deepEqual(duplicateAnchors.report.issues, [{ code: "invalid-anchor", pathname: "/contact", field: "html_id" }]);

  const unknownTune = rejected([page("home", "/", [
    block("hero", "hero", { content: "Safe" }, { tunes: { PrivateTune: { value: "private-tune-value" } } }),
  ])]);
  assert.ok(unknownTune.report.issues.some((issue) => issue.blockId === "hero"));
  assert.doesNotMatch(JSON.stringify(unknownTune), /private-tune-value/);
});
