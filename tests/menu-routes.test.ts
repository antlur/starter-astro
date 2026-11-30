import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMenu } from "../src/lib/backstage/menus";
import { branchMenuLandingTarget, menuLocationScopeForRoute, menuRoutesForLocation, uniqueMenuRoutes } from "../src/site/menu-routes";

test("shows one link per menu and keeps the current alias selected", () => {
  const firstMenu = normalizeMenu({ id: "menu-1", title: "All Day", slug: "all-day", categories: [] });
  const secondMenu = normalizeMenu({ id: "menu-2", title: "Dinner", slug: "dinner", categories: [] });
  const routes = [
    { path: "/menu/", label: "Menu", menu: firstMenu },
    { path: "/menu/all-day/", label: "All Day", menu: firstMenu },
    { path: "/menu/dinner/", label: "Dinner", menu: secondMenu },
  ];

  assert.deepEqual(uniqueMenuRoutes(routes).map(({ path }) => path), ["/menu/", "/menu/dinner/"]);
  assert.deepEqual(uniqueMenuRoutes(routes, "/menu/all-day/").map(({ path }) => path), [
    "/menu/all-day/",
    "/menu/dinner/",
  ]);
});

test("keeps shared menu order stable when the current route is a later alias", () => {
  const firstMenu = normalizeMenu({ id: "menu-1", title: "All Day", slug: "all-day", categories: [] });
  const secondMenu = normalizeMenu({ id: "menu-2", title: "Dinner", slug: "dinner", categories: [] });
  const routes = [
    { path: "/menus/early/", label: "Early", menu: firstMenu },
    { path: "/menus/dinner/", label: "Dinner", menu: secondMenu },
    { path: "/menus/late/", label: "Late", menu: firstMenu },
  ];

  assert.deepEqual(uniqueMenuRoutes(routes).map(({ path }) => path), [
    "/menus/early/",
    "/menus/dinner/",
  ]);
  assert.deepEqual(uniqueMenuRoutes(routes, "/menus/late/").map(({ path }) => path), [
    "/menus/late/",
    "/menus/dinner/",
  ]);
});

test("scopes nested menu selectors to the location path and its assigned menus", () => {
  const shared = normalizeMenu({ id: "shared", title: "All Day", slug: "all-day", categories: [] });
  const northLunch = normalizeMenu({ id: "north-lunch", title: "Lunch", slug: "lunch", categories: [] });
  const southDinner = normalizeMenu({ id: "south-dinner", title: "Dinner", slug: "dinner", categories: [] });
  const locations = [
    { id: "north", menuIds: [shared.id, northLunch.id] },
    { id: "south", menuIds: [shared.id, southDinner.id] },
  ];
  const locationRoutes = [
    { path: "/locations/north/", location: locations[0] },
    { path: "/locations/south/", location: locations[1] },
  ];
  const routes = [
    { path: "/locations/north/menu/all-day/", label: "All Day", menu: shared },
    { path: "/locations/south/menu/all-day/", label: "All Day", menu: shared },
    { path: "/locations/north/menu/lunch/", label: "Lunch", menu: northLunch },
    { path: "/locations/south/menu/dinner/", label: "Dinner", menu: southDinner },
  ];
  const currentPath = "/locations/north/menu/all-day/";
  const scope = menuLocationScopeForRoute(currentPath, shared.id, locations, locationRoutes);

  assert.deepEqual(menuRoutesForLocation(routes, currentPath, scope).map(({ path }) => path), [
    currentPath,
    "/locations/north/menu/lunch/",
  ]);
});

test("branch menu switches prefer explicit nested details and keep the active landing", () => {
  const food = normalizeMenu({ id: "food", title: "Food", slug: "food", categories: [] });
  const beverage = normalizeMenu({ id: "beverage", title: "Beverage", slug: "beverage", categories: [] });
  const branch = "/locations/north/";
  const landing = branch + "menu/";
  const foodDetail = landing + "food/";
  const beverageDetail = landing + "beverage/";
  const otherBranch = "/locations/south/";
  const scope = { path: branch, locationId: "north", menuIds: [food.id, beverage.id], otherLocationPaths: [otherBranch] };
  const routes = [
    { path: landing, label: "Food", menu: food, locationId: "north" },
    { path: otherBranch + "menu/food/", label: "Other Food", menu: food, locationId: "south" },
    { path: foodDetail, label: "Food", menu: food, locationId: "north" },
    { path: beverageDetail, label: "Beverage", menu: beverage, locationId: "north" },
  ];
  const paths = (candidates: typeof routes, current: string) =>
    menuRoutesForLocation(candidates, current, scope).map(({ path }) => path);

  assert.deepEqual(paths(routes, beverageDetail), [foodDetail, beverageDetail]);
  assert.deepEqual(paths(routes, landing), [landing, beverageDetail]);
  assert.deepEqual(paths(routes.filter(({ path }) => path !== foodDetail), beverageDetail), [landing, beverageDetail]);
});

