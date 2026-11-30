import slugify from "slugify";

export const locationFragment = "location";
export const sharedPageFragments = [
  "main-content", "site-primary-navigation", locationFragment, "location-hours-title", "location-directory-title",
] as const;

export function assertContactFormAnchors(
  pathname: string,
  blocks: readonly { id: string; type: string; fields: Record<string, unknown> }[],
): void {
  const reserved = new Set<string>([...sharedPageFragments, "contact-locations-title"]);
  const used = new Set<string>();

  for (const block of blocks) {
    if (block.type !== "contact-form") continue;
    const value = block.fields.html_id;
    if (value == null || value === "") continue;

    const context = `Page ${pathname} block "${block.type}" (${block.id})`;
    if (typeof value !== "string" || /\s/.test(value)) {
      throw new Error(`${context} has an invalid html_id; use a string without whitespace.`);
    }
    if (reserved.has(value)) {
      throw new Error(`${context} uses reserved HTML ID "${value}".`);
    }
    if (used.has(value)) {
      throw new Error(`${context} uses duplicate HTML ID "${value}".`);
    }
    used.add(value);
  }
}

export function menuCategoryFragments(
  titles: readonly string[],
  used = new Set<string>(sharedPageFragments),
): string[] {
  return titles.map((title) => {
    const base = slugify(title, { lower: true }) || "menu-category";
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    return id;
  });
}
