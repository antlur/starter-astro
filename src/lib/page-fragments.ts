import slugify from "slugify";

export const locationFragment = "location";
export const sharedPageFragments = [
  "main-content", "site-primary-navigation", locationFragment, "location-hours-title", "location-directory-title",
] as const;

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