test("only redirects a branch landing with one proven detail for the first published menu", () => {
  const menu = (id: string, published_at: string | null = "2020-01-01") =>
    normalizeMenu({ id, title: id, slug: id, published_at, categories: [] });
  const food = menu("food");
  const beverage = menu("beverage");
  const draft = menu("draft", null);
  const branch = { path: "/locations/north/", location: { id: "north", menuIds: [draft.id, food.id, beverage.id] } };
  const landing = { path: branch.path + "dining/", locationId: "north", menu: food, label: "First menu" };
  const detail = { ...landing, path: landing.path + "dishes/" };
  const other = { ...landing, path: landing.path + "drinks/", menu: beverage };
  const unpublished = { ...landing, path: landing.path + "draft/", menu: draft };
  const redirect = (routes: typeof detail[], source = landing, location = branch) =>
    branchMenuLandingTarget(source, location, routes);

  assert.equal(redirect([landing, detail, other, unpublished]), detail.path);
  assert.equal(redirect([landing, detail, unpublished]), null);
  assert.equal(redirect([landing, other]), null);
  assert.equal(redirect([landing, detail, { ...other, locationId: "south" }]), null);
  assert.equal(redirect([landing, detail, { ...other, path: "/locations/north/other/" }]), null);
  assert.equal(redirect([landing, detail, other, { ...detail, path: landing.path + "second-alias/" }]), null);
  for (const unsafe of ["%2e%2e/", "dishes%2Fencoded/", "dishes%5Cencoded/"]) {
    assert.equal(redirect([landing, { ...detail, path: landing.path + unsafe }, other]), null);
  }
  assert.equal(redirect([landing, detail, other], { ...landing, locationId: "south" }), null);
  assert.equal(redirect([landing, detail, other], detail), null);
  assert.equal(redirect([landing, detail, other], landing, { ...branch, location: { ...branch.location, menuIds: [beverage.id, food.id] } }), null);
});

test("omits cross-location menu choices for an ambiguous root menu route", () => {
  const shared = normalizeMenu({ id: "shared", title: "All Day", slug: "all-day", categories: [] });
  const northLunch = normalizeMenu({ id: "north-lunch", title: "Lunch", slug: "lunch", categories: [] });
  const southDinner = normalizeMenu({ id: "south-dinner", title: "Dinner", slug: "dinner", categories: [] });
  const locations = [
    { id: "north", menuIds: [shared.id, northLunch.id] },
    { id: "south", menuIds: [shared.id, southDinner.id] },
  ];
  const locationRoutes = [
    { path: "/locations/north/", location: locations[0] },
    { path: "/locations/south/", location: locations[1] },
  ];
  const routes = [
    { path: "/menu/all-day/", label: "All Day", menu: shared },
    { path: "/locations/north/menu/lunch/", label: "Lunch", menu: northLunch },
    { path: "/locations/south/menu/dinner/", label: "Dinner", menu: southDinner },
  ];
  const currentPath = "/menu/all-day/";
  const scope = menuLocationScopeForRoute(currentPath, shared.id, locations, locationRoutes);

  assert.deepEqual(menuRoutesForLocation(routes, currentPath, scope).map(({ path }) => path), [currentPath]);
});

test("allows root-level menu switching when the current menu belongs to one location", () => {
  const lunch = normalizeMenu({ id: "lunch", title: "Lunch", slug: "lunch", categories: [] });
  const dinner = normalizeMenu({ id: "dinner", title: "Dinner", slug: "dinner", categories: [] });
  const locations = [{ id: "north", menuIds: [lunch.id, dinner.id] }];
  const locationRoutes = [{ path: "/locations/north/", location: locations[0] }];
  const routes = [
    { path: "/menu/lunch/", label: "Lunch", menu: lunch },
    { path: "/menu/dinner/", label: "Dinner", menu: dinner },
  ];
  const currentPath = "/menu/lunch/";
  const scope = menuLocationScopeForRoute(currentPath, lunch.id, locations, locationRoutes);

  assert.deepEqual(menuRoutesForLocation(routes, currentPath, scope).map(({ path }) => path), [
    currentPath,
    "/menu/dinner/",
  ]);
});

test("prefers the detail in an unambiguous account-wide menu pair for a location-scoped switcher", () => {
  const food = normalizeMenu({ id: "food", title: "Food", slug: "food", published_at: "2026-01-01", categories: [] });
  const drinks = normalizeMenu({ id: "drinks", title: "Drinks", slug: "drinks", published_at: "2026-01-01", categories: [] });
  const scope = { path: "/location/", locationId: "north", menuIds: [food.id, drinks.id], otherLocationPaths: ["/south/"] };
  const landing = { path: "/menus/", menu: food, label: "Food" };
  const detail = { ...landing, path: "/menus/food/" };
  const current = { path: "/menus/drinks/", menu: drinks, label: "Drinks" };
  const paths = (routes: typeof landing[], path = current.path) =>
    menuRoutesForLocation(routes, path, scope).map((route) => route.path);

  assert.deepEqual(paths([landing, detail, current]), [detail.path, current.path]);
  assert.deepEqual(paths([detail, landing, current]), [detail.path, current.path]);
  assert.deepEqual(paths([landing, detail, current], landing.path), [landing.path, current.path]);
  assert.deepEqual(paths([landing, detail, { ...detail, path: "/menu/food/" }, current]), [current.path]);
  for (const path of ["/alternate/food/", "/menus/special/food/", "/menus/food%2Fspecial/", "/menus/%2e%2e/"]) {
    assert.deepEqual(paths([landing, { ...detail, path }, current]), [current.path]);
  }
  const unpublished = { ...detail, menu: { ...food, isPublished: false } };
  assert.deepEqual(paths([landing, unpublished, current]), [current.path]);
  assert.deepEqual(paths([current, { ...detail, path: "/south/food/" }]), [current.path]);
});
