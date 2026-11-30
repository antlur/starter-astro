import assert from "node:assert/strict";
import test from "node:test";
import { buildLegacyMigrationPlan } from "../src/lib/backstage/legacy-migration-plan";
import { normalizeLegacyPreviewPages } from "../src/lib/backstage/legacy-page-preview";
import { normalizeOpenTableRestaurantId, openTableReservationUrl } from "../src/lib/open-table";
import { primaryHeadingIndex } from "../src/lib/page-headings";

test("builds OpenTable-controlled frame and external booking URLs from a numeric ID", () => {
  assert.deepEqual([
    normalizeOpenTableRestaurantId(12345),
    normalizeOpenTableRestaurantId(" 12345 "),
  ], ["12345", "12345"]);

  for (const iframe of [true, false]) {
    const url = new URL(openTableReservationUrl(" 12345 ", iframe)!);
    assert.equal(url.origin, "https://www.opentable.com");
    assert.equal(url.pathname, "/widget/reservation/mural");
    assert.equal(url.searchParams.get("restaurantIds"), "12345");
    assert.equal(url.searchParams.get("isIframe"), String(iframe));
    assert.equal(url.searchParams.get("isNewTab"), "true");
  }

  for (const value of ["", "0", "000123", "+123", "-123", "1.1", "1&domain=evil.test", "https://evil.test/widget", 0, 1.5, Infinity, {}, [], null]) {
    assert.equal(openTableReservationUrl(value, true), null);
  }
});

test("maps a saved reservations widget to the shared block without passing through other fields", () => {
  const page = (rid: unknown) => ({
    id: "reservations", title: "Reservations", slug: "reservations", pathname: "/reservations",
    blocks: [{ id: "legacy-widget", block: "opentable-widget", data: { rid, src: "https://evil.test/widget" } }],
  });
  const [converted] = normalizeLegacyPreviewPages([page("12345")]);
  assert.deepEqual(converted.blocks, [
    { id: "legacy-widget", type: "open-table-reservations", fields: { rid: "12345" } },
  ]);
  assert.equal(primaryHeadingIndex(converted.blocks as Parameters<typeof primaryHeadingIndex>[0]), 0);
  assert.throws(() => normalizeLegacyPreviewPages([page("bad")]), /\/reservations.*legacy-widget.*numeric OpenTable restaurant ID/);
});

const editablePage = (blocks: unknown[]) => ({
  id: "reservations", website_id: "site-1", pathname: "/reservations", layout_id: null, blocks: { blocks },
});

test("converts an editable OpenTable widget to the exact shared block and redacts invalid source data", () => {
  const result = buildLegacyMigrationPlan([editablePage([{
    id: "legacy-widget", type: "opentable-widget", data: { rid: " 12345 " },
  }])]);

  assert.deepEqual(result.report.issues, []);
  assert.deepEqual(result.plan?.pages[0]?.blocks, [{
    id: "legacy-widget",
    type: "open-table-reservations",
    registryIdentity: "starter-astro:open-table-reservations@1",
    data: { rid: "12345" },
  }]);

  const rejected = buildLegacyMigrationPlan([editablePage([{
    id: "legacy-widget", type: "opentable-widget",
    data: { rid: "https://evil.test/widget?rid=12345", src: "https://evil.test/script.js" },
  }])]);
  assert.equal(rejected.plan, null);
  assert.ok(rejected.report.issues.some(({ field }) => field === "rid"));
  assert.ok(rejected.report.issues.some(({ code, field }) => code === "unmapped-field" && field === "src"));
  assert.doesNotMatch(JSON.stringify(rejected), /evil\.test|12345/);
});
