import { assertPageBlockDefinitions, type EditableBlockDefinition, type HeadlessPage } from "./content";
import { buildLegacyMigrationPlan } from "./legacy-migration-plan";

type InstalledBlock = EditableBlockDefinition & { id: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

/** Prepare arguments from a copy already in the staging account. Never write to Backstage. */
export function buildLegacyStagePlan(input: unknown) {
  if (!isRecord(input) || !isRecord(input.website) || !isRecord(input.website.account)
    || !isUuid(input.website.id) || !isUuid(input.website.account.id) || !Array.isArray(input.definitions)) {
    throw new Error("Provide the staged website with its account ID, editable pages, and installed block definitions.");
  }

  const websiteId = input.website.id;
  const accountId = input.website.account.id;
  const { report, plan } = buildLegacyMigrationPlan(input.pages);
  if (!plan) return { report, plan: null };
  if (plan.websiteId !== websiteId || plan.pages.some(({ id }) => !isUuid(id))) {
    throw new Error("The editable export must contain only pages with valid IDs from the selected staging website.");
  }

  const installed = new Map<string, InstalledBlock>();
  const ids = new Set<string>();
  const identities = new Set<string>();
  for (const definition of input.definitions) {
    if (!isRecord(definition) || definition.account_id !== accountId || !isUuid(definition.id)
      || typeof definition.slug !== "string" || !definition.slug
      || (definition.registry_identity != null && typeof definition.registry_identity !== "string")) {
      throw new Error("Every block definition must have an ID and belong to the selected staging account.");
    }

    const identity = definition.registry_identity;
    if (installed.has(definition.slug) || ids.has(definition.id) || (identity && identities.has(identity))) {
      throw new Error("The installed block definition export contains an ambiguous ID, slug, or registry identity.");
    }
    ids.add(definition.id);
    if (identity) identities.add(identity);
    installed.set(definition.slug, definition as InstalledBlock);
  }

  for (const { blocks } of plan.pages) {
    for (const block of blocks) {
      if (installed.get(block.type)?.registry_identity !== block.registryIdentity) {
        throw new Error(`Install and verify the Starter definition for "${block.type}" before preparing page updates.`);
      }
    }
  }

  const drafts: HeadlessPage[] = plan.pages.map(({ id, pathname, blocks }) => ({
    id, title: "", slug: pathname, pathname, is_home: pathname === "/", settings: null, layout: null,
    blocks: blocks.map(({ id: blockId, type, data }) => ({ id: blockId, type, fields: data })),
  }));
  try {
    assertPageBlockDefinitions(drafts, true, [...installed.values()]);
  } catch {
    // Do not print field values or untrusted schema details from the exports.
    throw new Error("The staged definitions or block values do not match the Starter manifests. Review them before preparing page updates.");
  }

  return {
    report,
    plan: {
      version: plan.version,
      websiteId,
      accountId,
      cutoverVerified: false,
      unchangedEmptyPaths: plan.pages.filter(({ blocks }) => blocks.length === 0).map(({ pathname }) => pathname),
      updates: plan.pages.filter(({ blocks }) => blocks.length > 0).map(({ id, pathname, blocks }) => ({
        pathname,
        arguments: {
          account_id: accountId,
          page_id: id,
          blocks: {
            blocks: blocks.map(({ id, type, data }) => ({ id, type: installed.get(type)!.id, data })),
          },
        },
      })),
    },
  };
}
