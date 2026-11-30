import type { Field } from "@antlur/backstage";
import { assertPageBlockDefinitions, type EditableBlockDefinition, type HeadlessPage } from "./content";
import { buildLegacyMigrationPlan } from "./legacy-migration-plan";
import { inspectEditableLegacyPages } from "./legacy-preflight";

type InstalledBlock = EditableBlockDefinition & { id: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

function remapReferences(
  data: Record<string, unknown>,
  fields: readonly Field[],
  references: Record<string, unknown>,
  accountId: string,
  now: number,
  invalid: (path: string) => void,
  prefix = "",
): Record<string, unknown> {
  const mapped = { ...data };
  for (const { slug, type, fields: children } of fields) {
    const value = data[slug];
    if (value == null || value === "") continue;
    const path = prefix + slug;

    if (type === "repeater" && Array.isArray(value) && children) {
      mapped[slug] = value.map((row, index) => isRecord(row)
        ? remapReferences(row, children, references, accountId, now, invalid, `${path}[${index}].`)
        : row);
      continue;
    }

    const kind = type === "menu_select" ? "menus" : type === "form_select" ? "forms"
      : type === "media" || type === "image" || type === "image_list" ? "media" : null;
    if (!kind) continue;
    const collection = references[kind];
    const remap = (source: unknown, fieldPath: string) => {
      const key = typeof source === "string" || typeof source === "number" ? String(source) : "";
      const target = key && isRecord(collection) && Object.hasOwn(collection, key) ? collection[key] : null;
      if (isRecord(target)) {
        if (kind === "media") {
          // The only generic Media field in the legacy conversion is the Video Hero video.
          const family = type === "media" ? "video/" : "image/";
          if (typeof target.id === "number" && Number.isSafeInteger(target.id) && target.id > 0
            && typeof target.mime_type === "string" && target.mime_type.startsWith(family)) return target.id;
        } else if (isUuid(target.id) && target.account_id === accountId
          && (kind !== "menus" || (typeof target.published_at === "string" && Date.parse(target.published_at) < now))) {
          return target.id;
        }
      }
      invalid(fieldPath);
      return source;
    };
    mapped[slug] = type === "image_list" && Array.isArray(value)
      ? value.map((id, index) => remap(id, `${path}[${index}]`))
      : remap(value, path);
  }
  return mapped;
}

/** Prepare arguments for the staging account. Never write to Backstage. */
export function buildLegacyStagePlan(input: unknown) {
  if (!isRecord(input) || !isRecord(input.website) || !isRecord(input.website.account)
    || !isUuid(input.website.id) || !isUuid(input.website.account.id) || !Array.isArray(input.definitions)) {
    throw new Error("Provide the staged website with its account ID, editable pages, and installed block definitions.");
  }

  const websiteId = input.website.id;
  const accountId = input.website.account.id;
  const references = input.references ?? {};
  if (!isRecord(references) || (input.references != null
    && (references.account_id !== accountId || references.website_id !== websiteId))) {
    throw new Error("The reference export must be scoped to the selected staging account and website.");
  }
  const separateSource = input.sourcePages !== undefined;
  const { report, plan } = buildLegacyMigrationPlan(separateSource ? input.sourcePages : input.pages);
  if (!plan) return { report, plan: null };
  let pages = plan.pages;
  if (separateSource) {
    if (!isUuid(plan.websiteId) || plan.websiteId === websiteId || pages.some(({ id }) => !isUuid(id))) {
      throw new Error("Provide an editable source export with valid IDs from a different website.");
    }

    const target = inspectEditableLegacyPages(input.pages);
    const sourceIds = new Set(pages.map(({ id }) => id));
    if (target.websiteId !== websiteId || target.pages.some(({ id }) => !isUuid(id) || sourceIds.has(id))) {
      throw new Error("Provide the editable target export with distinct page IDs from the selected staging website.");
    }

    const targetsByPath = new Map(target.pages.map((page) => [page.pathname, page]));
    pages = pages.flatMap((page) => {
      const staged = targetsByPath.get(page.pathname);
      if (staged && staged.blocks.length === 0) return [{ ...page, id: staged.id }];
      report.issues.push({ code: staged ? "nonempty-staged-page" : "missing-staged-page", pathname: page.pathname });
      return [];
    });
    if (report.issues.length) return { report, plan: null };
  } else if (plan.websiteId !== websiteId || pages.some(({ id }) => !isUuid(id))) {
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

  for (const { blocks } of pages) {
    for (const block of blocks) {
      if (installed.get(block.type)?.registry_identity !== block.registryIdentity) {
        throw new Error(`Install and verify the Starter definition for "${block.type}" before preparing page updates.`);
      }
    }
  }

  const drafts: HeadlessPage[] = pages.map(({ id, pathname, blocks }) => ({
    id, title: "", slug: pathname, pathname, is_home: pathname === "/", settings: null, layout: null,
    blocks: blocks.map(({ id: blockId, type, data }) => ({ id: blockId, type, fields: data })),
  }));
  try {
    assertPageBlockDefinitions(drafts, true, [...installed.values()]);
  } catch {
    // Do not print field values or untrusted schema details from the exports.
    throw new Error("The staged definitions or block values do not match the Starter manifests. Review them before preparing page updates.");
  }

  const now = Date.now();
  const updates = pages.filter(({ blocks }) => blocks.length > 0).map(({ id, pathname, blocks }) => ({
    pathname,
    arguments: {
      account_id: accountId,
      page_id: id,
      blocks: {
        blocks: blocks.map(({ id, type, data }) => {
          const definition = installed.get(type)!;
          const mapped = remapReferences(data, definition.schema?.fields ?? [], references, accountId, now, (field) => {
            report.issues.push({ code: "invalid-staged-reference", pathname, blockId: id, blockType: type, field });
          });
          return { id, type: definition.id, data: mapped };
        }),
      },
    },
  }));
  if (report.issues.length) return { report, plan: null };

  return {
    report,
    plan: {
      version: plan.version,
      websiteId,
      accountId,
      cutoverVerified: false,
      unchangedEmptyPaths: pages.filter(({ blocks }) => blocks.length === 0).map(({ pathname }) => pathname),
      updates,
    },
  };
}
