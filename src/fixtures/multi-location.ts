import { normalizeWebsite, type BackstageFormDefinition, type HeadlessPage, type SiteContent, type SiteNavigationItem } from "../lib/backstage/content";
import { normalizeEvent } from "../lib/backstage/events";
import { normalizeLocation } from "../lib/backstage/locations";
import { normalizeMenu } from "../lib/backstage/menus";
import { createStarterSitePages } from "../lib/backstage/site-initializer";

const makeMenu = (slug: string, title: string, item: string, price: string) => ({
  id: `fixture-menu-${slug}`,
  slug,
  title,
  published_at: "2020-01-01T00:00:00Z",
  categories: [{ title: "From the kitchen", items: [{ title: item, price }] }],
});

const allDay = makeMenu("all-day", "All Day", "Charred squash toast", "12.00");
const marketBrunch = makeMenu("market-brunch", "Market Brunch", "Market biscuit plate", "14.00");
const riverSupper = makeMenu("river-supper", "River Supper", "River white bean stew", "18.00");

const menuAt = (menu: ReturnType<typeof makeMenu>, slug = menu.slug, title = menu.title) => ({
  ...menu,
  slug,
  title,
});

const hours = [
  {
    label: "Regular Hours",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
      .map((day) => ({ day, openTime: "11:00", closeTime: "21:00" })),
  },
  {
    label: "Brunch Hours",
    days: ["Saturday", "Sunday"].map((day) => ({ day, openTime: "09:00", closeTime: "13:00" })),
  },
];

