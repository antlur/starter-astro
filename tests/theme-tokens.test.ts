import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateThemeTokenDeclarations } from "@antlur/backstage";
import { brandTokenNames, readThemeTokenDeclarations } from "../backstage.theme-tokens";
import { normalizeWebsite } from "../src/lib/backstage/content";
import { brandTokenNamesFromCss, resolveWebsiteDesignTokens, resolveWebsiteThemeTokens, themeDeclarationsFromCss } from "../src/lib/backstage/theme-tokens";

const backstageDesign = { designTokens: { source: "backstage" as const } };
const themeTokenDeclarations = readThemeTokenDeclarations();
const resolveDesign = (payload: unknown) => resolveWebsiteDesignTokens(payload, backstageDesign, brandTokenNames, readThemeTokenDeclarations);

const token = { label: "Action", type: "color", cssVariable: "--theme-color-action", default: "#abc" };
const website = (value?: unknown, palette: unknown[] = []) => ({
  theme: { colors: { palette } },
  theme_tokens: { tokens: { action: token }, values: { action: value } },
});
const fontDeclarations = {
  "body-font": { label: "Body", type: "font", cssVariable: "--theme-font-body", default: 'Inter, "Avenir Next", Avenir, sans-serif' },
  "heading-font": { label: "Headings", type: "font", cssVariable: "--theme-font-heading", default: 'Georgia, "Times New Roman", serif' },
  "navigation-font": { label: "Navigation", type: "font", cssVariable: "--theme-font-navigation", default: 'Inter, "Avenir Next", Avenir, sans-serif' },
} as const;
const semanticFontWebsite = (values: Record<string, unknown>, tokens: unknown = fontDeclarations) => ({
  font_families: [
    { name: " Body Sans ", value: "Arial, sans-serif" },
    { name: "Heading Serif", value: 'Georgia, "Times New Roman", serif' },
    { name: "Navigation Sans", value: '"Courier New", monospace' },
  ],
  theme_tokens: { tokens, values },
});

