import type { LocationService, SiteLocation } from "../lib/backstage/locations";

export const locationServices = {
  ordering: { path: "/order-online/", label: "Order online", emptyMessage: "Online ordering is not currently available." },
  delivery: { path: "/delivery/", label: "Order delivery", emptyMessage: "Delivery is not currently available." },
  reservation: { path: "/reservations/", label: "Reservations", emptyMessage: "Online reservations are not currently available." },
  waitlist: { path: "/waitlist/", label: "Join the waitlist", emptyMessage: "No locations are currently available to join the waitlist." },
} satisfies Record<LocationService, { path: string; label: string; emptyMessage: string }>;

export type LocationChoice = "menu" | LocationService;

export const locationBlockService = (value: unknown): LocationService | undefined =>
  value === "ordering" || value === "reservation" || value === "waitlist" ? value : undefined;

export const locationServiceLinks = (location: SiteLocation, service: LocationService) =>
  location.providerLinks?.[service] ?? [];
