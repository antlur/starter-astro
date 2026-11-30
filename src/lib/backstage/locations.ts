import { mediaAltText, mediaDimensions, safeExternalHttpsUrl, safeImageUrl, safeSiteLinkUrl } from "../safe-url";
import { richTextToPlainText } from "../sanitize-rich-text";

export interface SiteLocationHours {
  day: string;
  value: string;
  order: number;
}

export type LocationService = "ordering" | "delivery" | "reservation" | "waitlist";

export interface LocationProviderLink {
  service: string;
  url: string;
}

export interface SiteSpecialHours {
  date: string;
  label: string;
  value: string;
  opens: string;
  closes: string;
}

export interface SiteLocationHourGroup {
  label: string | null;
  hours: SiteLocationHours[];
  notes?: string;
}

export interface SiteLocationPostalAddress {
  streetAddress?: string;
  addressLocality?: string;
  addressRegion?: string;
  postalCode?: string;
}

export interface SiteLocationOpeningHoursSpecification {
  dayOfWeek: string;
  opens: string;
  closes: string;
}

export interface SiteLocation {
  id: string;
  slug: string | null;
  menuIds?: string[] | null;
  status?: string | null;
  statusText?: string | null;
  isPublic?: boolean | null;
  name: string;
  description: string | null;
  addressLines: string[];
  postalAddress?: SiteLocationPostalAddress | null;
  phone: string | null;
  email: string | null;
  mapUrl: string | null;
  mapEmbedUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  imageUrl: string | null;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
  loyaltyUrl: string | null;
  emailSignupUrl?: string | null;
  hours: SiteLocationHours[];
  providerLinks?: Partial<Record<LocationService, LocationProviderLink[]>>;
  specialHours?: SiteSpecialHours[];
  hourGroups?: SiteLocationHourGroup[];
  openingHoursSpecification?: SiteLocationOpeningHoursSpecification[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalString = (value: unknown): string | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim();
  return normalized || null;
};

const safeHttpUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

const safeMapEmbedUrl = (value: unknown): string | null => {
  const candidate = safeHttpUrl(value);
  if (!candidate) return null;

  const url = new URL(candidate);
  return url.hostname === "www.google.com"
    && ["/maps/embed", "/maps/embed/v1/place"].includes(url.pathname)
    ? url.href
    : null;
};

const locationServices: readonly LocationService[] = ["ordering", "delivery", "reservation", "waitlist"];

const normalizeProviderLinks = (location: Record<string, unknown>): NonNullable<SiteLocation["providerLinks"]> => {
  const providers: NonNullable<SiteLocation["providerLinks"]> = {};
  for (const service of locationServices) {
    const rows = location[`${service}_links`];
    if (!Array.isArray(rows)) continue;

    const seen = new Set<string>();
    const links = rows.flatMap((row) => {
      if (!isRecord(row) || typeof row.service !== "string" || typeof row.url !== "string") return [];
      const label = row.service.trim();
      const candidate = row.url.trim();
      // Require an explicit authority and reject credentials before URL normalization.
      if (!label || /[\s\\]/.test(candidate) || !/^https?:\/\/[^/?#@]+(?=[/?#]|$)/i.test(candidate)) return [];
      const url = safeHttpUrl(candidate);
      if (!url) return [];

      const key = JSON.stringify([label, url]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ service: label, url }];
    });
    if (links.length) providers[service] = links;
  }
  return providers;
};

export const locationSchemaUrl = (site: URL | undefined, pathname: string): string | undefined =>
  site ? new URL(pathname, site).href : undefined;

const coordinate = (value: unknown): number | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const locationHourRows = (value: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(value)) return [];

  return value.flatMap((group) => {
    if (!isRecord(group)) return [];
    if (Array.isArray(group.days)) return group.days.filter(isRecord);
    return [group];
  });
};

const dayOrder = new Map([
  ["monday", 0], ["mon", 0],
  ["tuesday", 1], ["tue", 1], ["tues", 1],
  ["wednesday", 2], ["wed", 2],
  ["thursday", 3], ["thu", 3], ["thur", 3], ["thurs", 3],
  ["friday", 4], ["fri", 4],
  ["saturday", 5], ["sat", 5],
  ["sunday", 6], ["sun", 6],
]);

const formatTime = (value: string): string => {
  const match = value.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return value;
  const hour = Number(match[1]);
  const minutes = match[2];
  const meridiem = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}${minutes === "00" ? "" : `:${minutes}`} ${meridiem}`;
};

const scheduleValue = (day: Record<string, unknown>): string | null => {
  if (day.hidden === true) return null;
  if (day.closed24Hours === true || day.closed_24_hours === true || day.closed === true) return "Closed";
  if (day.open24Hours === true || day.open_24_hours === true) return "Open 24 hours";

  const open = optionalString(day.openTime ?? day.open_time);
  const close = optionalString(day.closeTime ?? day.close_time);
  if (!open || !close) return null;

  const notes = optionalString(day.notes);
  return `${formatTime(open)} - ${formatTime(close)}${notes ? ` (${notes})` : ""}`;
};

export const normalizeLocationHours = (value: unknown): SiteLocationHours[] =>
  groupLocationHours(locationHourRows(value).flatMap((row) => {
    const day = optionalString(row.day ?? row.name);
    const value = scheduleValue(row);
    const order = day ? dayOrder.get(day.toLowerCase()) : undefined;
    return day && value && order !== undefined ? [{ day, value, order }] : [];
  }).sort((left, right) => left.order - right.order));

export const groupLocationHours = (hours: SiteLocationHours[]): SiteLocationHours[] => {
  const abbreviations = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const grouped: SiteLocationHours[] = [];

  for (const hoursForDay of hours) {
    const previous = grouped.at(-1);
    if (previous && previous.value === hoursForDay.value && previous.order + 1 === hoursForDay.order) {
      const firstDay = previous.day.split("-")[0];
      previous.day = `${firstDay}-${abbreviations[hoursForDay.order]}`;
      previous.order = hoursForDay.order;
      continue;
    }

    grouped.push({
      ...hoursForDay,
      day: abbreviations[hoursForDay.order],
    });
  }

  return grouped;
};

const normalizeHourGroups = (value: unknown, legacyHours: SiteLocationHours[]): SiteLocationHourGroup[] => {
  if (!Array.isArray(value)) return [];

  const groups = value.flatMap((group) => {
    if (!isRecord(group) || !Array.isArray(group.days)) return [];
    const hours = normalizeLocationHours(group.days);
    const label = typeof group.label === "string" ? optionalString(group.label) : null;
    const notes = typeof group.notes === "string" ? group.notes.trim() : "";
    return hours.length || notes ? [{ label, hours, ...(notes ? { notes } : {}) }] : [];
  });
  if (groups.some(({ hours }) => hours.length) || !legacyHours.length) return groups;
  return [...groups, { label: null, hours: legacyHours }];
};

export const hasLocationSchedule = ({ hourGroups, hours, specialHours }: SiteLocation): boolean =>
  Boolean(hourGroups?.some((group) => group.hours.length || group.notes) || hours.length || specialHours?.length);

const locationAddressLines = (value: Record<string, unknown>): string[] => {
  const cityRegion = [optionalString(value.city), optionalString(value.state)].filter(Boolean).join(", ");
  const cityLine = [cityRegion, optionalString(value.zip)].filter(Boolean).join(" ");

  if (isRecord(value.address)) {
    const address = value.address;
    return [
      optionalString(address.line1 ?? address.address),
      optionalString(address.line2 ?? address.address2),
      cityLine || [address.city, address.state, address.zip].map(optionalString).filter(Boolean).join(", "),
    ].filter((line): line is string => Boolean(line));
  }

  return [
    optionalString(value.address),
    optionalString(value.address2),
    cityLine,
  ].filter((line): line is string => Boolean(line));
};

const locationPostalAddress = (value: Record<string, unknown>): SiteLocationPostalAddress | null => {
  const address = isRecord(value.address) ? value.address : value;
  const streetAddress = [
    optionalString(address.streetAddress ?? address.line1 ?? address.address),
    optionalString(address.line2 ?? address.address2),
  ].filter(Boolean).join(", ") || undefined;
  const postalAddress = {
    streetAddress,
    addressLocality: optionalString(value.city ?? address.city) ?? undefined,
    addressRegion: optionalString(value.state ?? address.state) ?? undefined,
    postalCode: optionalString(value.zip ?? address.zip) ?? undefined,
  };

  return Object.values(postalAddress).some(Boolean) ? postalAddress : null;
};

const schemaDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const schemaTime = (value: unknown): string | null => {
  const time = optionalString(value);
  const match = time?.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
  if (!match || Number(match[1]) > 23) return null;

  return `${match[1].padStart(2, "0")}:${match[2]}`;
};

const normalizeSpecialHours = (value: unknown): SiteSpecialHours[] => {
  if (!Array.isArray(value)) return [];

  return value.flatMap((row) => {
    if (!isRecord(row) || row.hidden === true || typeof row.date !== "string") return [];
    const date = row.date.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toJSON()?.slice(0, 10) !== date) return [];

    let hours: string;
    let opens: string;
    let closes: string;
    if (row.closed24Hours === true) {
      hours = "Closed";
      opens = closes = "00:00";
    } else if (row.open24Hours === true) {
      hours = "Open 24 hours";
      opens = "00:00";
      closes = "23:59";
    } else {
      const open = schemaTime(row.openTime);
      const close = schemaTime(row.closeTime);
      if (!open || !close) return [];
      opens = open;
      closes = close;
      hours = `${formatTime(open)} - ${formatTime(close)}`;
    }

    const label = typeof row.title === "string" ? row.title.trim() : "";
    const notes = typeof row.notes === "string" ? row.notes.trim() : "";
    return [{ date, label: label || "Special hours", value: notes ? `${hours} (${notes})` : hours, opens, closes }];
  });
};

export const upcomingLocationSpecialHours = (
  { specialHours, timezone }: Pick<SiteLocation, "specialHours" | "timezone">,
  now = new Date(),
): SiteSpecialHours[] => {
  let today = now.toISOString().slice(0, 10);
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat("en", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);
      today = ["year", "month", "day"].map((part) => parts.find(({ type }) => type === part)?.value).join("-");
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return (specialHours ?? []).filter(({ date }) => date >= today)
    .toSorted((left, right) => left.date.localeCompare(right.date));
};

const businessHourRows = (value: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(value)) return [];

  const rows = value.filter(isRecord);
  const primary = rows.filter((row) => Array.isArray(row.days)
    && /^(?:(?:regular|business|opening) )?hours$/i.test(optionalString(row.label) ?? ""));
  if (primary.length > 0) return primary.length === 1 ? locationHourRows(primary) : [];

  const unnamed = rows.filter((row) => Array.isArray(row.days) && !optionalString(row.label));
  const flat = rows.filter((row) => !Array.isArray(row.days));
  if (unnamed.length === 0) return flat;

  // Two unlabeled schedules don't identify which hours describe the business.
  return unnamed.length === 1 && flat.length === 0 ? locationHourRows(unnamed) : [];
};

export const normalizeLocationOpeningHours = (value: unknown): SiteLocationOpeningHoursSpecification[] =>
  businessHourRows(value).flatMap((row) => {
    if (row.hidden === true) return [];

    const day = optionalString(row.day ?? row.name);
    const order = day ? dayOrder.get(day.toLowerCase()) : undefined;
    if (order === undefined) return [];

    const closedAllDay = row.closed24Hours === true || row.closed_24_hours === true || row.closed === true;
    let opens: string | null;
    let closes: string | null;
    if (closedAllDay) {
      opens = "00:00";
      closes = "00:00";
    } else if (row.open24Hours === true || row.open_24_hours === true) {
      opens = "00:00";
      closes = "23:59";
    } else {
      opens = schemaTime(row.openTime ?? row.open_time);
      closes = schemaTime(row.closeTime ?? row.close_time);
    }

    if (!opens || !closes || (!closedAllDay && opens === closes)) return [];

    return [{
      dayOfWeek: `https://schema.org/${schemaDays[order]}`,
      opens,
      closes,
    }];
  });

