export function normalizeOpenTableRestaurantId(value: unknown): string | null {
  const id = typeof value === "string" ? value.trim()
    : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
  return /^[1-9][0-9]{0,11}$/.test(id) ? id : null;
}

export function openTableReservationUrl(restaurantId: unknown, iframe: boolean): string | null {
  const id = normalizeOpenTableRestaurantId(restaurantId);
  if (!id) return null;

  // The official loader's standard widget uses this provider-hosted page.
  const url = new URL("https://www.opentable.com/widget/reservation/mural");
  url.search = new URLSearchParams({
    restaurantIds: id,
    type: "standard",
    isIframe: String(iframe),
    isNewTab: "true",
    domain: "com",
    lang: "en-US",
  }).toString();
  return url.href;
}