const diningRoom = { url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=85", alt: "Warmly lit dining room with tables set for guests" };

const makeLocation = (slug: string, name: string, number: number) => ({
  id: `fixture-location-${slug}`,
  slug,
  status: "open",
  is_public: true,
  name,
  address: `${number} Tasting Lane`,
  city: "Example City",
  state: "IL",
  zip: "60601",
  phone: `(312) 555-01${number}`,
  map_link: `https://maps.example.test/${slug}`,
  timezone: "America/Chicago",
  hours,
  menus: [menuAt(allDay)],
  special_hours: [],
  ordering_links: [],
  reservation_links: [],
  waitlist_links: [],
});

const hiddenLocation = {
  ...makeLocation("test-kitchen", "Private Test Kitchen", 16),
  is_public: false,
  ordering_links: [{ service: "toast", url: "https://toast.example.test/test-kitchen" }],
};

const publicLocations = [
  {
    ...makeLocation("market-street", "Market Street", 11),
    description: "<p>Find us inside the Market Street dining hall.</p>",
    featured_media: diningRoom,
    menus: [menuAt(allDay, "market-all-day", "Market All Day"), menuAt(marketBrunch)],
    special_hours: [{
      id: "fixture-holiday-closure",
      title: "Winter Holiday",
      date: "2030-12-25",
      closed24Hours: true,
      open24Hours: false,
      openTime: null,
      closeTime: null,
      notes: null,
    }],
    ordering_links: [{ service: "toast", url: "https://toast.example.test/market-street" }],
    reservation_links: [{ service: "resy", url: "https://resy.example.test/market-street" }],
  },
  {
    ...makeLocation("riverfront", "Riverfront", 12),
    map_embed: "https://www.google.com/maps/embed?pb=fixture-riverfront",
    menus: [menuAt(allDay, "river-all-day", "River All Day"), menuAt(riverSupper)],
    ordering_links: [{ service: "chownow", url: "https://chownow.example.test/riverfront" }],
    waitlist_links: [{ service: "yelp", url: "https://yelp.example.test/riverfront" }],
  },
  {
    ...makeLocation("north-loop", "North Loop", 13),
    reservation_links: [{ service: "opentable", url: "https://opentable.example.test/north-loop" }],
  },
  {
    ...makeLocation("west-end", "West End", 14),
    waitlist_links: [{ service: "yelp", url: "https://yelp.example.test/west-end" }],
  },
  makeLocation("south-lawn", "South Lawn", 15),
];

const rawLocations = [hiddenLocation, ...publicLocations];
const communitySupper = {
  id: "fixture-multi-location-event",
  slug: "community-supper",
  title: "Community Supper",
  start_time: "2099-07-10T22:00:00Z",
  end_time: "2099-07-11T22:00:00Z",
  timezone: "America/Chicago",
};
const kitchenWorkshop = {
  id: "fixture-kitchen-workshop",
  slug: "kitchen-workshop",
  title: "Kitchen Workshop",
  start_time: "2099-07-12T22:00:00Z",
  end_time: "2099-07-13T01:00:00Z",
  timezone: "America/Chicago",
};
const marketFestival = {
  id: "fixture-market-festival",
  slug: "market-festival",
  title: "Market Festival",
  start_time: "2099-07-15T22:00:00Z",
  timezone: "America/Chicago",
};
const events = [communitySupper, kitchenWorkshop, marketFestival];
const resolveRoute = (path: string, type: string, data: unknown, id: string | null, extraMeta = {}) =>
  [path, { type, data, meta: { id, type, path, ...extraMeta } }] as const;

export const multiLocationRouteResolutions: Record<string, unknown> = Object.fromEntries([
  resolveRoute("/locations/", "locations", rawLocations, null),
  resolveRoute("/events/", "events", events, null),
  resolveRoute("/events/community-supper/", "event", communitySupper, communitySupper.id, {
    venue: { type: "location", location_id: publicLocations[1].id },
  }),
  resolveRoute("/events/kitchen-workshop/", "event", kitchenWorkshop, kitchenWorkshop.id, {
    venue: { type: "location", location_id: hiddenLocation.id },
  }),
  resolveRoute("/events/market-festival/", "event", marketFestival, marketFestival.id, {
    venue: {
      type: "custom",
      name: "Union Hall",
      address: "19 Central Street",
      city: "Example City",
      state: "IL",
      zip: "60607",
      country: "us",
    },
  }),
  ...publicLocations.flatMap((location) => {
    const path = `/locations/${location.slug}/`;
    const first = location.menus[0];
    return [
      resolveRoute(path, "location", location, location.id),
      resolveRoute(`${path}menu/`, "menu", first, first.id, { location }),
      ...location.menus.map((menu) =>
        resolveRoute(`${path}menu/${menu.slug}/`, "menu", menu, menu.id, { location }),
      ),
    ];
  }),
]);

const nav = (slug: string, text: string, style: SiteNavigationItem["style"] = "link"): SiteNavigationItem => ({
  id: `fixture-nav-${slug}`,
  text,
  url: `/${slug}/`,
  style,
  newWindow: false,
  children: [],
});

const siteName = "Fieldwork Kitchen";
const contactForm: BackstageFormDefinition = {
  id: "fixture-restaurant-contact",
  title: "Contact Fieldwork Kitchen",
  action: "https://backstage.example.test/api/wa/forms/fixture-restaurant-contact",
  recaptchaSiteKey: null,
  fields: [
    { id: "name", name: "name", label: "Name", type: "text", required: true, options: [] },
    { id: "email", name: "email", label: "Email", type: "email", required: true, options: [] },
    { id: "message", name: "message", label: "Message", type: "textarea", required: true, options: [] },
  ],
};
const pages: HeadlessPage[] = createStarterSitePages({ id: "fixture-restaurant", app_name: siteName }, contactForm.id, true).map((page) => ({
  id: `fixture-restaurant-${page.slug === "/" ? "home" : page.slug}`,
  title: page.title,
  slug: page.slug,
  pathname: page.slug === "/" ? "/" : `/${page.slug}/`,
  is_home: page.is_home === true,
  layout: null,
  settings: {},
  blocks: (page.blocks?.blocks ?? []).map((block, index) => ({
    id: `fixture-restaurant-${page.slug === "/" ? "home" : page.slug}-${index}`,
    type: block.type,
    fields: {
      ...block.data,
      ...(page.is_home && block.type === "hero" && {
        variant: "full-bleed-image",
        image: [diningRoom],
        body: "<p>Seasonal cooking across five neighborhoods.</p>",
        actions: [{ label: "Explore the menu", href: "/menu/" }, { label: "Find a location", href: "/locations/" }],
      }),
      ...(page.is_home && block.type === "call-to-action" && { button_label: "Find a location", button_url: "/locations/" }),
      ...(page.slug === "about" && block.type === "hero" && { variant: "compact" }),
    },
    ...(block.type === "contact-form" && { form: contactForm }),
  })),
}));
pages.find(({ is_home }) => is_home)?.blocks.push({
  id: "fixture-restaurant-home-feature",
  type: "card-grid",
  fields: { heading: "From the kitchen", layout: "lead-feature", cards: [{ title: "The brunch table", image: diningRoom }] },
}, {
  id: "fixture-restaurant-home-locations",
  type: "locations",
  fields: { heading: "Find your Fieldwork", layout: "photo-grid" },
});
pages.find(({ slug }) => slug === "about")?.blocks.push({
  id: "fixture-restaurant-about-editorial",
  type: "media-with-text",
  fields: { heading: "Take a seat", image: diningRoom, section_width: "edge-to-edge", tone: "inverse" },
}, {
  id: "fixture-restaurant-about-locations",
  type: "locations",
  fields: { heading: "Come see us", layout: "compact" },
});
pages.find(({ slug }) => slug === "contact")?.blocks.push({
  id: "fixture-restaurant-visit-panel",
  type: "locations",
  fields: { heading: "Location & Hours", layout: "visit-panel" },
});
const visitGuide: HeadlessPage = {
  id: "fixture-restaurant-visit-guide",
  slug: "visit-guide",
  pathname: "/visit-guide/",
  title: "Visit Guide",
  is_home: false,
  layout: null,
  settings: {},
  blocks: [],
};

export const multiLocationSiteContent: SiteContent = {
  site: normalizeWebsite({
    app_name: siteName,
    meta: { title: siteName, description: "Seasonal cooking across five neighborhoods." },
    theme: { colors: { palette: [{ token: "primary", value: "#583124" }] } },
    theme_tokens: {
      tokens: { action: { type: "color", cssVariable: "--theme-color-action", default: "#294c3d" } },
      values: { action: "#874027" },
    },
  }),
  pages,
  // /menu/ is a placeholder in the public graph. Service pickers are starter-owned.
  routePaths: [...pages.map(({ pathname }) => pathname), "/menu/", ...Object.keys(multiLocationRouteResolutions)],
  navigation: [
    nav("locations", "Locations"),
    nav("menu", "Menu"),
    nav("about", "About"),
    nav("contact", "Contact"),
    nav("order-online", "Order online", "button"),
    nav("reservations", "Reservations"),
    nav("waitlist", "Waitlist"),
  ],
  footerNavigation: [nav("locations", "Locations")],
  alerts: [],
  menus: [allDay, marketBrunch, riverSupper].map((menu) => normalizeMenu(menu)),
  locations: rawLocations.map(normalizeLocation),
  events: events.map(normalizeEvent),
  pressReleases: [],
};

export const multiLocationFooterFixture: SiteContent = {
  ...multiLocationSiteContent,
  pages: [...pages, visitGuide],
  routePaths: [...multiLocationSiteContent.routePaths, visitGuide.pathname],
};