export const locationStructuredData = (
  location: SiteLocation,
  url?: string,
  { restaurant = false, detail = true, hours = "full", menuUrls = [] }: {
    restaurant?: boolean;
    detail?: boolean;
    hours?: "full" | "regular" | "none";
    menuUrls?: string[];
  } = {},
) => {
  const schedule = [
    ...(hours !== "none" ? location.openingHoursSpecification ?? [] : []),
    ...(hours === "full" ? upcomingLocationSpecialHours(location).map(({ date, opens, closes }) => ({
      validFrom: date,
      validThrough: date,
      opens,
      closes,
    })) : []),
  ];

  return {
    "@context": "https://schema.org",
    "@type": restaurant ? "Restaurant" : "LocalBusiness",
    "@id": url ? `${url}#location` : undefined,
    name: location.name,
    description: detail && location.description ? richTextToPlainText(location.description) || undefined : undefined,
    address: location.postalAddress ? {
      "@type": "PostalAddress",
      ...location.postalAddress,
    } : undefined,
    telephone: location.phone ?? undefined,
    email: detail ? location.email ?? undefined : undefined,
    url,
    image: detail ? location.imageUrl ?? undefined : undefined,
    geo: detail && location.latitude !== null && location.longitude !== null ? {
      "@type": "GeoCoordinates",
      latitude: location.latitude,
      longitude: location.longitude,
    } : undefined,
    openingHoursSpecification: schedule.length ? schedule.map((hours) => ({
      "@type": "OpeningHoursSpecification",
      ...hours,
    })) : undefined,
    hasMenu: restaurant && menuUrls.length ? menuUrls : undefined,
  };
};

