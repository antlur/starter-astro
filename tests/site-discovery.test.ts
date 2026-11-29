import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMenu } from "../src/lib/backstage/menus";
import { menuStructuredData, serializeJsonLd } from "../src/lib/structured-data";
import { collectLlmsLinks, renderLlmsTxt } from "../src/pages/llms.txt";
import { renderRobotsTxt } from "../src/pages/robots.txt";

test("serializes JSON-LD without a raw less-than character", () => {
  assert.equal(serializeJsonLd({ name: "</script>" }), '{"name":"\\u003c/script>"}');
});

test("menu JSON-LD uses local item overrides and only visible, unambiguous currency prices", () => {
  const menu = normalizeMenu({
    id: "menu",
    slug: "dinner",
    title: "Dinner",
    categories: [{
      id: "mains",
      title: "Mains",
      pricing_columns: ["Small", "Large"],
      items: [
        {
          id: "local",
          title: "Local dish",
          description: "<p>Local &amp; seasonal</p>",
          prices: [{ value: "12" }, { value: "$24.00" }, { label: "Special", value: "Market price" }],
          menu_item: { title: "Catalog dish", price: "18" },
        },
        { id: "hidden", title: "Hidden price dish", price_type: "hidden", price: "99" },
      ],
    }],
  });
  const schema = menuStructuredData(menu, "https://starter.example/menu/dinner/");
  const [local, hidden] = schema.hasMenuSection?.[0].hasMenuItem ?? [];
  assert.equal(schema["@type"], "Menu");
  assert.equal(local?.name, "Local dish");
  assert.equal(local?.description, "Local & seasonal");
  assert.deepEqual(local?.offers, [
    { "@type": "Offer", name: "Small", price: "12.00", priceCurrency: "USD" },
    { "@type": "Offer", name: "Large", price: "24.00", priceCurrency: "USD" },
  ]);
  assert.equal(hidden?.offers, undefined);
  assert.doesNotMatch(serializeJsonLd(schema), /Catalog dish|Market price|"99"/);
});

test("robots.txt blocks crawlers until the site is indexable", () => {
  assert.equal(renderRobotsTxt(false, "https://starter.example/sitemap-index.xml"), "User-agent: *\nDisallow: /\n");

  const indexable = renderRobotsTxt(true, "https://starter.example/sitemap-index.xml");
  assert.match(indexable, /^User-agent: \*\nAllow: \/\n/);
  for (const agent of ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"]) {
    assert.match(indexable, new RegExp(`User-agent: ${agent}\\nAllow: /`));
  }
  assert.match(indexable, /User-agent: CCBot\nDisallow: \/\n\nUser-agent: Bytespider\nDisallow: \/\n\nSitemap: https:\/\/starter\.example\/sitemap-index\.xml\n$/);
});

test("llms.txt lists the site summary and absolute location and menu URLs", () => {
  const site = new URL("https://starter.example");
  const links = collectLlmsLinks(site, {
    locationIndexPaths: ["/locations/"],
    locationRoutes: [
      { path: "/locations/main/", location: { name: "Main [Street]", isPublic: true, status: "open" } },
      { path: "/locations/draft/", location: { name: "Draft", isPublic: false, status: "draft" } },
    ],
    menuIndexPaths: ["/menu/"],
    menuRoutes: [
      { path: "/menu/all-day/", label: "All Day", menu: { title: "All Day", isPublished: true } },
      { path: "/menu/secret/", label: "Secret", menu: { title: "Secret", isPublished: false } },
    ],
  });
  const text = renderLlmsTxt({
    name: "Fieldwork Coffee",
    description: "Thoughtful coffee,\nand a place to land.",
    ...links,
  });

  assert.match(text, /^# Fieldwork Coffee\n\n> Thoughtful coffee, and a place to land\.\n/);
  assert.match(text, /- \[Locations\]\(https:\/\/starter\.example\/locations\/\)/);
  assert.match(text, /- \[Main Street\]\(https:\/\/starter\.example\/locations\/main\/\)/);
  assert.doesNotMatch(text, /Draft/);
  assert.match(text, /- \[Menus\]\(https:\/\/starter\.example\/menu\/\)/);
  assert.match(text, /- \[All Day\]\(https:\/\/starter\.example\/menu\/all-day\/\)/);
  assert.doesNotMatch(text, /Secret/);
  assert.equal(collectLlmsLinks(undefined, { locationIndexPaths: ["/locations/"], locationRoutes: [], menuIndexPaths: [], menuRoutes: [] }).locations.length, 0);
});
