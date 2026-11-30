import { assertContactFormAnchors } from "../page-fragments";
import { loadBlockManifests } from "./block-manifests";
import { legacyBlockContract, legacyVideoHeroFields, mapLegacyEditorialFields, mapLegacyHomeFeature } from "./legacy-page-preview";
import { inspectEditableLegacyPages, type MappingIssue } from "./legacy-preflight";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isEmpty = (value: unknown): boolean =>
  value == null || ((Array.isArray(value) || isRecord(value)) && Object.keys(value).length === 0);

const isMediaId = (value: unknown): value is number | string =>
  typeof value === "number" ? Number.isSafeInteger(value) && value > 0
    : typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));

const convertibleTypes: ReadonlySet<string> = new Set([
  "hero", "hero-video", "textEditor", "imageGrid", "gallery", "form", "contactForm", "menu", "press", "html",
  "simpleMenuItem", "nonnopinos:simple_menu_item", "nonnopinos:home_feature", "opentable-widget",
]);
const textFields = [
  "title", "subtitle", "content", "form_id", "html_id", "description", "price", "box_1_text", "box_2_text", "box_3_text",
];
const widthValues = new Set<unknown>([true, false, 1, 0, "1", "0", "true", "false"]);
const isReferenceId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);

function acceptsTunes(type: string, data: Record<string, unknown>, tunes: unknown): boolean {
  if (isEmpty(tunes)) return true;

  // The legacy Hero consumes full_width from data, not the stale Editor.js tune.
  return type === "hero" && isRecord(tunes) && Object.keys(tunes).length === 1
    && isRecord(tunes.FullWidthTune) && Object.keys(tunes.FullWidthTune).length === 1
    && typeof tunes.FullWidthTune.fullWidth === "boolean"
    && (tunes.FullWidthTune.fullWidth === false || data.full_width != null);
}

export function buildLegacyMigrationPlan(source: unknown) {
  const { websiteId, pages, report: preflight } = inspectEditableLegacyPages(source);
  const report = { ...preflight, scope: "editable-block-conversion" as const };
  if (report.issues.length) return { report, plan: null };

  const manifests = new Map(loadBlockManifests().map((manifest) => [manifest.slug, manifest]));
  const plannedPages = pages.map(({ id, pathname, blocks }) => {
    const originalIds = new Set(blocks.map((block) => block.id));
    const planned = blocks.flatMap((block) => {
      const { type, data } = block;
      const context = { pathname, blockId: block.id, blockType: type };
      const addIssue = (code: MappingIssue["code"], field?: string) => {
        report.issues.push({ ...context, code, ...(field ? { field } : {}) });
      };

      if (!convertibleTypes.has(type)) {
        addIssue("unsupported-block");
        return [];
      }
      const contract = legacyBlockContract(type)!;
      const issueCount = report.issues.length;
      for (const key of block.unknownKeys) addIssue("unmapped-field", key);
      if (!acceptsTunes(type, data, block.tunes)) addIssue("unsupported-configuration", "tunes");
      for (const field of textFields) {
        if (data[field] != null && typeof data[field] !== "string") addIssue("invalid-value", field);
      }
      if (data.full_width != null && !widthValues.has(data.full_width)) {
        addIssue("invalid-value", "full_width");
      }
      if (data.max_columns != null && ((typeof data.max_columns !== "number" && typeof data.max_columns !== "string")
        || !["", "2", "3", "4"].includes(String(data.max_columns).trim()))) {
        addIssue("invalid-value", "max_columns");
      }
      const embeddedForm = isRecord(data.form) ? data.form : undefined;
      if (data.form != null && (!embeddedForm || Object.keys(embeddedForm).length !== 1
        || !isReferenceId(embeddedForm.id) || (data.form_id && embeddedForm.id !== data.form_id))) {
        addIssue("invalid-value", "form");
      }
      if ((type === "form" || type === "contactForm") && !isReferenceId(data.form_id || embeddedForm?.id)) {
        addIssue("invalid-value", "form_id");
      }
      if (type === "menu" && !isReferenceId(data.menu_id)) addIssue("invalid-value", "menu_id");
      if (contract.target === "menu-special" && (data.title == null || (typeof data.title === "string" && !data.title.trim()))) {
        addIssue("invalid-value", "title");
      }
      if (report.issues.length !== issueCount) return [];

      const mediaIdsFor = (field: string) => {
        const value = data[field];
        if (value == null || value === "") return [];
        const ids = Array.isArray(value) ? value : [value];
        if (!ids.every(isMediaId)) addIssue("invalid-value", field);
        return ids;
      };
      const editorialFields = () => {
        if (type !== "hero-video") return mapLegacyEditorialFields(type, data, mediaIdsFor, "Legacy block");
        const [video] = mediaIdsFor("media");
        const [poster] = mediaIdsFor("poster");
        if (video === undefined) addIssue("invalid-value", "media");
        return legacyVideoHeroFields(video, poster ?? null);
      };
      const mapped = type === "nonnopinos:home_feature"
        ? mapLegacyHomeFeature(block.id, data, (field) => mediaIdsFor(field)[0] ?? null)
        : [{ id: block.id, type: contract.target, fields: editorialFields() }];
      if (type === "nonnopinos:home_feature") {
        for (const slot of [1, 2]) {
          const title = data[`box_${slot}_text`];
          const image = data[`box_${slot}_image`];
          const url = data[`box_${slot}_url`];
          if ((!isEmpty(image) && image !== "" || (typeof url === "string" && url.trim()))
            && (typeof title !== "string" || !title.trim())) {
            addIssue("invalid-value", `box_${slot}_text`);
          }
        }
        const photo = mapped[1];
        if (!photo && data.box_3_text) addIssue("invalid-value", "box_3_image");
        if (photo && (originalIds.has(photo.id) || photo.id.length > 255)) {
          addIssue("unsupported-configuration", "box_3_image");
        }
      }
      if (report.issues.length !== issueCount) return [];

      return mapped.map(({ id, type: target, fields }) => {
        const manifest = manifests.get(target);
        if (!fields || !manifest || Object.keys(fields).some((field) => !manifest.schema.fields.some(({ slug }) => slug === field))) {
          throw new Error(`No compatible Starter manifest is available for legacy type "${type}".`);
        }
        return { id, type: manifest.slug, registryIdentity: manifest.registry_identity, data: fields };
      });
    });

    try {
      assertContactFormAnchors(pathname, planned.map((block) => ({ ...block, fields: block.data })));
    } catch {
      report.issues.push({ code: "invalid-anchor", pathname, field: "html_id" });
    }
    return { id, pathname, blocks: planned };
  });

  return {
    report,
    plan: report.issues.length ? null : {
      version: 1,
      websiteId,
      pages: plannedPages,
      cutoverVerified: false,
    } as const,
  };
}
