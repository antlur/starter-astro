const reservedNames = new Set([
  "_method", "_token", "g-recaptcha-response", "__proto__", "constructor", "prototype",
  "action", "method", "dataset", "elements", "target", "encoding", "enctype",
  "addeventlistener", "queryselector", "queryselectorall", "reset", "submit", "requestsubmit",
]);

export const legacyJsonFieldTypes: ReadonlySet<string> = new Set([
  "text", "email", "tel", "date", "time", "textarea", "select",
]);

export const isLegacyJsonText = (input: unknown): input is string =>
  typeof input === "string" && input === input.trim()
  && /^[A-Za-z0-9 _.,'?!#()/-]{1,255}$/.test(input) && /[A-Za-z0-9]/.test(input);

export const isLegacyJsonFieldName = (input: unknown): input is string =>
  isLegacyJsonText(input) && !reservedNames.has(input.toLowerCase());
