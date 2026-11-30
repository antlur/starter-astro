import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadBlockManifests } from "../src/lib/backstage/block-manifests";
import { buildLegacyStagePlan } from "../src/lib/backstage/legacy-stage-plan";

const uuid = (sequence: number) => `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`;
const accountId = uuid(1);
const websiteId = uuid(2);
const pageId = uuid(3);
const emptyPageId = uuid(4);
const richTextId = uuid(5);
const formDefinitionId = uuid(6);
const formId = uuid(7);
const stagedFormId = uuid(8);
const originalMenuId = uuid(9);
const stagedMenuId = uuid(10);
const definitionsFor = (ids: Record<string, string>) => loadBlockManifests()
  .filter(({ slug }) => Object.hasOwn(ids, slug))
  .map((manifest) => ({ ...manifest, account_id: accountId, id: ids[manifest.slug] }));

const fixture = () => ({
  website: { id: websiteId, account: { id: accountId } },
  pages: [
    {
      id: pageId, website_id: websiteId, pathname: "/contact", layout_id: null,
      blocks: { blocks: [
        { id: "existing-intro", type: "textEditor", data: { content: "<p>Private staging text</p>" } },
        { id: "existing-form", type: "form", data: { title: "Ask us", form_id: formId, html_id: "contact-form" } },
      ] },
    },
    { id: emptyPageId, website_id: websiteId, pathname: "/empty", layout_id: null, blocks: { blocks: [] } },
  ],
  definitions: definitionsFor({ "rich-text": richTextId, "contact-form": formDefinitionId }),
  references: {
    account_id: accountId, website_id: websiteId,
    forms: { [formId]: { id: stagedFormId, account_id: accountId } },
  },
});

const withMediaAndMenu = () => {
  const value = fixture();
  return {
    ...value,
    definitions: [...value.definitions, ...definitionsFor({
      hero: uuid(11), "image-gallery": uuid(12), "video-hero": uuid(13), menu: uuid(14),
    })],
    pages: [{
      ...value.pages[0],
      blocks: { blocks: [...value.pages[0].blocks.blocks,
        { id: "hero", type: "hero", data: { bg_media_id: [31, "32"], logo_media_id: 33 } },
        { id: "gallery", type: "gallery", data: { title: "Patio", media_ids: [32, 31] } },
        { id: "video", type: "hero-video", data: { media: 34, poster: 32 } },
        { id: "menu", type: "menu", data: { menu_id: originalMenuId } },
      ] },
    }, value.pages[1]],
    references: {
      ...value.references,
      media: {
        31: { id: 310, mime_type: "image/jpeg" },
        32: { id: 320, mime_type: "image/webp" },
        33: { id: 33, mime_type: "image/png" },
        34: { id: 340, mime_type: "video/mp4" },
      },
      menus: { [originalMenuId]: { id: stagedMenuId, account_id: accountId, published_at: "2024-01-01T00:00:00Z" } },
    },
  };
};

const cli = (value: unknown) => spawnSync(process.execPath, [
  "--import", "tsx", fileURLToPath(new URL("../scripts/legacy-preflight.ts", import.meta.url)), "--stage-plan", "-",
], { encoding: "utf8", input: JSON.stringify(value) });

test("binds installed editor UUIDs and selected staging form, preserving page and block order", () => {
  const { plan } = buildLegacyStagePlan(fixture());
  assert.deepEqual(plan, {
    version: 1, websiteId, accountId, cutoverVerified: false, unchangedEmptyPaths: ["/empty"],
    updates: [{
      pathname: "/contact",
      arguments: { account_id: accountId, page_id: pageId, blocks: { blocks: [
        { id: "existing-intro", type: richTextId, data: { body: "<p>Private staging text</p>" } },
        { id: "existing-form", type: formDefinitionId, data: { heading: "Ask us", body: "", form_id: stagedFormId, html_id: "contact-form" } },
      ] } },
    }],
  });
  const result = cli(fixture());
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), plan);
});

test("maps ordered media lists, nested images, video, and a published menu without changing other fields", () => {
  const value = withMediaAndMenu();
  const { report, plan } = buildLegacyStagePlan(value);
  assert.deepEqual(report.issues, []);
  assert.ok(plan);
  const [, , hero, gallery, video, menu] = plan.updates[0].arguments.blocks.blocks;
  assert.deepEqual(hero.data.image, [310, 320]);
  assert.equal(hero.data.logo, 33);
  assert.equal(gallery.data.heading, "Patio");
  assert.deepEqual(gallery.data.images, [
    { image: 320, imageAlt: "", caption: "" }, { image: 310, imageAlt: "", caption: "" },
  ]);
  assert.deepEqual(video.data, { eyebrow: "", heading: "", body: "", video: 340, poster: 320 });
  assert.deepEqual(menu.data, { menu_id: stagedMenuId });
  assert.deepEqual(value.pages[0].blocks.blocks[2].data, { bg_media_id: [31, "32"], logo_media_id: 33 });
});