test("theme declarations derive defaults from the existing CSS and resolve brand and semantic aliases", () => {
  const brand = readFileSync(new URL("../src/styles/tokens/brand.css", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../src/styles/tokens/theme.css", import.meta.url), "utf8");
  const tokens = themeDeclarationsFromCss(brand, theme);
  assert.equal(tokens.action.default, "#294C3D");
  assert.deepEqual(tokens.link, { label: "Link", type: "color", cssVariable: "--theme-color-link", default: tokens.action.default });
  assert.equal(tokens["header-foreground"].default, "#FFFFFF");
  assert.equal(tokens["topbar-foreground"].default, tokens.foreground.default);
  assert.deepEqual(Object.entries(tokens).filter(([, declaration]) => declaration.type === "radius"), [
    ["button-radius", { label: "Button Radius", type: "radius", cssVariable: "--theme-radius-button", default: "6px" }],
  ]);
  assert.deepEqual(tokens["body-font"], fontDeclarations["body-font"]);
  assert.deepEqual(tokens["heading-font"], fontDeclarations["heading-font"]);
  assert.deepEqual(tokens["navigation-font"], fontDeclarations["navigation-font"]);
  assert.equal(brand, readFileSync(new URL("../src/styles/tokens/brand.css", import.meta.url), "utf8"));
});

test("unsupported CSS color expressions and broken references stop declaration sync before a write", () => {
  for (const css of [
    ":root { --theme-color-action: red; }",
    ":root { --theme-color-action: var(--missing); }",
    ":root { --theme-color-action: var(--theme-color-action); }",
  ]) assert.throws(() => themeDeclarationsFromCss(css), /hex color|cyclic/);
  assert.throws(() => themeDeclarationsFromCss(":root { --brand-font-body: serif; }"), /No semantic theme colors/);
});

test("CSS-derived declarations use the published SDK contract and its size limits", () => {
  assert.deepEqual(validateThemeTokenDeclarations(themeTokenDeclarations), themeTokenDeclarations);
  const tooMany = Array.from({ length: 129 }, (_, index) => `--theme-color-color-${index}: #fff;`).join(" ");
  assert.throws(() => themeDeclarationsFromCss(`:root { ${tooMany} }`), /at most 128/);
});

test("button radius accepts only bounded pixels and the pill preset in Backstage design mode", () => {
  const declaration = themeTokenDeclarations["button-radius"];
  const payload = (value: unknown, remote: unknown = declaration) => ({
    theme_tokens: {
      tokens: { action: token, "button-radius": remote },
      values: { action: "#123", "button-radius": value },
    },
  });
  for (const value of ["0px", "6px", "21px", "32px", "pill"]) {
    assert.deepEqual(resolveDesign(payload(value)), {
      "--theme-color-action": "#112233",
      "--theme-radius-button": value === "pill" ? "9999px" : value,
    });
    assert.deepEqual(normalizeWebsite(payload(value)).themeVariables, {});
  }
  for (const value of [undefined, "", null, 0, "33px", "1.5px", "6rem", "9999px", "0px;display:none", "palette:primary"]) {
    assert.deepEqual(resolveDesign(payload(value)), { "--theme-color-action": "#112233" });
  }
  for (const remote of [null, { ...declaration, type: "color" }, { ...declaration, cssVariable: "--theme-radius-card" }]) {
    assert.deepEqual(resolveDesign(payload("12px", remote)), { "--theme-color-action": "#112233" });
  }
  assert.equal(themeDeclarationsFromCss(":root { --theme-color-action: #fff; --theme-radius-button: 9999px; }")["button-radius"].default, "pill");
  assert.throws(() => themeDeclarationsFromCss(":root { --theme-color-action: #fff; --theme-radius-button: 99px; }"), /button radius/);
});

test("build resolves saved hex colors and palette tokens, including legacy palette names", () => {
  assert.deepEqual(resolveWebsiteThemeTokens(website("#123")), { "--theme-color-action": "#112233" });
  assert.deepEqual(resolveWebsiteThemeTokens(website("palette:primary", [{ token: "primary", name: "Brand", value: "#123456" } ])), { "--theme-color-action": "#123456" });
  assert.deepEqual(resolveWebsiteThemeTokens(website("palette:Brand Blue", [{ name: "Brand Blue", value: "#def" } ])), { "--theme-color-action": "#DDEEFF" });
  assert.deepEqual(normalizeWebsite(website("#fff"), backstageDesign).themeVariables, { "--theme-color-action": "#FFFFFF" });
});

test("explicit link color can darken text independently without pinning the default action alias", () => {
  const colors = (link: unknown) => ({
    theme: { colors: { palette: [{ token: "deep-green", value: "#113E34" }] } },
    theme_tokens: { tokens: themeTokenDeclarations, values: { link, action: "#fff", "primary-foreground": "#000" } },
  });
  const button = { "--theme-color-action": "#FFFFFF", "--theme-color-primary-foreground": "#000000" };
  assert.deepEqual(resolveDesign(colors("palette:deep-green")), { ...button, "--theme-color-link": "#113E34" });
  for (const value of [undefined, null, "", "palette:removed", "#123;display:none"]) {
    assert.deepEqual(resolveDesign(colors(value)), button);
  }
  assert.deepEqual(resolveWebsiteDesignTokens(colors("#113E34"), { designTokens: { source: "local" } }, brandTokenNames, readThemeTokenDeclarations), {});
});

test("removed palette colors, cleared overrides, and invalid values fall back to declaration defaults", () => {
  for (const value of [undefined, null, "", "palette:missing", "red", "#fff;display:none", "url(https://example.test)"]) {
    assert.deepEqual(resolveWebsiteThemeTokens(website(value)), { "--theme-color-action": "#AABBCC" });
  }
  assert.deepEqual(resolveWebsiteThemeTokens(website("palette:primary", [{ token: "primary", value: "url(evil)" }])), { "--theme-color-action": "#AABBCC" });
});

test("static builds emit only valid saved overrides and leave current CSS defaults and aliases intact", () => {
  for (const value of [undefined, null, "", "palette:missing", "red", "#fff;display:none"]) {
    assert.deepEqual(resolveWebsiteThemeTokens(website(value), themeTokenDeclarations), {});
    assert.deepEqual(normalizeWebsite(website(value), backstageDesign).themeVariables, {});
  }
  assert.deepEqual(resolveWebsiteThemeTokens(website("#123"), themeTokenDeclarations), { "--theme-color-action": "#112233" });
  assert.deepEqual(resolveWebsiteThemeTokens(website("palette:primary", [{ token: "primary", value: "#123456" }]), themeTokenDeclarations), { "--theme-color-action": "#123456" });
  assert.deepEqual(resolveWebsiteThemeTokens(website("palette:Brand Blue", [{ name: "Brand Blue", value: "#def" }]), themeTokenDeclarations), { "--theme-color-action": "#DDEEFF" });
  const background = {
    theme_tokens: {
      tokens: themeTokenDeclarations,
      values: { background: "#123456" },
    },
  };
  assert.deepEqual(normalizeWebsite(background, backstageDesign).themeVariables, { "--theme-color-background": "#123456" });
});

test("the active site rejects stale token keys and remote attempts to retarget local declarations", () => {
  for (const tokens of [
    { removed: { ...token, cssVariable: "--theme-color-removed" } },
    { action: { ...token, cssVariable: "--theme-color-background" } },
    { action: { ...token, cssVariable: "--brand-color-primary" } },
    { action: { ...token, type: "font" } },
  ]) {
    const payload = { theme_tokens: { tokens, values: { action: "#fff", removed: "#000" } } };
    assert.deepEqual(resolveWebsiteThemeTokens(payload, themeTokenDeclarations), {});
    assert.deepEqual(normalizeWebsite(payload, backstageDesign).themeVariables, {});
  }
});

test("local and omitted design sources ignore remote Brand and Theme without reading their properties", () => {
  const payload = { get theme() { throw new Error("Local mode must not read remote design."); } };
  for (const config of [{}, { designTokens: {} }, { designTokens: { source: "local" as const } }]) {
    assert.deepEqual(resolveWebsiteDesignTokens(payload, config, brandTokenNames, () => { throw new Error("Local CSS must not be validated against the CMS color contract."); }), {});
  }
  assert.deepEqual(normalizeWebsite(website("#fff")).themeVariables, {});
});

test("Backstage mode pulls explicit Brand colors and fonts even without theme declarations", () => {
  const payload = {
    theme: { colors: { primary: "#ff0000", palette: [{ token: "primary", value: "#123" }, { name: "Secondary", value: "#abc" }] } },
    font_families: [{ name: "display", value: '"Example Serif", Georgia, serif' }, { name: "body", value: "Arial, sans-serif" }],
  };
  const expected = {
    "--brand-color-primary": "#112233", "--brand-color-secondary": "#AABBCC",
    "--brand-font-display": '"Example Serif", Georgia, serif', "--brand-font-body": "Arial, sans-serif",
  };
  assert.deepEqual(resolveDesign(payload), expected);
  assert.deepEqual(normalizeWebsite(payload, backstageDesign).themeVariables, expected);
  assert.deepEqual(resolveDesign({ theme: { colors: { primary: "#ff0000" } } }), {});
});

test("semantic font overrides resolve trimmed Branding names to validated family stacks", () => {
  const payload = semanticFontWebsite({
    "body-font": "font:Body Sans",
    "heading-font": "font:Heading Serif",
    "navigation-font": "font:Navigation Sans",
  });
  const expected = {
    "--theme-font-body": "Arial, sans-serif",
    "--theme-font-heading": 'Georgia, "Times New Roman", serif',
    "--theme-font-navigation": '"Courier New", monospace',
  };

  assert.deepEqual(resolveWebsiteThemeTokens(payload, themeTokenDeclarations), expected);
  assert.deepEqual(resolveDesign(payload), expected);
  assert.deepEqual(normalizeWebsite(payload, backstageDesign).themeVariables, expected);
});

test("semantic font overrides ignore invalid, orphaned, remapped, and local values", () => {
  for (const value of [undefined, "", "font:Missing", "Arial, sans-serif", "var(--brand-font-body)", "font: Body Sans", "font:Body Sans ", "font:Body Sans\n"]) {
    assert.deepEqual(resolveDesign(semanticFontWebsite({ "body-font": value })), {});
  }
  assert.deepEqual(resolveDesign({
    ...semanticFontWebsite({ "removed-font": "font:Body Sans" }),
    theme_tokens: {
      tokens: { "removed-font": { ...fontDeclarations["body-font"], cssVariable: "--theme-font-body" } },
      values: { "removed-font": "font:Body Sans" },
    },
  }), {});
  for (const remote of [
    { ...fontDeclarations["body-font"], type: "color" },
    { ...fontDeclarations["body-font"], cssVariable: "--theme-font-heading" },
    { ...fontDeclarations["body-font"], cssVariable: "--theme-color-action" },
  ]) {
    assert.deepEqual(resolveDesign(semanticFontWebsite({ "body-font": "font:Body Sans" }, { "body-font": remote })), {});
  }
  assert.deepEqual(resolveDesign({
    ...semanticFontWebsite({ "body-font": "font:Body Sans" }),
    font_families: [{ name: "Body Sans", value: "var(--unsafe)" }],
  }), {});

  const local = semanticFontWebsite({ "body-font": "font:Body Sans" });
  assert.deepEqual(resolveWebsiteDesignTokens(local, { designTokens: { source: "local" } }, brandTokenNames, readThemeTokenDeclarations), {});
  assert.deepEqual(normalizeWebsite(local, { designTokens: { source: "local" } }).themeVariables, {});
});

test("normal Headless loads only allowlisted Adobe stylesheets for a resolved semantic font", () => {
  const kit = "https://use.typekit.net/example.css";
  const secondKit = "https://use.typekit.net/abc123.css";
  const payload = {
    ...semanticFontWebsite({ "body-font": "font:Body Sans", "heading-font": "font:Missing" }),
    font_urls: [
      ` ${kit} `, kit, secondKit, "https://use.typekit.net/example.js", "http://use.typekit.net/example.css",
      "https://use.typekit.net.evil.test/example.css", "https://use.typekit.net/example.css?x=1", null,
    ],
  };
  const headless = normalizeWebsite(payload, backstageDesign);
  assert.deepEqual(headless.themeVariables, { "--theme-font-body": "Arial, sans-serif" });
  assert.deepEqual(headless.fontStylesheets, [kit, secondKit]);

  const withoutResolvedFont = normalizeWebsite({
    ...payload,
    theme_tokens: { tokens: fontDeclarations, values: { "body-font": "Arial, sans-serif" } },
  }, backstageDesign);
  assert.equal(withoutResolvedFont.fontStylesheets, undefined);
});

test("Brand fills local slots while saved semantic overrides win and unsaved aliases remain in CSS", () => {
  const payload = { ...website("#456"), theme: { colors: { palette: [{ token: "primary", value: "#123" }] } } };
  assert.deepEqual(resolveDesign(payload), { "--brand-color-primary": "#112233", "--theme-color-action": "#445566" });
  assert.deepEqual(resolveDesign({ ...payload, theme_tokens: { ...payload.theme_tokens, values: {} } }), { "--brand-color-primary": "#112233" });
  assert.deepEqual(resolveDesign(website("palette:missing")), {});
});

test("legacy previews only use allowed Brand palette entries and explicit Theme values for color", () => {
  const payload = {
    ...website("palette:primary"),
    theme: { colors: {
      palette: [{ token: "primary", value: "#abc" }], primary: "#123", primaryForeground: "#fff",
      card: "#eee", background: "#fff", mutedForeground: "#777", footerLocation: "#135",
      topbar: "#222", headerForeground: "#345", footerForeground: "#fff;display:none",
      tertiary: "#876", "header;position": "#fff",
    } },
  };
  assert.deepEqual(normalizeWebsite(payload, backstageDesign, true).themeVariables, {
    "--brand-color-primary": "#AABBCC",
    "--theme-color-action": "#AABBCC",
  });
  assert.deepEqual(normalizeWebsite({ theme: payload.theme }, backstageDesign, true).themeVariables, {
    "--brand-color-primary": "#AABBCC",
  });
  assert.deepEqual(normalizeWebsite(payload, {}, true).themeVariables, {});
});

test("legacy fonts use the saved body, heading, and navigation roles and load only Adobe project CSS", () => {
  const kit = "https://use.typekit.net/example.css";
  const payload = {
    font_families: [{ name: "default", value: "gelica, serif" }, { name: "nav-item", value: "Arial, sans-serif" }],
    font_urls: [
      kit, ` ${kit} `, "https://use.typekit.net/example.js", "http://use.typekit.net/example.css",
      "https://use.typekit.net.evil.test/example.css", "https://use.typekit.net@evil.test/example.css",
      "https://use.typekit.net:443/example.css", "https://use.typekit.net/example.css?x=1", null,
    ],
  };
  const legacy = normalizeWebsite(payload, backstageDesign, true);
  assert.deepEqual(legacy.themeVariables, {
    "--brand-font-body": "gelica, serif",
    "--brand-font-display": "gelica, serif",
    "--theme-font-navigation": "Arial, sans-serif",
  });
  assert.deepEqual(legacy.fontStylesheets, [kit]);
  assert.deepEqual(normalizeWebsite(payload, {}, true).fontStylesheets, []);
  assert.equal(normalizeWebsite(payload, backstageDesign).fontStylesheets, undefined);
  assert.deepEqual(normalizeWebsite({
    ...payload,
    font_families: [
      ...payload.font_families, { name: "heading", value: "Georgia, serif" },
      { name: "display", value: "Times, serif" }, { name: "body", value: "system-ui" },
    ],
  }, backstageDesign, true).themeVariables, {
    "--brand-font-display": "Times, serif", "--brand-font-body": "system-ui", "--theme-font-navigation": "Arial, sans-serif",
  });
  assert.deepEqual(normalizeWebsite({
    font_families: [{ name: "default", value: "var(--unsafe)" }, { name: "heading", value: "Georgia, serif" }],
  }, backstageDesign, true).themeVariables, { "--brand-font-display": "Georgia, serif" });
});

test("Brand mappings are allowlisted by CSS, not palette order or arbitrary API property names", () => {
  assert.deepEqual(brandTokenNamesFromCss(":root { --brand-color-special: #abc; --brand-font-caption: serif; --ui-radius-sm: 1px; }"), ["--brand-color-special", "--brand-font-caption"]);
  const palette = [
    { name: "Primary", value: "#000" }, { token: "primary", value: "#123" }, { token: "primary", value: "#456" },
    { token: "unknown", value: "#fff" }, { token: "--ui-radius-sm", value: "#fff" }, { token: "bad;color", value: "#fff" },
  ];
  assert.deepEqual(resolveDesign({ theme: { colors: { palette } } }), { "--brand-color-primary": "#112233" });
  assert.deepEqual(resolveDesign({ font_families: [{ name: "--brand-font-display", value: "Georgia, serif" }, { name: "navigation", value: "Arial" }] }), { "--brand-font-display": "Georgia, serif" });
  assert.deepEqual(resolveDesign({ font_families: [{ name: "heading", value: "Georgia, serif" }] }), { "--brand-font-display": "Georgia, serif" });
});

test("invalid remote Brand values and malformed collections leave CSS defaults intact", () => {
  for (const value of [null, "", "red", "#fff;display:none", "url(evil)", "</style>"]) {
    assert.deepEqual(resolveDesign({ theme: { colors: { palette: [{ token: "primary", value }] } } }), {});
  }
  for (const value of [null, "", "inherit", "unset", "revert-layer", "Arial; color:red", "url(evil)", "var(--ui-font)", "Arial/*bad*/", "Arial\nserif", '"Unclosed', "</style><script>bad</script>"]) {
    assert.deepEqual(resolveDesign({ font_families: [{ name: "body", value }] }), {});
  }
  for (const payload of [{}, { theme: null, font_families: {} }, { theme: { colors: { palette: [null, [], {}] } }, font_families: [null, [], {}] }]) assert.deepEqual(resolveDesign(payload), {});
});

test("sites without declarations retain their CSS defaults and orphan overrides do not create variables", () => {
  assert.deepEqual(resolveWebsiteThemeTokens({}), {});
  assert.deepEqual(resolveWebsiteThemeTokens({ theme_tokens: { tokens: {}, values: { removed: "#fff" } } }), {});
  assert.deepEqual(resolveWebsiteThemeTokens({ theme_tokens: { tokens: [] } }), {});
});

test("malformed declarations cannot inject CSS or override site-owned brand, font, and interface properties", () => {
  for (const patch of [
    { cssVariable: "--brand-color-primary" }, { cssVariable: "--theme-font-body" },
    { cssVariable: "--ui-radius-md" }, { cssVariable: "--theme-color-action;color:red" },
    { default: "</style><script>bad</script>" }, { type: "font" },
  ]) {
    assert.deepEqual(resolveWebsiteThemeTokens({ theme_tokens: { tokens: { action: { ...token, ...patch } }, values: {} } }), {});
  }
});
