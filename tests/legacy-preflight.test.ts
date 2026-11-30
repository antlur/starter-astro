import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { legacyPreflight } from "../src/lib/backstage/legacy-preflight";

const page = (pathname: string, blocks: unknown[], overrides = {}) => ({
  id: pathname, website_id: "site-1", pathname, layout_id: null, blocks: { blocks }, ...overrides,
});

test("reports all editable block mapping gaps without echoing stored content", () => {
  const report = legacyPreflight([
    page("/", [
      { id: "hero", type: "hero", data: { bg_media_id: [4, 6], logo_media_id: [7, 8], custom_color: "not for the report" } },
      { id: "widget", type: "old-widget", data: { embed: "private input" } },
    ]),
    page("/specials", [
      { id: "first", type: "simpleMenuItem", data: { title: "private item", price: "private price" } },
      { id: "second", type: "nonnopinos:simple_menu_item", data: { title: "another item", custom: true } },
    ], { layout_id: "existing-layout" }),
  ]);

  assert.equal(report.pageCount, 2);
  assert.equal(report.blockCount, 4);
  assert.equal(report.cutoverVerified, false);
  assert.deepEqual(report.targets, { hero: 1, "menu-special": 2 });
  assert.deepEqual(report.issues, [
    { code: "multiple-media", pathname: "/", blockId: "hero", blockType: "hero", field: "logo_media_id" },
    { code: "unmapped-field", pathname: "/", blockId: "hero", blockType: "hero", field: "custom_color" },
    { code: "unsupported-block", pathname: "/", blockId: "widget", blockType: "old-widget" },
    { code: "assigned-layout", pathname: "/specials" },
    { code: "unmapped-field", pathname: "/specials", blockId: "second", blockType: "nonnopinos:simple_menu_item", field: "custom" },
  ]);
  assert.doesNotMatch(JSON.stringify(report), /private|not for the report|existing-layout/);
});

test("recognizes home-feature links and flags unsafe URLs without exposing them", () => {
  const unsafeUrl = "file:///private/customer-records/private-menu.pdf";
  const report = legacyPreflight([
    page("/", [{
      id: "valid-feature",
      type: "nonnopinos:home_feature",
      data: { title: "At the table", box_1_text: "Weekly specials", box_1_url: "/weekly-specials" },
    }]),
    page("/private-dining", [{
      id: "unsafe-feature",
      type: "nonnopinos:home_feature",
      data: { box_2_text: "Private dining", box_2_url: unsafeUrl },
    }]),
  ]);

  assert.deepEqual(report.targets, { "card-grid": 1 });
  assert.deepEqual(report.issues, [{
    code: "unsupported-configuration",
    pathname: "/private-dining",
    blockId: "unsafe-feature",
    blockType: "nonnopinos:home_feature",
    field: "box_2_url",
  }]);
  assert.equal(report.cutoverVerified, false);
  assert.doesNotMatch(JSON.stringify(report), /file:\/\/|customer-records|private-menu/);
});

test("reports named layout templates and does not treat object prototypes as renderer mappings", () => {
  const report = legacyPreflight([page("/events", [
    { id: "events", type: "__proto__", data: [] },
  ], { template: "site-landing" })]);
  assert.deepEqual(report.issues.map(({ code }) => code), ["assigned-layout", "unsupported-block"]);
});

test("recognizes a full press archive but flags curated content rather than broadening publication", () => {
  const report = legacyPreflight([page("/press", [
    { id: "all", type: "press", data: { title: "Press", show_all_articles: true } },
    { id: "selected", type: "press", data: { show_all_articles: false } },
  ])]);
  assert.deepEqual(report.issues, [{
    code: "unsupported-configuration", pathname: "/press", blockId: "selected", blockType: "press", field: "show_all_articles",
  }]);
});

test("accepts matching hosted newsletter embeds but flags other stored HTML without echoing it", () => {
  const report = legacyPreflight([page("/email-club", [
    { id: "signup", type: "html", data: { html: '<iframe src="https://secure.campaigner.com/CSB/Public/Form.aspx?fid=1234"></iframe>' } },
    { id: "arbitrary", type: "html", data: { html: "<section>private content</section>" } },
  ])]);
  assert.deepEqual(report.targets, { "newsletter-signup": 1 });
  assert.deepEqual(report.issues, [{
    code: "unsupported-configuration", pathname: "/email-club", blockId: "arbitrary", blockType: "html", field: "html",
  }]);
  assert.doesNotMatch(JSON.stringify(report), /private content|fid=1234/);
});

test("rejects rendered rather than editable shapes, ambiguous sites, and duplicate pages", () => {
  assert.throws(() => legacyPreflight([]), /editable page array/);
  assert.throws(() => legacyPreflight([{ id: "home", pathname: "/", blocks: [] }]), /rendered public pages endpoint/);
  assert.throws(() => legacyPreflight([page("/", [{ id: "hero", type: "hero", fields: {} }])]), /editable block/);
  assert.throws(() => legacyPreflight([page("/", []), page("/a", [], { website_id: "site-2" })]), /exactly one website/);
  assert.throws(() => legacyPreflight([page("/", []), page("/", [])]), /duplicate page ID/);
});

test("local preflight CLI reports issues with a distinct failure and never reports cutover verified", () => {
  const run = (input: string) => spawnSync(process.execPath, [
    "--import", "tsx", fileURLToPath(new URL("../scripts/legacy-preflight.ts", import.meta.url)), "-",
  ], { encoding: "utf8", input });
  const clean = run(JSON.stringify([page("/", [{ id: "hero", type: "hero", data: { bg_media_id: [1] } }])]));
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(JSON.parse(clean.stdout).cutoverVerified, false);

  const unresolved = run(JSON.stringify([page("/email", [{ id: "embed", type: "html", data: { html: "unknown" } }])]));
  assert.equal(unresolved.status, 2, unresolved.stderr);
  assert.equal(JSON.parse(unresolved.stdout).issues[0].code, "unsupported-configuration");
  assert.doesNotMatch(unresolved.stdout, /unknown/);

  const malformed = run("{PRIVATE_TEXT");
  assert.equal(malformed.status, 1);
  assert.equal(malformed.stdout, "");
  assert.doesNotMatch(malformed.stderr, /PRIVATE_TEXT/);
});