test("fails closed for missing, foreign, draft, and mismatched staging references", () => {
  const value = withMediaAndMenu();
  assert.throws(() => buildLegacyStagePlan({
    ...value, references: { ...value.references, website_id: uuid(99) },
  }), /selected staging account and website/);
  assert.equal(buildLegacyStagePlan({ ...value, references: undefined }).plan, null);

  value.references.forms[formId].account_id = uuid(99);
  Reflect.deleteProperty(value.references.media, "31");
  value.references.media[34].mime_type = "image/jpeg";
  value.references.menus[originalMenuId].published_at = "";
  const { report, plan } = buildLegacyStagePlan(value);
  assert.equal(plan, null);
  assert.deepEqual(report.issues.map(({ code, pathname, blockId, field }) => [code, pathname, blockId, field]), [
    ["invalid-staged-reference", "/contact", "existing-form", "form_id"],
    ["invalid-staged-reference", "/contact", "hero", "image[0]"],
    ["invalid-staged-reference", "/contact", "gallery", "images[1].image"],
    ["invalid-staged-reference", "/contact", "video", "video"],
    ["invalid-staged-reference", "/contact", "menu", "menu_id"],
  ]);
  const result = cli(value);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /invalid-staged-reference/);
  assert.doesNotMatch(result.stderr, new RegExp(`Private staging text|Ask us|${formId}|${stagedFormId}|${stagedMenuId}`));
});

test("a text-only conversion does not require a reference export", () => {
  const value = fixture();
  value.pages[0].blocks.blocks.pop();
  const { plan } = buildLegacyStagePlan({ ...value, references: undefined });
  assert.equal(plan?.updates[0].arguments.blocks.blocks.length, 1);
});

const separateSource = () => {
  const current = fixture();
  const source = current.pages.map((page, index) => ({ ...page, website_id: uuid(51), id: uuid(52 + index) }));
  return {
    ...current,
    sourcePages: source,
    pages: current.pages.map((page) => ({ ...page, title: "Staged title", blocks: { blocks: [] } })),
  };
};

test("plans into exact empty target paths without needing legacy data stored on the target", () => {
  const input = separateSource();
  input.pages.push({ ...input.pages[0], id: uuid(54), pathname: "/unrelated" });
  const { report, plan } = buildLegacyStagePlan(input);
  assert.deepEqual(report.issues, []);
  assert.deepEqual(plan, buildLegacyStagePlan(fixture()).plan);
  assert.equal(plan?.updates[0].arguments.page_id, input.pages[0].id);
  assert.notEqual(plan?.updates[0].arguments.page_id, input.sourcePages[0].id);
  assert.equal(Object.hasOwn(plan?.updates[0].arguments ?? {}, "title"), false);
  const result = cli(input);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), plan);
});

test("refuses occupied, missing, or mixed-scope staging pages without partial updates", () => {
  const shell = separateSource();
  const input = { ...shell, pages: [
    { ...shell.pages[0], blocks: fixture().pages[0].blocks },
    { ...shell.pages[1], pathname: "/Empty" },
  ] };
  const { report, plan } = buildLegacyStagePlan(input);
  assert.equal(plan, null);
  assert.deepEqual(report.issues, [
    { code: "nonempty-staged-page", pathname: "/contact" },
    { code: "missing-staged-page", pathname: "/empty" },
  ]);
  const result = cli(input);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.doesNotMatch(result.stderr, /Private staging text|Ask us/);

  const mismatched = separateSource();
  mismatched.pages[0].id = mismatched.sourcePages[0].id;
  assert.throws(() => buildLegacyStagePlan(mismatched), /distinct page IDs/);
  assert.throws(() => buildLegacyStagePlan({ ...input, sourcePages: fixture().pages }), /different website/);
});

test("refuses mixed websites, invalid IDs and definitions exported from another account", () => {
  const value = fixture();
  assert.throws(() => buildLegacyStagePlan({
    ...value, website: { ...value.website, id: uuid(99) },
    references: { ...value.references, website_id: uuid(99) },
  }), /selected staging website/);

  value.pages[0].id = "source-page";
  assert.throws(() => buildLegacyStagePlan(value), /valid IDs/);
  value.pages[0].id = pageId;

  const wrongAccount = fixture();
  wrongAccount.definitions[0].account_id = uuid(99);
  assert.throws(() => buildLegacyStagePlan(wrongAccount), /selected staging account/);
  const wrongId = fixture();
  wrongId.definitions[0].id = "portable-slug";
  assert.throws(() => buildLegacyStagePlan(wrongId), /have an ID/);
});

test("requires unique installed definitions with intact identity and compatible schema", () => {
  const value = fixture();
  assert.throws(() => buildLegacyStagePlan({ ...value, definitions: [] }), /Starter definition/);
  assert.throws(() => buildLegacyStagePlan({ ...value, definitions: [...value.definitions, value.definitions[0]] }), /ambiguous/);
  const unrelated = fixture();
  unrelated.definitions[0].registry_identity = "unrelated:example@1";
  assert.throws(() => buildLegacyStagePlan(unrelated), /Starter definition/);
  const stale = fixture();
  const form = stale.definitions.find(({ slug }) => slug === "contact-form")!;
  form.schema.fields = form.schema.fields.filter(({ slug }) => slug !== "html_id");
  const result = cli(stale);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /do not match the Starter manifests/);
  assert.doesNotMatch(result.stderr, /Private staging text|contact-form"|Ask us/);
});

test("conversion gaps produce a redacted report and no partial updates", () => {
  const value = fixture();
  value.pages[0].blocks.blocks[0].type = "unsupported";
  const result = cli(value);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /unsupported-block/);
  assert.doesNotMatch(result.stderr, /Private staging text|Ask us/);
});
