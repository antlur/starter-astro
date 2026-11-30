import { normalizeFormDefinition } from "./forms";
import { isLegacyJsonFieldName, isLegacyJsonText, legacyJsonFieldTypes } from "./legacy-json-form";

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const key = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,255}$/.test(value);

// Only browser controls that the current Backstage definition can express.
const savedTypes = new Map([
  ["text", "text"], ["textarea", "textarea"], ["email", "email"], ["tel", "phone"],
  ["date", "date"], ["time", "time"], ["file", "file"],
]);
const reservedNames = new Set([
  "_method", "_token", "g-recaptcha-response", "action", "dataset",
  "addEventListener", "querySelector", "querySelectorAll", "reset",
]);
const legacyFieldKeys = new Set(["fieldId", "name", "type", "required", "constraints"]);
const safeSelectValues = (value: unknown): string[] | null => {
  if (!Array.isArray(value) || value.length === 0) return null;

  const values: string[] = [];
  for (const option of value) {
    if (!record(option) || Object.keys(option).some((attribute) => attribute !== "label" && attribute !== "value")) {
      return null;
    }
    if (option.label !== option.value || !isLegacyJsonText(option.value)) return null;
    values.push(option.value);
  }

  return new Set(values).size === values.length ? values : null;
};

export function buildLegacyFormPlan(input: unknown) {
  if (!record(input) || !key(input.formId) || !record(input.definition)
    || !Array.isArray(input.legacyFields) || input.legacyFields.length === 0) {
    throw new Error("Expected one formId, a saved definition, and a nonempty ordered legacyFields list.");
  }
  if (input.submissionFormat != null && input.submissionFormat !== "json") {
    throw new Error("Unsupported legacy form submission format.");
  }

  const { formId, legacyFields } = input;
  const jsonSubmission = input.submissionFormat === "json";
  const definition = record(input.definition.data) ? input.definition.data : input.definition;
  if (definition.id !== formId || !Array.isArray(definition.fields) || definition.fields.length === 0) {
    throw new Error("The saved form definition must match the selected formId and contain fields.");
  }

  const ids = definition.fields.map((field) => record(field) && key(field.id) ? field.id : "");
  if (ids.includes("") || new Set(ids).size !== ids.length) {
    throw new Error("The saved definition requires distinct field IDs for explicit pairing.");
  }

  const current = (() => {
    try {
      // Neither the live action nor reCAPTCHA settings belong in a local plan.
      return normalizeFormDefinition({ id: formId, title: "Form rehearsal", action: "/__form-rehearsal", fields: definition.fields }, formId);
    } catch {
      throw new Error("The saved definition cannot be rendered by the current Headless form normalizer.");
    }
  })();
  const fieldById = new Map(current.fields.map((field, order) => [field.id, { ...field, order }]));
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const report = {
    formId,
    changes: [] as { fieldId: string; attributes: string[] }[],
    issues: [] as { code: string; fieldId?: string }[],
    cutoverVerified: false as const,
  };

  const fields = legacyFields.flatMap((legacy, order) => {
    if (!record(legacy) || !key(legacy.fieldId)) {
      report.issues.push({ code: "invalid-pairing" });
      return [];
    }

    const { fieldId, name, type, required, constraints } = legacy;
    const issue = (code: string) => report.issues.push({ code, fieldId });
    const target = fieldById.get(fieldId);
    if (!target) {
      issue("unknown-target-field");
      return [];
    }
    if (usedIds.has(fieldId)) {
      issue("duplicate-pairing");
      return [];
    }
    usedIds.add(fieldId);

    const problemCount = report.issues.length;
    if (Object.keys(legacy).some((attribute) => !legacyFieldKeys.has(attribute)
      && !(jsonSubmission && type === "select" && attribute === "options"))
      || (constraints !== undefined && (!Array.isArray(constraints) || constraints.length > 0))) {
      issue("unsupported-constraints");
    }
    if (typeof name !== "string" || (jsonSubmission ? !isLegacyJsonFieldName(name) : !key(name) || reservedNames.has(name))) {
      issue("invalid-submit-name");
    } else if (usedNames.has(name)) {
      issue("duplicate-submit-name");
    } else {
      usedNames.add(name);
    }
    if (typeof required !== "boolean") issue("invalid-required-flag");

    const control = typeof type === "string" ? type : "";
    const isJsonSelect = jsonSubmission && control === "select";
    const savedType = isJsonSelect ? "dropdown" : savedTypes.get(control);
    const compatible = jsonSubmission
      ? legacyJsonFieldTypes.has(control) && legacyJsonFieldTypes.has(target.type)
        && (isJsonSelect ? target.type === "select" : target.type !== "select" && target.options.length === 0)
      : savedTypes.has(target.type) && target.options.length === 0;
    if (!savedType || !compatible) {
      issue("unsupported-field-type");
    }
    let options: string[] | undefined;
    if (isJsonSelect) {
      const legacyOptions = safeSelectValues(legacy.options);
      const currentOptions = safeSelectValues(target.options);
      if (!legacyOptions || !currentOptions) {
        issue("unsupported-select-options");
      } else if (legacyOptions.length !== currentOptions.length
        || legacyOptions.some((value, index) => value !== currentOptions[index])) {
        issue("select-options-mismatch");
      } else {
        options = legacyOptions;
      }
    }
    if ((type === "file") !== (target.type === "file")) issue("file-type-mismatch");
    if (report.issues.length !== problemCount || !savedType || typeof name !== "string" || typeof required !== "boolean") return [];

    const attributes = [
      ...(target.name !== name ? ["name"] : []),
      ...(target.type !== type ? ["type"] : []),
      ...(target.required !== required ? ["required"] : []),
      ...(target.order !== order ? ["order"] : []),
    ];
    if (attributes.length) report.changes.push({ fieldId, attributes });

    return [{
      id: fieldId,
      name,
      label: target.label,
      type: savedType,
      required,
      order,
      ...(options ? { options } : {}),
    }];
  });

  for (const fieldId of ids) {
    if (!usedIds.has(fieldId)) report.issues.push({ code: "unpaired-target-field", fieldId });
  }

  return {
    report,
    plan: report.issues.length ? null : {
      version: 1,
      formId,
      enctype: jsonSubmission ? "application/json"
        : fields.some((field) => field.type === "file") ? "multipart/form-data" : "application/x-www-form-urlencoded",
      ...(jsonSubmission ? { submissionFormat: "json" as const } : {}),
      fields,
      changes: report.changes,
      cutoverVerified: false,
    } as const,
  };
}
