import assert from "node:assert/strict";
import test from "node:test";
import { campaignerFormUrl, readLegacyCampaignerSignup } from "../src/lib/campaigner-signup";
import { formSubmissionsEnabled } from "../src/lib/form-submissions";

const providerUrl = "https://secure.campaigner.com/CSB/Public/Form.aspx?fid=123456";
const iframe = (url = providerUrl) => `<iframe src="${url}"></iframe>`;

test("extracts only the ID and optional accessible title from the saved iframe", () => {
  const markup = `<iframe id="legacy" src="${providerUrl}" frameborder="0" height="420" width="100%" scrolling="no" style="margin-top:-50px">Please use a supported browser.</iframe>`;
  assert.deepEqual(readLegacyCampaignerSignup(markup), { id: "123456", title: "" });
  assert.deepEqual(readLegacyCampaignerSignup(` <iframe title=" Join &amp; save " src="${providerUrl}"></iframe> `), {
    id: "123456", title: "Join & save",
  });
});

test("does not interpret other elements, frame attributes, or provider URLs as signup embeds", () => {
  const unsupported = [
    "<p>Other content</p>",
    "Other content " + iframe(),
    iframe() + iframe(),
    iframe().replace("</iframe>", ""),
    iframe().replace("<iframe ", '<iframe srcdoc="Other content" '),
    iframe().replace("</iframe>", "<p>Nested content</p></iframe>"),
    iframe(providerUrl.replace("https:", "http:")),
    iframe(providerUrl.replace("secure.campaigner.com", "secure.campaigner.example.test")),
    iframe(providerUrl.replace("https://", "https://user@")),
    iframe(providerUrl.replace("Form.aspx", "Other.aspx")),
    iframe(providerUrl.replace("123456", "0")),
    iframe(providerUrl + "&amp;fid=7"),
    iframe(providerUrl + "&amp;other=7"),
    iframe(providerUrl + "#signup"),
  ];

  for (const markup of unsupported) assert.equal(readLegacyCampaignerSignup(markup), null, markup);
  assert.equal(campaignerFormUrl(" 123456 "), providerUrl);
  for (const badId of [123456, "", "01234", "123&extra=1", providerUrl, "1234567890123"]) {
    assert.equal(campaignerFormUrl(badId), null);
  }
});

test("form submission policy requires an explicit flag and disables all development and Legacy Preview submissions", () => {
  const env = { DEV: false, BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "true" };
  assert.equal(formSubmissionsEnabled(env), true);
  assert.equal(formSubmissionsEnabled({ ...env, DEV: true }), false);
  assert.equal(formSubmissionsEnabled({ ...env, BACKSTAGE_PAGE_MODE: " legacy-preview " }), false);
  assert.equal(formSubmissionsEnabled({ ...env, BACKSTAGE_FORM_SUBMISSIONS_ENABLED: "false" }), false);
  assert.equal(formSubmissionsEnabled({ DEV: false }), false);
});