const locationMenuIds = (value: unknown): string[] | null => {
  if (value === undefined) return null;
  const menus = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.data)
      ? value.data
      : [];

  return [...new Set(menus.flatMap((menu) => {
    const id = optionalString(isRecord(menu) ? menu.id : menu);
    return id ? [id] : [];
  }))];
};

export const isPublicLocation = (location: Pick<SiteLocation, "isPublic" | "status">): boolean => {
  if (location.isPublic === false) return false;
  if (location.status === undefined || location.status === null) return true;

  return ["opening", "open", "closing"].includes(location.status);
};

export const normalizeLocation = (value: unknown, index = 0): SiteLocation => {
  if (!isRecord(value)) throw new Error(`Backstage returned an invalid location at index ${index}.`);
  const dimensions = mediaDimensions(value.featured_media);
  const hours = normalizeLocationHours(value.hours);

  return {
    id: optionalString(value.id) ?? `location-${index}`,
    slug: optionalString(value.slug),
    menuIds: locationMenuIds(value.menus),
    status: optionalString(value.status),
    statusText: optionalString(value.status_text),
    isPublic: typeof value.is_public === "boolean"
      ? value.is_public
      : typeof value.is_published === "boolean"
        ? value.is_published
        : typeof value.public === "boolean"
          ? value.public
          : typeof value.published === "boolean"
            ? value.published
            : null,
    name: optionalString(value.name) ?? "Location",
    description: optionalString(value.description),
    addressLines: locationAddressLines(value),
    postalAddress: locationPostalAddress(value),
    phone: optionalString(value.phone),
    email: optionalString(value.email),
    mapUrl: safeHttpUrl(value.map_link),
    mapEmbedUrl: safeMapEmbedUrl(value.map_embed),
    latitude: coordinate(value.latitude),
    longitude: coordinate(value.longitude),
    timezone: optionalString(value.timezone),
    imageUrl: safeImageUrl(value.featured_media),
    imageAlt: mediaAltText(value.featured_media),
    imageWidth: dimensions?.width,
    imageHeight: dimensions?.height,
    loyaltyUrl: safeSiteLinkUrl(value.loyalty_url),
    emailSignupUrl: safeExternalHttpsUrl(value.email_signup_url),
    hours,
    providerLinks: normalizeProviderLinks(value),
    specialHours: normalizeSpecialHours(value.special_hours),
    hourGroups: normalizeHourGroups(value.hours, hours),
    openingHoursSpecification: normalizeLocationOpeningHours(value.hours),
  };
};
