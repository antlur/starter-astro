import { mediaAltText, mediaDimensions, safeImageUrl, safeSiteLinkUrl } from "../safe-url";
import type { SiteLocation, SiteLocationPostalAddress } from "./locations";

type EventVenue =
  | { type: "location"; locationId: string }
  | { type: "custom"; name: string; addressLines: string[]; postalAddress: SiteLocationPostalAddress & { addressCountry?: string } };

export interface SiteEvent {
  id: string;
  slug: string;
  publicPath: string | null;
  venue?: EventVenue;
  title: string;
  featured: boolean;
  startTime: string;
  endTime: string | null;
  timezone: string | null;
  shortDescription: string | null;
  description: string | null;
  imageUrl: string | null;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
  ticketUrl: string | null;
}

export interface EventScheduleLabels {
  startDate: string;
  endDate: string | null;
  startTime: string;
  endTime: string | null;
}

export const resolveUnambiguousEventLocation = (locations: readonly SiteLocation[]): SiteLocation | null =>
  locations.length === 1 ? locations[0] : null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export const normalizeEventVenue = (value: unknown): EventVenue | undefined => {
  if (!isRecord(value)) return;
  if (value.type === "location") {
    const locationId = optionalText(value.location_id);
    return locationId ? { type: "location", locationId } : undefined;
  }
  if (value.type !== "custom") return;

  const name = optionalText(value.name);
  const streetAddress = optionalText(value.address);
  const addressLocality = optionalText(value.city);
  if (!name || !streetAddress || !addressLocality) return;

  const addressRegion = optionalText(value.state) ?? undefined;
  const postalCode = optionalText(value.zip) ?? undefined;
  const country = optionalText(value.country);
  const addressCountry = country && /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : undefined;
  const regionLine = [addressRegion, postalCode].filter(Boolean).join(" ");
  return {
    type: "custom",
    name,
    addressLines: [streetAddress, regionLine ? `${addressLocality}, ${regionLine}` : addressLocality, ...(addressCountry ? [addressCountry] : [])],
    postalAddress: { streetAddress, addressLocality, addressRegion, postalCode, addressCountry },
  };
};

export const normalizeEvent = (value: unknown, index = 0): SiteEvent => {
  if (
    !isRecord(value)
    || (typeof value.id !== "number" && typeof value.id !== "string")
    || typeof value.slug !== "string"
    || value.slug.trim() === ""
    || typeof value.title !== "string"
    || typeof value.start_time !== "string"
    || Number.isNaN(Date.parse(value.start_time))
  ) {
    throw new Error(`Backstage returned an invalid event at index ${index}.`);
  }

  const endTime = optionalText(value.end_time);
  if (endTime && Number.isNaN(Date.parse(endTime))) {
    throw new Error(`Backstage event ${String(value.id)} has an invalid end time.`);
  }

  const coverMedia = isRecord(value.cover_media) ? value.cover_media : null;
  const dimensions = mediaDimensions(coverMedia);

  return {
    id: String(value.id),
    slug: value.slug.trim(),
    publicPath: null,
    title: value.title.trim(),
    featured: value.is_featured === true,
    startTime: value.start_time,
    endTime,
    timezone: optionalText(value.timezone),
    shortDescription: optionalText(value.short_description),
    description: optionalText(value.description),
    imageUrl: safeImageUrl(coverMedia),
    imageAlt: mediaAltText(coverMedia),
    imageWidth: dimensions?.width,
    imageHeight: dimensions?.height,
    ticketUrl: safeSiteLinkUrl(value.ticket_uri),
  };
};

export const resolveEventTimezone = (
  eventTimezone: string | null,
  locationTimezones: Array<string | null>,
): string | null => {
  if (eventTimezone) return eventTimezone;
  if (locationTimezones.length === 0) return null;

  const [timezone] = locationTimezones;
  return timezone && locationTimezones.every((candidate) => candidate === timezone) ? timezone : null;
};

export const selectUpcomingEvents = (
  events: SiteEvent[],
  count: unknown,
  now = Date.now(),
): SiteEvent[] => {
  const requestedCount = typeof count === "number" && Number.isFinite(count) ? Math.floor(count) : 3;
  const limit = Math.max(1, Math.min(requestedCount, 12));

  return events
    .filter((event) => Date.parse(event.endTime ?? event.startTime) >= now)
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
    .slice(0, limit);
};

export const selectFeaturedEvent = (
  events: SiteEvent[],
  now = Date.now(),
): SiteEvent | null => events
  .filter((event) => event.featured
    && Boolean(event.publicPath)
    && Date.parse(event.endTime ?? event.startTime) >= now)
  .sort((left, right) => Date.parse(left.startTime) - Date.parse(right.startTime))[0] ?? null;

const zonedFormatter = (
  options: Intl.DateTimeFormatOptions,
  timezone: string | null,
): Intl.DateTimeFormat => {
  try {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: timezone || "UTC",
    });
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
  }
};

export const eventScheduleLabels = (event: SiteEvent): EventScheduleLabels => {
  const start = new Date(event.startTime);
  const end = event.endTime ? new Date(event.endTime) : null;
  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  };
  const timeOptions: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  const keyOptions: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  const startDate = zonedFormatter(dateOptions, event.timezone).format(start);
  const startTime = zonedFormatter(timeOptions, event.timezone).format(start);

  if (!end) return { startDate, endDate: null, startTime, endTime: null };

  const sameDay = zonedFormatter(keyOptions, event.timezone).format(start)
    === zonedFormatter(keyOptions, event.timezone).format(end);
  const endTime = zonedFormatter(timeOptions, event.timezone).format(end);

  return {
    startDate,
    endDate: sameDay ? null : zonedFormatter(dateOptions, event.timezone).format(end),
    startTime,
    endTime: sameDay && startTime === endTime ? null : endTime,
  };
};
