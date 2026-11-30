import { readFileSync } from "node:fs";
import { legacyPreflight } from "../src/lib/backstage/legacy-preflight";

const [input, ...extra] = process.argv.slice(2);
if (!input || extra.length) {
  console.error("Usage: npm run --silent legacy:preflight -- <editable-export.json|->");
  process.exit(1);
}

let value: unknown;
try {
  value = JSON.parse(readFileSync(input === "-" ? 0 : input, "utf8"));
} catch {
  console.error("Cannot read the editable export as JSON.");
  process.exit(1);
}

try {
  const report = legacyPreflight(value);
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 2;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Cannot validate the editable export.");
  process.exitCode = 1;
}
