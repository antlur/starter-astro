import { escapeText } from "entities";
import { mediaAltText, safeImageUrl, safeSiteLinkUrl, safeVideoUrl } from "../safe-url";
import { assertContactFormAnchors } from "../page-fragments";
import { readLegacyCampaignerSignup } from "../campaigner-signup";
import { normalizeOpenTableRestaurantId } from "../open-table";

type RecordValue = Record<string, unknown>;

export interface LegacyPreviewBlock {
  id: string;
  type: string;
  variant?: string | null;
  fields: RecordValue;
}

export interface LegacyPreviewPage {
  id: string;
  title: string;
  slug: string;
  pathname: string;
  is_home: boolean;
  settings: RecordValue | null;
  layout: null;
  meta: RecordValue | null;
  blocks: LegacyPreviewBlock[];
}

const isRecord = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

const mediaKey = (value: unknown): string | null => {
  if (typeof value === "number") return String(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  return null;
};

export const isLegacyEnabled = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";

export const legacyVideoHeroFields = (video: unknown, poster: unknown): RecordValue => ({
  eyebrow: "", heading: "", body: "", video, poster,
});

interface LegacyBlockContract {
  target: string;
  fields: readonly string[];
  singleMedia?: readonly string[];
  requiredEnabled?: string;
  validateFields?: Readonly<Record<string, (value: unknown, data: RecordValue) => boolean>>;
}

const galleryContract = { target: "image-gallery", fields: ["title", "max_columns", "media_ids"] };
// Legacy editors sometimes saved the disabled flag without a corresponding width setting.
const unstretched = { stretched: (value: unknown) => value == null || value === false };
const formContract = {
  target: "contact-form",
  fields: ["title", "subtitle", "form_id", "form", "html_id", "stretched"],
  validateFields: unstretched,
};
const specialContract = { target: "menu-special", fields: ["title", "description", "price"] };
const openTableContract = {
  target: "open-table-reservations",
  fields: ["rid"],
  validateFields: { rid: (value: unknown) => normalizeOpenTableRestaurantId(value) !== null },
};
const homeFeatureMedia = ["box_1_image", "box_2_image", "box_3_image"] as const;
const absentLink = (value: unknown): boolean => value == null || (typeof value === "string" && !value.trim());
const optionalSafeLink = (value: unknown): boolean => absentLink(value) || safeSiteLinkUrl(value) !== null;
const legacyBlockContracts: Readonly<Record<string, LegacyBlockContract>> = {
  hero: {
    target: "hero",
    fields: ["content", "bg_media_id", "logo_media_id", "full_width", "stretched"],
    singleMedia: ["logo_media_id"],
    validateFields: {
      stretched: (value, data) => unstretched.stretched(value) || (value === true && isLegacyEnabled(data.full_width)),
    },
  },
  "hero-video": { target: "video-hero", fields: ["media", "poster"], singleMedia: ["media", "poster"] },
  textEditor: { target: "rich-text", fields: ["content"] },
  imageGrid: { ...galleryContract, fields: [...galleryContract.fields, "stretched"], validateFields: unstretched },
  gallery: galleryContract,
  menu: { target: "menu", fields: ["menu_id"] },
  simpleMenuItem: specialContract,
  "nonnopinos:simple_menu_item": specialContract,
  "nonnopinos:home_feature": {
    target: "card-grid",
    fields: [
      "title", "subtitle", ...homeFeatureMedia,
      "box_1_text", "box_1_url", "box_2_text", "box_2_url", "box_3_text", "box_3_url",
    ],
    singleMedia: homeFeatureMedia,
    validateFields: { box_1_url: optionalSafeLink, box_2_url: optionalSafeLink, box_3_url: absentLink },
  },
  media_with_text: {
    target: "media-with-text",
    fields: ["title", "subtitle", "content", "media", "media_on_right", "full_width", "cta_label", "cta_url"],
    singleMedia: ["media"],
  },
  events_latest: { target: "upcoming-events", fields: ["title", "count"] },
  press: { target: "press-archive", fields: ["title", "show_all_articles"], requiredEnabled: "show_all_articles" },
  "opentable-widget": openTableContract,
  html: {
    target: "newsletter-signup",
    fields: ["html"],
    validateFields: { html: (value) => readLegacyCampaignerSignup(value) !== null },
  },
  form: formContract,
  contactForm: formContract,
};

export const legacyBlockContract = (type: string): LegacyBlockContract | undefined =>
  Object.hasOwn(legacyBlockContracts, type) ? legacyBlockContracts[type] : undefined;

// Preview supplies resolved assets; the editable plan supplies the original media IDs.
export const mapLegacyEditorialFields = (
  type: string,
  data: RecordValue,
  imagesFor: (field: string) => unknown[],
  describeBlock: string,
): RecordValue | undefined => {
  switch (type) {
    case "hero": {
      if ("slides" in data) {
        throw new Error(`${describeBlock} uses the unsupported legacy slides format.`);
      }
      const image = imagesFor("bg_media_id");
      return {
        ...(isLegacyEnabled(data.full_width) ? { variant: "full-bleed-image" } : {}),
        ...(image.length > 1 ? { imageRotation: "automatic" } : {}),
        heading: "",
        body: text(data.content),
        image,
        logo: imagesFor("logo_media_id")[0] ?? null,
      };
    }
    case "textEditor":
      return { body: text(data.content) };
    case "simpleMenuItem":
    case "nonnopinos:simple_menu_item": {
      const title = text(data.title);
      if (!title.trim()) throw new Error(`${describeBlock} has no dish title.`);
      return { title, description: text(data.description), price: text(data.price) };
    }
    case "press":
      return { heading: text(data.title) };
    case "html": {
      const signup = readLegacyCampaignerSignup(data.html);
      if (!signup) throw new Error(`${describeBlock} is not a supported Campaigner signup embed.`);
      return { campaigner_form_id: signup.id, title: signup.title };
    }
    case "menu": {
      const menuId = text(data.menu_id).trim();
      if (!menuId) throw new Error(`${describeBlock} has no selected menu_id.`);
      return { menu_id: menuId };
    }
    case "opentable-widget": {
      const rid = normalizeOpenTableRestaurantId(data.rid);
      if (!rid) throw new Error(`${describeBlock} requires a numeric OpenTable restaurant ID.`);
      return { rid };
    }
    case "imageGrid":
    case "gallery": {
      const columns = text(data.max_columns).trim() || "3";
      if (!["2", "3", "4"].includes(columns)) {
        throw new Error(`${describeBlock} has an unsupported max_columns value; Astro galleries support 2, 3, or 4 columns.`);
      }
      return {
        heading: text(data.title),
        columns,
        image_fit: type === "imageGrid" ? "contain" : "cover",
        ...(type === "gallery" ? { photo_view: "lightbox" } : {}),
        images: imagesFor("media_ids").map((image) => ({ image, imageAlt: mediaAltText(image), caption: "" })),
      };
    }
    case "form":
    case "contactForm": {
      const form = isRecord(data.form) ? data.form : {};
      const htmlId = data.html_id;
      return {
        heading: text(data.title),
        body: text(data.subtitle),
        form_id: text(data.form_id) || text(form.id),
        ...(htmlId != null && htmlId !== "" ? { html_id: htmlId } : {}),
      };
    }
  }
};

export function mapLegacyHomeFeature(
  id: string,
  data: RecordValue,
  imageFor: (field: string) => unknown,
): LegacyPreviewBlock[] {
  const cards = [1, 2].flatMap((slot) => {
    const title = text(data[`box_${slot}_text`]).trim();
    const image = imageFor(`box_${slot}_image`);
    return title || image ? [{
      title,
      image,
      imageAlt: mediaAltText(image),
      link_label: title,
      link_url: safeSiteLinkUrl(data[`box_${slot}_url`]) ?? "",
    }] : [];
  });
  const result: LegacyPreviewBlock[] = [{
    id,
    type: legacyBlockContracts["nonnopinos:home_feature"].target,
    fields: { eyebrow: "Dig In", heading: text(data.title), intro: escapeText(text(data.subtitle)), cards },
  }];
  const image = imageFor("box_3_image");
  if (image) result.push({
    id: `${id}:photo`,
    type: "image",
    fields: { image, imageAlt: mediaAltText(image), caption: text(data.box_3_text) },
  });
  return result;
}

const mapLegacyBlock = (
  value: unknown,
  pagePath: string,
  index: number,
  mediaById: ReadonlyMap<string, unknown>,
): LegacyPreviewBlock | LegacyPreviewBlock[] => {
  if (!isRecord(value) || (typeof value.id !== "string" && typeof value.id !== "number")) {
    throw new Error(`Legacy page ${pagePath} has an invalid block at index ${index}.`);
  }

  const type = text(value.block);
  const data = isRecord(value.data) ? value.data : {};
  const id = String(value.id);
  const contract = legacyBlockContract(type);
  if (!contract) {
    throw new Error(`Legacy page ${pagePath} uses unsupported block "${type || "unknown"}" at index ${index}.`);
  }
  const target = contract.target;
  const describeBlock = `Legacy page ${pagePath} block "${type}" (${id})`;
  if (contract.requiredEnabled && !isLegacyEnabled(data[contract.requiredEnabled])) {
    throw new Error(`${describeBlock} requires ${contract.requiredEnabled} to be enabled; curated article lists are not supported.`);
  }
  const mediaFor = (
    field: string,
    validate: (value: unknown) => string | null,
    description: string,
  ): unknown[] => {
    const value = data[field];
    if (value == null || value === "") return [];

    return (Array.isArray(value) ? value : [value]).map((item, index) => {
      const mediaId = mediaKey(isRecord(item) ? item.id : item);
      const media = validate(item) ? item : mediaId ? mediaById.get(mediaId) : null;
      if (!validate(media)) {
        const reference = mediaId ? ` (media ${mediaId})` : "";
        throw new Error(`${describeBlock} cannot resolve ${field}[${index}]${reference} to ${description}.`);
      }
      return media;
    });
  };
  const imagesFor = (field: string): unknown[] => mediaFor(field, safeImageUrl, "an image");
  const singleMediaFor = (
    field: string,
    validate: (value: unknown) => string | null,
    description: string,
    required: boolean,
  ): unknown | null => {
    const value = data[field];
    const items = value == null || value === "" ? [] : Array.isArray(value) ? value : [value];

    if (items.length === 0) {
      if (required) {
        throw new Error(`${describeBlock} requires exactly one ${field} asset for ${description}.`);
      }
      return null;
    }

    if (items.length !== 1) {
      throw new Error(`${describeBlock} has ${items.length} ${field} assets; exactly one is supported.`);
    }

    return mediaFor(field, validate, description)[0] ?? null;
  };
  const editorialFields = mapLegacyEditorialFields(type, data, imagesFor, describeBlock);
  if (editorialFields) {
    const { variant, ...fields } = editorialFields;
    return { id, type: target, ...(type === "hero" ? { variant: text(variant) || null } : {}), fields };
  }
  switch (type) {
    case "hero-video": {
      const video = singleMediaFor("media", safeVideoUrl, "a supported video", true);
      const poster = singleMediaFor("poster", safeImageUrl, "a poster image", false);
      return { id, type: target, fields: legacyVideoHeroFields(video, poster) };
    }
    case "nonnopinos:home_feature":
      return mapLegacyHomeFeature(id, data, (field) => singleMediaFor(field, safeImageUrl, "a featured image", false));
    case "media_with_text": {
      const image = imagesFor("media")[0] ?? null;
      return {
        id,
        type: target,
        fields: {
          heading: text(data.title),
          subheading: text(data.subtitle),
          body: text(data.content),
          image,
          imageAlt: mediaAltText(image),
          image_position: isLegacyEnabled(data.media_on_right) ? "right" : "left",
          section_width: isLegacyEnabled(data.full_width) ? "full-width" : "standard",
          cta_label: text(data.cta_label),
          cta_url: text(data.cta_url),
        },
      };
    }
    case "events_latest": {
      const count = Number(data.count);
      return {
        id,
        type: target,
        fields: {
          title: text(data.title),
          ...(Number.isFinite(count) && count > 0 ? { count } : {}),
        },
      };
    }
    default:
      throw new Error(`Legacy page ${pagePath} block "${type}" at index ${index} has no implemented preview mapping.`);
  }
};

const collectMediaIds = (value: unknown, ids: Set<string>): void => {
  if (Array.isArray(value)) {
    value.forEach((item) => collectMediaIds(item, ids));
    return;
  }

  if (isRecord(value)) {
    if (typeof value.url === "string") return;
    const id = mediaKey(value.id);
    if (id) ids.add(id);
    return;
  }

  const id = mediaKey(value);
  if (id) ids.add(id);
};

export const collectLegacyPageMediaIds = (pages: unknown[]): string[] => {
  const ids = new Set<string>();

  for (const page of pages) {
    if (!isRecord(page) || !Array.isArray(page.blocks)) continue;
    for (const block of page.blocks) {
      if (!isRecord(block) || !isRecord(block.data)) continue;
      const keys = block.block === "nonnopinos:home_feature"
        ? homeFeatureMedia
        : ["bg_media_id", "logo_media_id", "media", "media_ids", "poster"];
      for (const key of keys) {
        collectMediaIds(block.data[key], ids);
      }
    }
  }

  return [...ids];
};

export const normalizeLegacyPreviewPages = (
  pages: unknown[],
  mediaById: ReadonlyMap<string, unknown> = new Map(),
): LegacyPreviewPage[] => pages.map((value, pageIndex) => {
  if (
    !isRecord(value)
    || (typeof value.id !== "string" && typeof value.id !== "number")
    || typeof value.title !== "string"
    || typeof value.slug !== "string"
    || typeof value.pathname !== "string"
    || !Array.isArray(value.blocks)
  ) {
    throw new Error(`Backstage returned an invalid legacy page at index ${pageIndex}.`);
  }

  const pagePath = value.pathname as string;
  const blocks = value.blocks.flatMap((block, blockIndex) => mapLegacyBlock(block, pagePath, blockIndex, mediaById));
  assertContactFormAnchors(pagePath, blocks);

  return {
    id: String(value.id),
    title: value.title,
    slug: value.slug,
    pathname: pagePath,
    is_home: value.is_home === true,
    settings: isRecord(value.settings) ? value.settings : null,
    layout: null,
    meta: isRecord(value.meta) ? value.meta : null,
    blocks,
  };
});

export const assertLegacyPreviewConfiguration = (
  source: string | undefined,
  pageMode: string | undefined,
  indexable: boolean,
): boolean => {
  const mode = pageMode?.trim() || "headless";

  if (mode !== "headless" && mode !== "legacy-preview") {
    throw new Error(`Unsupported BACKSTAGE_PAGE_MODE "${mode}". Use "headless" or "legacy-preview".`);
  }
  if (mode === "legacy-preview" && source !== "api") {
    throw new Error('BACKSTAGE_PAGE_MODE="legacy-preview" requires BACKSTAGE_SOURCE="api".');
  }
  if (mode === "legacy-preview" && indexable) {
    throw new Error("Legacy Preview is read-only and cannot be indexable. Set SITE_INDEXABLE=false.");
  }

  return mode === "legacy-preview";
};
