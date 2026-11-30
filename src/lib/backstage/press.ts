import { mediaAltText, mediaDimensions, safeImageUrl } from "../safe-url";

export interface PressCoverage {
  id: string;
  title: string;
  source: string;
  sourceUrl: string | null;
  publishedAt: string;
  excerpt: string | null;
  imageUrl: string | null;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface SitePressRelease extends PressCoverage {
  slug: string;
  publicPath: string | null;
  content: string | null;
  featured: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const requiredString = (value: unknown, label: string): string => {
  if ((typeof value !== "string" && typeof value !== "number") || !String(value).trim()) {
    throw new Error(`Backstage press item has an invalid ${label}.`);
  }

  return String(value).trim();
};

const optionalString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const safeSourceUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
};

const normalizePressCoverage = (value: Record<string, unknown>): PressCoverage => {
  const publishedAt = requiredString(value.published_at, "publication date");
  if (Number.isNaN(Date.parse(publishedAt))) {
    throw new Error(`Backstage press item ${String(value.id)} has an invalid publication date.`);
  }

  const featuredMedia = isRecord(value.featured_media) ? value.featured_media : null;
  const dimensions = mediaDimensions(featuredMedia);

  return {
    id: requiredString(value.id, "ID"),
    title: requiredString(value.title, "title"),
    source: requiredString(value.source, "source"),
    sourceUrl: safeSourceUrl(value.url),
    publishedAt,
    excerpt: optionalString(value.excerpt),
    imageUrl: safeImageUrl(featuredMedia),
    imageAlt: mediaAltText(featuredMedia),
    imageWidth: dimensions?.width,
    imageHeight: dimensions?.height,
  };
};

export const normalizePressRelease = (value: unknown, index = 0): SitePressRelease => {
  if (!isRecord(value)) throw new Error(`Backstage returned an invalid press item at index ${index}.`);
  return {
    ...normalizePressCoverage(value),
    slug: requiredString(value.slug, "slug"),
    publicPath: null,
    content: optionalString(value.content),
    featured: value.is_featured === true,
  };
};

// An authored archive can link to published coverage without a local detail route.
export const normalizePressArchive = (values: unknown[], now = Date.now()): PressCoverage[] =>
  values.flatMap((item) => {
    if (!isRecord(item) || typeof item.published_at !== "string") return [];
    const publishedAt = Date.parse(item.published_at);
    return Number.isFinite(publishedAt) && publishedAt <= now ? [normalizePressCoverage(item)] : [];
  }).sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt));

export const normalizePublicPressReleases = (
  values: unknown[],
  routePaths: string[],
): SitePressRelease[] => {
  const publicPathsBySlug = new Map(routePaths.flatMap((path) => {
    const match = /^\/press\/([^/]+)\/?$/.exec(path);
    if (!match) return [];

    try {
      return [[decodeURIComponent(match[1]), path.startsWith("/") ? path : `/${path}`] as const];
    } catch {
      return [];
    }
  }));

  return values.flatMap((item, index) => {
    if (!isRecord(item) || typeof item.slug !== "string") return [];
    const publicPath = publicPathsBySlug.get(item.slug);
    return publicPath ? [{ ...normalizePressRelease(item, index), publicPath }] : [];
  });
};

export const formatPressDate = (value: string): string => new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(value));

const isPublishedPublicRelease = (release: SitePressRelease, now: number): boolean =>
  Boolean(release.publicPath) && Date.parse(release.publishedAt) <= now;

const pressLimit = (count: unknown): number => {
  const numericCount = typeof count === "number"
    ? count
    : typeof count === "string" && count.trim()
      ? Number(count)
      : Number.NaN;
  const requestedCount = Number.isFinite(numericCount) ? Math.floor(numericCount) : 3;
  return Math.max(1, Math.min(requestedCount, 12));
};

export const selectFeaturedPress = (
  releases: SitePressRelease[],
  now = Date.now(),
): SitePressRelease | null => releases
  .filter((release) => release.featured && isPublishedPublicRelease(release, now))
  .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt))[0] ?? null;

export const selectRecentPress = (
  releases: SitePressRelease[],
  count: unknown,
  now = Date.now(),
): SitePressRelease[] => releases
  .filter((release) => isPublishedPublicRelease(release, now))
  .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt))
  .slice(0, pressLimit(count));
