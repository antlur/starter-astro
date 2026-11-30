import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildLegacyFormPlan } from "../src/lib/backstage/legacy-form-plan";

const validInput = () => ({
  formId: "legacy-contact",
  request_id: "mcp-request-metadata-secret",
  definition: {
    data: {
      id: "legacy-contact",
      title: "Private form title",
      action: "https://production.example.test/forms/private-token",
      fields: [
        { id: "contact-name", name: null, label: "Your name", type: "text", required: false },
        { id: "contact-email", name: null, label: "Email address", type: "email", required: false },
        { id: "resume", name: null, label: "Resume", type: "file", required: false },
      ],
    },
    meta: { request_id: "mcp-wrapper-metadata-secret" },
  },
  legacyFields: [
    { fieldId: "resume", name: "resume_upload", type: "file", required: true },
    { fieldId: "contact-name", name: "contact_full_name", type: "text", required: false },
    { fieldId: "contact-email", name: "reply_to", type: "email", required: false },
  ],
});

test("legacy form plans preserve explicit pairing, submit names, order, required flags, and file fields", () => {
  const result = buildLegacyFormPlan(validInput());

  assert.deepEqual(result.report, {
    formId: "legacy-contact",
    changes: [
      { fieldId: "resume", attributes: ["name", "required", "order"] },
      { fieldId: "contact-name", attributes: ["name", "order"] },
      { fieldId: "contact-email", attributes: ["name", "order"] },
    ],
    issues: [],
    cutoverVerified: false,
  });
  assert.deepEqual(result.plan, {
    version: 1,
    formId: "legacy-contact",
    enctype: "multipart/form-data",
    fields: [
      { id: "resume", name: "resume_upload", label: "Resume", type: "file", required: true, order: 0 },
      { id: "contact-name", name: "contact_full_name", label: "Your name", type: "text", required: false, order: 1 },
      { id: "contact-email", name: "reply_to", label: "Email address", type: "email", required: false, order: 2 },
    ],
    changes: result.report.changes,
    cutoverVerified: false,
  });

  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /mcp-(?:request|wrapper)-metadata-secret|Private form title|production\.example\.test|private-token/);
});

test("ambiguous pairings and unsupported fields block plans without echoing submitted metadata", () => {
  const ambiguous = validInput();
  ambiguous.legacyFields[1] = {
    fieldId: "resume",
    name: "private_duplicate_name",
    type: "file",
    required: false,
  };
  const ambiguousResult = buildLegacyFormPlan(ambiguous);

  assert.equal(ambiguousResult.plan, null);
  assert.ok(ambiguousResult.report.issues.some((issue) => issue.code === "duplicate-pairing"));
  assert.ok(ambiguousResult.report.issues.some((issue) => issue.code === "unpaired-target-field"));
  assert.doesNotMatch(JSON.stringify(ambiguousResult), /private_duplicate_name|Private form title|private-token/);

  const unsupportedResult = buildLegacyFormPlan({
    formId: "legacy-choice",
    definition: {
      id: "legacy-choice",
      title: "Choice title secret",
      action: "https://production.example.test/choice-secret",
      fields: [{
        id: "choice-field",
        name: null,
        label: "Private choice label",
        type: "select",
        required: false,
        options: [{ label: "Private option secret", value: "private-choice-value" }],
      }],
    },
    legacyFields: [{
      fieldId: "choice-field",
      name: "private_choice_submit_name",
      type: "select",
      required: false,
      constraints: ["pattern=private-constraint-secret"],
    }],
  });

  assert.equal(unsupportedResult.plan, null);
  assert.ok(unsupportedResult.report.issues.some((issue) => issue.code === "unsupported-field-type"));
  assert.ok(unsupportedResult.report.issues.some((issue) => issue.code === "unsupported-constraints"));
  assert.doesNotMatch(
    JSON.stringify(unsupportedResult),
    /Choice title secret|choice-secret|Private choice label|Private option secret|private-choice-value|private_choice_submit_name|private-constraint-secret/,
  );
});

test("the form-plan CLI emits no staged payload when submit names are ambiguous", () => {
  const input = validInput();
  input.legacyFields[1].name = input.legacyFields[0].name;
  const script = fileURLToPath(new URL("../scripts/legacy-preflight.ts", import.meta.url));
  const result = spawnSync(process.execPath, ["--import", "tsx", script, "--form-plan", "-"], {
    encoding: "utf8",
    input: JSON.stringify(input),
  });

  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /duplicate-submit-name/);
  assert.doesNotMatch(result.stderr, /resume_upload|production\.example\.test|Private form title/);
});

const jsonInput = () => ({
  formId: "holiday-fixture",
  submissionFormat: "json",
  definition: {
    id: "holiday-fixture",
    fields: [
      { id: "phone", label: "Phone", type: "phone", required: false },
      { id: "option", label: "Pickup", type: "dropdown", required: true, options: ["Warm", "Chilled"] },
    ],
  },
  legacyFields: [
    {
      fieldId: "option", name: "Pickup option. Yes or no?", type: "select", required: false,
      options: [{ label: "Warm", value: "Warm" }, { label: "Chilled", value: "Chilled" }],
    },
    { fieldId: "phone", name: "Phone #", type: "tel", required: true },
  ],
});

test("legacy JSON plans preserve exact names and single-select choices with explicit pairing", () => {
  const { plan, report } = buildLegacyFormPlan(jsonInput());
  assert.deepEqual(report.issues, []);
  assert.equal(plan?.submissionFormat, "json");
  assert.equal(plan?.enctype, "application/json");
  assert.deepEqual(plan?.fields, [
    { id: "option", name: "Pickup option. Yes or no?", label: "Pickup", type: "dropdown", required: false, order: 0, options: ["Warm", "Chilled"] },
    { id: "phone", name: "Phone #", label: "Phone", type: "phone", required: true, order: 1 },
  ]);
  assert.equal(plan?.cutoverVerified, false);
});

test("legacy JSON plans reject ambiguous names, custom choice contracts, and uploads", () => {
  for (const name of ["action", "constructor", "g-recaptcha-response", "Phone []", " A space ", "Phone\nHelp"]) {
    const input = jsonInput();
    input.legacyFields[1].name = name;
    const { plan, report } = buildLegacyFormPlan(input);
    assert.equal(plan, null);
    assert.ok(report.issues.some(({ code }) => code === "invalid-submit-name"));
  }
  const duplicate = jsonInput();
  duplicate.legacyFields[1].name = duplicate.legacyFields[0].name;
  assert.ok(buildLegacyFormPlan(duplicate).report.issues.some(({ code }) => code === "duplicate-submit-name"));
  for (const options of [
    [{ label: "Private selection", value: "mismatch" }], [{ label: "", value: "" }],
    [{ label: "Chilled", value: "Chilled" }, { label: "Warm", value: "Warm" }],
    [{ label: "Warm", value: "Warm", disabled: true }],
  ]) {
    const input = jsonInput();
    input.legacyFields[0].options = options;
    const { plan, report } = buildLegacyFormPlan(input);
    assert.equal(plan, null);
    assert.ok(report.issues.some(({ code }) => ["unsupported-select-options", "select-options-mismatch"].includes(code)));
    assert.doesNotMatch(JSON.stringify(report), /Private selection|"mismatch"|Chilled/);
  }
  assert.equal(buildLegacyFormPlan({ ...validInput(), submissionFormat: "json" }).plan, null);
  assert.throws(() => buildLegacyFormPlan({ ...jsonInput(), submissionFormat: "unknown" }), /Unsupported legacy form submission format/);
});
