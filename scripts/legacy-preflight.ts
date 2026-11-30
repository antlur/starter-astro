import { readFileSync } from "node:fs";
import { buildLegacyFormPlan } from "../src/lib/backstage/legacy-form-plan";
import { buildLegacyMigrationPlan } from "../src/lib/backstage/legacy-migration-plan";
import { buildLegacyStagePlan } from "../src/lib/backstage/legacy-stage-plan";
import { legacyPreflight } from "../src/lib/backstage/legacy-preflight";

const args = process.argv.slice(2);
const planner = args[0] === "--plan" ? buildLegacyMigrationPlan
  : args[0] === "--stage-plan" ? buildLegacyStagePlan
    : args[0] === "--form-plan" ? buildLegacyFormPlan : undefined;
const [input, ...extra] = planner ? args.slice(1) : args;
if (!input || (input.startsWith("--")) || extra.length) {
  console.error("Usage: npm run --silent legacy:preflight -- [--plan|--stage-plan|--form-plan] <local-export.json|->");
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
  if (planner) {
    const { report, plan } = planner(value);
    if (plan) console.log(JSON.stringify(plan, null, 2));
    else {
      console.error(JSON.stringify(report, null, 2));
      process.exitCode = 2;
    }
  } else {
    const report = legacyPreflight(value);
    console.log(JSON.stringify(report, null, 2));
    if (report.issues.length) process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Cannot validate the editable export.");
  process.exitCode = 1;
}
