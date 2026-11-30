import assert from "node:assert/strict";
import test from "node:test";
import { menuCategoryFragments, sharedPageFragments } from "../src/lib/page-fragments";

test("keeps the original Starter's readable category fragments", () => {
  assert.deepEqual(menuCategoryFragments([
    "Appetizers",
    "Stacks, Waffles, and French",
    "Garden of Eat'n Specialties",
    "Salads & Healthier Options",
    "Sandwiches, Burgers & Entrées",
  ]), [
    "appetizers",
    "stacks-waffles-and-french",
    "garden-of-eat'n-specialties",
    "salads-and-healthier-options",
    "sandwiches-burgers-and-entrees",
  ]);
});

test("allocates unique fragments across menus and avoids existing page targets", () => {
  const used = new Set<string>([...sharedPageFragments, "private-events-form"]);
  assert.deepEqual(menuCategoryFragments(["Lunch", "Lunch 2", "Lunch", "Location"], used), [
    "lunch", "lunch-2", "lunch-3", "location-2",
  ]);
  assert.deepEqual(menuCategoryFragments(["Lunch", "Private Events Form", "🍽"], used), [
    "lunch-4", "private-events-form-2", "menu-category",
  ]);
});
