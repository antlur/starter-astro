import { isLegacyEnabled, legacyBlockContract } from "./legacy-page-preview";

type RecordValue = Record<string, unknown>;
type IssueCode = "assigned-layout" | "unsupported-block" | "unmapped-field" | "multiple-media" | "unsupported-configuration"
  | "invalid-value" | "invalid-anchor" | "invalid-staged-reference" | "missing-staged-page" | "nonempty-staged-page";

export interface MappingIssue {
  code: IssueCode;
  pathname: string;
  blockId?: string;
  blockType?: string;
  field?: string;
}

const record = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

export const inspectEditableLegacyPages = (value: unknown) => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Expected a nonempty editable page array from Backstage MCP get-pages-tool.");
  }

  const issues: MappingIssue[] = [];
  const targets = new Map<string, number>();
  const pageIds = new Set<string>();
  const pathnames = new Set<string>();
  let websiteId = "";
  let blockCount = 0;

  const pages = value.map((page, index) => {
    if (!record(page) || !nonempty(page.id) || !nonempty(page.website_id)
      || !nonempty(page.pathname) || !page.pathname.startsWith("/")
      || (page.layout_id !== null && !nonempty(page.layout_id))
      || !record(page.blocks) || !Array.isArray(page.blocks.blocks)) {
      throw new Error(`Page ${index + 1} is not in the editable Backstage MCP shape. Do not use the rendered public pages endpoint.`);
    }

    if (websiteId && page.website_id !== websiteId) throw new Error("Export pages for exactly one website.");
    if (pageIds.has(page.id)) throw new Error("The export contains a duplicate page ID.");
    websiteId = page.website_id;
    pageIds.add(page.id);

    const pathname = page.pathname;
    const routeKey = pathname.replace(/\/+$/, "") || "/";
    if (pathnames.has(routeKey)) throw new Error("The export contains a duplicate pathname.");
    pathnames.add(routeKey);
    if (page.layout_id !== null || nonempty(page.template)) issues.push({ code: "assigned-layout", pathname });

    const blockIds = new Set<string>();
    // Report mapping coverage only; resolving field values and relationships needs a rehearsal.
    const blocks = page.blocks.blocks.map((block, blockIndex) => {
      if (!record(block) || !(nonempty(block.id) || Number.isSafeInteger(block.id)) || !nonempty(block.type)
        || !(record(block.data) || (Array.isArray(block.data) && block.data.length === 0))) {
        throw new Error(`Page ${index + 1}, block ${blockIndex + 1} is not an editable block with type and data.`);
      }

      blockCount++;
      const id = String(block.id);
      if (blockIds.has(id)) throw new Error(`Page ${index + 1} contains a duplicate block ID.`);
      blockIds.add(id);
      const data = record(block.data) ? block.data : {};
      const editorialBlock = {
        id, type: block.type, data, tunes: block.tunes,
        unknownKeys: Object.keys(block).filter((key) => !["id", "type", "data", "tunes"].includes(key)),
      };
      const context = { pathname, blockId: id, blockType: block.type };
      const contract = legacyBlockContract(block.type);
      if (!contract) {
        issues.push({ code: "unsupported-block", ...context });
        return editorialBlock;
      }

      const configurationIssues = Object.entries(contract.validateFields ?? {})
        .flatMap(([field, accepts]) => accepts(data[field], data) ? [] : [field]);
      if (contract.requiredEnabled && !isLegacyEnabled(data[contract.requiredEnabled])) {
        configurationIssues.push(contract.requiredEnabled);
      }
      for (const field of configurationIssues) issues.push({ code: "unsupported-configuration", ...context, field });
      if (configurationIssues.length === 0) targets.set(contract.target, (targets.get(contract.target) ?? 0) + 1);
      for (const [field, fieldValue] of Object.entries(data)) {
        if (!contract.fields.includes(field)) {
          issues.push({ code: "unmapped-field", ...context, field });
        } else if (contract.singleMedia?.includes(field) && Array.isArray(fieldValue) && fieldValue.length > 1) {
          issues.push({ code: "multiple-media", ...context, field });
        }
      }
      return editorialBlock;
    });
    return { id: page.id, pathname, blocks };
  });

  return {
    websiteId,
    pages,
    report: {
      scope: "editable-block-mapping-only",
      pageCount: pageIds.size,
      blockCount,
      targets: Object.fromEntries([...targets].sort(([a], [b]) => a.localeCompare(b))),
      issues,
      cutoverVerified: false,
    },
  } as const;
};

export const legacyPreflight = (value: unknown) => inspectEditableLegacyPages(value).report;
