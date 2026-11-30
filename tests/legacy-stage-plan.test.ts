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
  definitions: loadBlockManifests().filter(({ slug }) => ["rich-text", "contact-form"].includes(slug))
    .map(({ slug, ...manifest }) => ({
      ...manifest, slug, account_id: accountId, id: slug === "rich-text" ? richTextId : formDefinitionId,
    })),
});

const cli = (value: unknown) => spawnSync(process.execPath, [
  "--import", "tsx", fileURLToPath(new URL("../scripts/legacy-preflight.ts", import.meta.url)), "--stage-plan", "-",
], { encoding: "utf8", input: JSON.stringify(value) });

test("binds installed editor UUIDs, preserving page and block order, raw values and references", () => {
  const { plan } = buildLegacyStagePlan(fixture());
  assert.deepEqual(plan, {
    version: 1, websiteId, accountId, cutoverVerified: false, unchangedEmptyPaths: ["/empty"],
    updates: [{
      pathname: "/contact",
      arguments: { account_id: accountId, page_id: pageId, blocks: { blocks: [
        { id: "existing-intro", type: richTextId, data: { body: "<p>Private staging text</p>" } },
        { id: "existing-form", type: formDefinitionId, data: { heading: "Ask us", body: "", form_id: formId, html_id: "contact-form" } },
      ] } },
    }],
  });
  const result = cli(fixture());
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), plan);
});

test("refuses mixed websites, invalid IDs and definitions exported from another account", () => {
  const value = fixture();
  assert.throws(() => buildLegacyStagePlan({ ...value, website: { ...value.website, id: uuid(99) } }), /selected staging website/);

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
