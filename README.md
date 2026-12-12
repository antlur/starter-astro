# Backstage Astro projects

| Starting point | Use it for |
| --- | --- |
| Repository root (instructions below) | The existing restaurant template, including its blocks, layouts and setup manifest. |
| [Blank starter](starters/blank/README.md) | Custom sites starting with a page shell and no predefined content blocks. |
| [SDK website helpers](https://github.com/antlur/backstage-npm#website-builds) | Shared build-time SDK access and canonical CMS page resolution via `@antlur/backstage/website`. |

The split is staged here so existing sites and pinned setup commits continue to work.
Both apps install the SDK independently. Upgrade the SDK in each app to pick up shared changes.
Blocks, layouts, module routes and the restaurant setup manifest remain application-owned.

## Restaurant template

A custom-site starting point using Astro and the framework-neutral Backstage SDK. Backstage owns the canonical public content routes, editable content, and media. Astro owns route templates, layouts, block renderers, and site-specific routes not represented in Backstage's graph.

The site builds to static HTML. The SDK runs only during the build, so API credentials are not sent to visitors. A content change requires a new build and deploy; cache-only publishing is not implemented in this starter.

For the shortest path from a new clone to a local site, see [New Site Quickstart](NEW_SITE_QUICKSTART.md).

## Requirements

- Node.js 22.23.4 or newer
- A Backstage account with its website configured for Headless rendering
- A read-only Backstage API key and account ID for API builds

## Local setup

Install dependencies with npm ci. Copy .env.example to .env and leave BACKSTAGE_SOURCE=fixture for the sample site. The fixture includes a Happenings blueprint index and location-nested entry route to preview generic route rendering and public-entry filtering. Start the dev server with npm run dev.

To build and preview the static site, run npm run build and then npm run preview. The sample fixture is also used in CI, so validation does not need Backstage credentials.

## Backstage content

Set BACKSTAGE_SOURCE=api, BACKSTAGE_API_KEY, BACKSTAGE_ACCOUNT_ID, and optionally BACKSTAGE_API_URL to build from an account. The default API URL is https://bckstg.app/api. `BACKSTAGE_PAGE_MODE` defaults to `headless`. Keep the API key in the build environment's secret store; never add it to client-side code or a public-prefixed environment variable.

The starter reads the generic Websites, Pages, route graph, and Navigation APIs through @antlur/backstage. It does not use Frontstage endpoints. For now, an account must have exactly one website because the SDK Pages method does not yet filter pages by website. Page blocks must use the Headless shape with id, type, optional variant, and fields. A mismatch stops the build with an actionable error rather than silently dropping content.

Social profiles are website-level settings, not page blocks. Configured social links render as accessible icon links in the global footer only when Backstage provides a valid HTTPS URL. A platform name without a URL is omitted rather than shown as a nonfunctional link.

Published Backstage alerts render only when their schedule and route targeting match the current page. Banners appear above the site header; pop-ups use an accessible dialog and honor the center or bottom-right position. Alert publication, schedule, and route visibility are evaluated at build time, so changes appear with the next build/deploy. On small screens, the first navigation item styled as a button becomes the persistent action; the website CTA is used only when no navigation button exists.

Configure the website for **Headless** rendering in Backstage Settings. Backstage's canonical website route graph controls which CMS-backed routes are generated; Astro owns the route templates and renderers. Pages are matched by their `pathname`, so nested pages and future CMS pages are included without duplicating the route list in the app. Pages outside the graph are not published. Routable blueprint index and entry routes are resolved at build time through the SDK and rendered with a generic field renderer; canonical paths come from Backstage, and collection links only include entries present in the public route graph. The starter renders generated Events, Location, Menu, and Press routes only when their canonical paths are present in the route graph; missing records stay unhandled rather than leaking unlisted content. Do not enable the legacy **Application owned** routing mode as a Starter prerequisite. For site-specific routes that are not represented in Backstage's graph, add paths to `applicationRoutePaths` in `src/site/routes.ts` and implement Astro page files. Duplicate paths are rejected except where Backstage exposes the Events index alongside a CMS page at `/events`; in that confirmed case, the generated system route owns the public path. Unhandled routes are reported during non-indexable builds and fail an indexable production build, preventing module routes from silently shipping as 404s.

Navigation is read from Backstage. If the account has exactly one navigation, the starter uses it. If there are multiple, set `BACKSTAGE_NAVIGATION_ID` to select one. With no saved navigation, the site shows no page links; create a curated navigation in Backstage before launch. The setup check reports this as an incomplete prerequisite.

## Multi-location restaurant sites

Follow the [standard restaurant launch runbook](RESTAURANT_LAUNCH.md) to set up a shared-template site without changing source files. Set `BACKSTAGE_SITE_PROFILE=restaurant` in the site build and setup environment to opt into the restaurant page recipe, launch checks, and Backstage-managed design. The generic starter stays local-first when the variable is unset.

Use one Backstage website with multiple public Location records. Assign published menus to the appropriate locations and configure ordering, delivery, reservation and waitlist URLs on the location records. Location pages show their own menus, services, named weekly schedules and dated exceptions. Set location time zones for date-based hours. Public pages are static: changes and the removal of past exceptions are reflected on the next build.

Set **Email Signup URL** on a public Location to add its hosted signup link to
that branch page. Use the provider's HTTPS URL; the link opens in a new tab
without embedding or submitting a form. This is separate from a site-wide
Email Club page or footer signup.

Set **Settings → General → Footer → Location & Hours** in Backstage for a headless website. **Show** adds the branded section to the shared footer: full hours and a map or photo for one location, or a compact directory for multiple locations. **Hide** removes the automatic section, not Locations blocks. **Default** retains the previous single-location fallback. The site-wide footer skips published pages that render an unfiltered Locations block or a generated location view. An authored Locations block filtered by service does not replace the footer.

The website resource exposes an optional `location_hours_footer` field (`show` or `hide`). Missing or unknown values use Default. The footer uses published location and menu routes, and a location-scoped menu footer uses that branch.

Set `SITE_LOCATION_CARD_DESCRIPTIONS=false` in a site's build environment to hide descriptions on directory and visit-panel cards while keeping the copy on individual location pages.

Set `SITE_LOCATION_ORDER` to a comma-separated list of Backstage location slugs (for example, `oak-brook,libertyville`) to show those branches first in the footer, Locations, and service choosers. Other branches stay alphabetical. Unknown slugs are ignored; this does not change which locations are eligible for a service or published as routes.

Set `SITE_LOCATION_CARD_SERVICES=waitlist` to show direct waitlist actions on general location cards, including the compact footer. The supported values are `ordering`, `delivery`, `reservation`, and `waitlist` (comma-separated). Only valid selections and links already configured for that branch appear. This never hides a branch or changes dedicated service pages. Leave the setting blank to keep the default actions and compact footer.

Use a public location's **Status Text** in Backstage for a short notice such as
"Now Open." It appears with that branch in directory, visit, and service
cards. Leave the field blank to omit the notice; it does not change the
location's publication, hours or services.

Choose **Photo Grid** on an authored Locations service block to show each
branch's saved featured photo. The photo links to the first eligible service
provider; Order Online prefers pickup when available. The explicit service
buttons still expose every configured provider. For a multi-location website
with the shared Location & Hours footer enabled, set
`SITE_LOCATION_FOOTER_LAYOUT=photo-grid` to show linked branch photos there.
The compact footer remains the default.

Use the Backstage Locations directory in navigation. With the restaurant profile and multiple routable locations, a generated brand-level `/menu/` opens the location chooser instead of choosing the first branch. Authored pages, application routes, location-owned aliases, and explicit menu links at that path keep their ownership. Existing `/menus-by-location/` links keep working. Add `/order-online/`, `/delivery/`, `/reservations/` or `/waitlist/` to Backstage navigation to link to a Starter chooser: it is built only when it does not replace an existing route and at least one public, routable location has that service. To send visitors straight to a provider for a single-location site, configure that URL in navigation. No provider accounts or API access are needed for these links.

The standard `/contact/` page lists existing location contact options alongside authored blocks. It does not enable or configure forms. Hero and location photos with dimensions from Backstage's public media CDN receive responsive WebP renditions at build time; images from other sources retain their original URLs.

For a synthetic, five-location preview, run:

```sh
BACKSTAGE_SOURCE=fixture BACKSTAGE_FIXTURE=multi-location BACKSTAGE_SITE_PROFILE=restaurant SITE_INDEXABLE=false npm run build
BACKSTAGE_SITE_PROFILE=restaurant node scripts/assert-multi-location-site.mjs preview
npm run preview
```

Omit `BACKSTAGE_FIXTURE` to use the normal single-location fixture.

## Blocks and layouts

Each built-in block lives in `src/blocks/<slug>/` with its `manifest.json` and Astro renderer together. The manifest is the block's Backstage editing contract; the explicit renderer map in `src/components/BlockRenderer.astro` connects its slug to local Astro code. An unregistered block or unsupported variant fails the build until its renderer is implemented. The shared site shell lives in `src/layouts/SiteLayout.astro` and is not a Backstage-assignable page layout.

Block manifests under `src/blocks/**/manifest.json` are recursively discovered for both Backstage sync and build validation. Application-defined blocks need a local semantic manifest and an explicit Astro renderer in `src/components/BlockRenderer.astro`; they do not need a PHP block class.

The starter includes Hero, Video Hero, Rich Text, Image, Image Gallery, Image Link Grid, Media with Text, Card Grid, Call to Action, Menu, Upcoming Events, Featured Event, Featured Press, Recent Press, Instagram Feed, and Contact Form blocks. Featured Event, Featured Press, and Recent Press select records with public routes at build time and hide when no eligible record exists. Mark items as featured in Backstage; the blocks reuse the record copy and media. Video Hero is a distinct background-video pattern with a poster image, reduced-motion handling, and an explicit play/pause control. Image Link Grid is for linked image tiles with accessible labels; use Image Gallery for unlinked images and Card Grid for items with visible text. Menu selects and renders canonical Backstage menu data. Call to Action and Hero support multiple action links. Image and card media use accessible alt text and responsive rendering; Image Gallery can show full images without cropping, and Card Grid supports optional links. The Contact Form block selects an existing Backstage form, reads its configured fields during the static build, and submits to Backstage's existing public form endpoint. It supports configured field types, file uploads, inline success/error messages, and reCAPTCHA v3 when the form definition includes a site key. Editorial blocks sanitize rich-text fields before rendering; do not pass CMS HTML directly to set:html.

Block schemas for Backstage's headless editor live beside the renderers in `src/blocks/<slug>/manifest.json`. The Starter owns these definitions; SDK 2.0 and later validate and sync them without a bundled catalog. Run `npm run setup` for a read-only account check and block-sync preview. After enabling CMS Custom Blocks, run `npm run setup -- --apply` with an account token that can manage blocks. Keep this token separate from the read-only build token. Sync checks identities and slugs and refuses to overwrite unregistered blocks; adopt one only after review with `npm run sync:blocks -- --adopt-unregistered=hero`. API builds verify that each used block matches its local manifest. For local Backstage certificates, set `NODE_OPTIONS=--use-system-ca` in the shell before starting setup or build. Do not disable TLS verification.

Use Contact Form's optional **Section anchor** field to preserve or share a direct link. Enter the ID without a leading `#` (for example, `private-events-form`), then link to `/private-events/#private-events-form`. IDs are case-sensitive and cannot contain whitespace, repeat on the same page, or use a reserved site ID such as `main-content` or `location`. Existing accounts can keep building with the older Contact Form definition; review and sync the updated block to add the field in Backstage.

Image Gallery is a static grid by default. Choose **Open photos in a viewer** under **Photo viewing** to let visitors browse the full images without leaving the page; without JavaScript, the thumbnails still link to the originals. Review and sync the updated definition to use this option on an existing Headless account.

Use Menu Special for a single featured dish outside the menu catalog. Add one block per dish to control their order. Each has a title, a description, an optional image, and a price label that displays as entered (for example, `$25` or `Market price`). Legacy Preview maps saved Simple Menu Item blocks to this same renderer.

Run `npm run setup -- --readiness` for an explicit, read-only account readiness check. It exits nonzero for missing required setup, including an ambiguous website selection, disabled Custom Blocks, missing SDK contracts, block-sync drift, missing Home/root routes, invalid navigation selection, a Header Navigation whose usable links are all removed by the rendered route graph, contact-form blocks with invalid or unrenderable form definitions, unsupported or unsynced page blocks, and incompatible assigned layouts. Its output separates blockers from optional warnings and manual launch gates. The command does not write to Backstage and cannot verify the rendering mode, branding/SEO/content quality, contact-form recipients or delivery, or production hosting behavior; form recipient, reCAPTCHA/spam handling, and delivery remain manual checks, and a `READY` result is not launch approval. Do not combine `--readiness` with `--apply`, `--site`, or contact-form setup options.

Use `npm run --silent setup -- --readiness --json` in launch tooling. It writes one JSON object with `schemaVersion: 1`, `status` (`ready` or `blocked`), `websiteName`, `details`, `blockers`, `warnings`, and `manualGates`. A completed check exits 0 when ready or 1 when blocked; both return a report. Argument and setup errors are reported on stderr instead. Consume the report even on a nonzero exit and review the manual gates separately.

To create a generic site skeleton, first sync block definitions with `npm run setup -- --apply`. Then review the page plan with `npm run setup -- --site`; after checking it, use `npm run setup -- --site --apply` to create only missing Home and About pages. Page initialization refuses to run while block definitions need syncing. Existing pages are preserved. New pages are immediately part of the account's CMS route graph and may appear in the next site build; the API does not provide draft creation. This flow does not change website settings or navigation. Curate navigation links in Backstage after setup because the current API does not support writing navigation items. Branding, media, SEO metadata, and module-specific content remain manual.

The Contact page is optional and is created only when a configured form is selected. Verify its fields, recipient, reCAPTCHA, and spam settings in Backstage, then pass `--contact-form-id <id> --confirm-contact-form-recipient` to the setup command. The API can confirm that the form has fields but cannot verify recipient or delivery behavior; no test submission is sent by setup.

The Upcoming Events block reads events from Backstage at build time and requires the Engagement Events module. It renders only future or in-progress events, ordered by start time. Generated event detail pages are limited to event slugs in the public route graph. Menus can be routed from navigation relationships or canonical `/menu/{slug}` paths; the `/menu` index uses the public menu routes. Location pages render structured hours, directions, and a Google Maps embed only when the embed URL has the expected Google Maps origin and path.

### Legacy migration preview

`BACKSTAGE_PAGE_MODE=legacy-preview` is an optional, read-only compatibility tool for a deliberately selected test account that already contains legacy PHP blocks. It uses the regular Backstage website, route, navigation, menu, location, event, press, form, media, and Instagram APIs, then maps supported legacy block types to equivalent starter renderers. Unsupported types fail with the page and block name. Forms are displayed with disabled fields and cannot submit in this mode.

Legacy Preview is not the new-site setup or migration path. Do not use customer content or assets as starter data. New sites should use the default `headless` mode, sync the starter's account-block definitions, and create their own pages and content in Backstage. Legacy Preview is never a production publishing mode: it is API-only, rejects indexable output, does not change account settings, does not submit forms, and does not write to Backstage. Routes outside Backstage's canonical public route graph are not published.

The old homepage feature maps to a Card Grid followed by an Image block. An unsafe tile URL, such as a local file, is reported in preflight and left unlinked in the preview; its label and image are preserved.

Before converting a legacy site, use the authenticated Backstage MCP `get-pages-tool` to list one website's pages, then save the editable objects from `get-page-tool` as an array outside the repository. Do not export the public `/pages` response: it can omit saved data. Confirm that the export contains all the website's pages; the MCP list has a result limit. Inspect it locally:

```bash
npm run --silent legacy:preflight -- /path/to/editable-pages.json
```

The command makes no network requests. It reports unsupported blocks, unmapped fields, fields with more media items than the shared renderer supports, and assigned layouts without printing content values. Exit `2` means mapping gaps were found; exit `1` means the input could not be inspected. Exit `0` means no mapping gaps were observed in that export, not that the site is ready to switch. Before cutover, verify all public routes and redirects, assets, provider links, form delivery, and the converted block definitions on an isolated rehearsal. Keep the old live renderer and routing unchanged until cutover is approved.

For an isolated migration rehearsal, request the local conversion plan explicitly. Unlike the redacted report, a successful plan contains editable content and must stay outside the repository and shared logs:

```bash
umask 077
npm run --silent legacy:preflight -- --plan /path/to/editable-pages.json > /path/to/private-plan.json
```

The plan covers the Hero, Text Editor, Gallery, Image Grid, Contact Form, and Menu families, plus the full Press archive and the supported Campaigner signup embed. It preserves page and block IDs, paths, block and image order, and stored media, form, and menu references without copying related records. The newsletter mapping emits only the provider form ID and optional accessible title, not the legacy HTML. Exit `2` writes only a content-redacted report to stderr and produces no plan. A plan uses portable registry identities, not installed Backstage block IDs, and is not a page update request. Verify ownership and resolve the exact installed definitions before any separate apply step. For an authored menu page, confirm the route resolver still selects the CMS page rather than a generated menu route at the same path. Do not upload the plan as site input or use it to switch a live account.

The editable plan also maps saved single-item specials to Menu Special, and the old homepage feature to Card Grid followed by an optional Image. Unsafe tile destinations remain blockers: review the intended public destination, then replace it or deliberately clear the link on an isolated copy before planning again. Keep the tile copy and image. An explicit full-width legacy hero may carry an old enabled stretch flag; full-width still selects the full-bleed variant. Legacy Video Hero maps one saved video media ID and an optional poster media ID to the existing editable block. Verify both assets in the target account, including poster-only rendering with reduced motion.

Multi-image legacy Heroes convert with **Image rotation** set to **Automatic**. Other Headless Heroes remain manual unless you select that option. Sync the current Hero definition on the staging account before applying a converted page. Automatic rotation can be paused, and does not start by default for visitors who prefer reduced motion.

To prepare page updates for a **separate staging account**, create empty pages in the Headless target (omit blocks) and sync the pinned Starter block definitions there. Preserve the approved paths, page metadata, and parent relationships when creating those pages. Keep the Legacy compositions in a private export; they are not valid Headless page writes. Assemble one private input file:

- `website`: `{ id, account: { id } }` from the authenticated staging `GET /api/websites/{website}` response.
- `sourcePages`: the editable page array from the original Legacy website.
- `pages`: the editable page array reread from the target Headless website. Each source pathname must have an exact, case-sensitive match with no blocks stored. Extra target pages are ignored.
- `definitions`: the `data` array from the authenticated staging `GET /api/blocks` response.
- `references`: required when the converted blocks select media, menus, or forms. Use the staged account and website IDs and map each ID in the editable block data to a record reread from that staging site. For example:

```json
{
  "account_id": "00000000-0000-4000-8000-000000000001",
  "website_id": "00000000-0000-4000-8000-000000000002",
  "media": { "42": { "id": 420, "mime_type": "image/jpeg" } },
  "menus": {
    "old-menu-id": {
      "id": "00000000-0000-4000-8000-000000000003",
      "account_id": "00000000-0000-4000-8000-000000000001",
      "published_at": "2026-01-01T00:00:00Z"
    }
  },
  "forms": {
    "old-form-id": {
      "id": "00000000-0000-4000-8000-000000000004",
      "account_id": "00000000-0000-4000-8000-000000000001"
    }
  }
}
```

Use only the needed records from authenticated staging media, menu, and MCP form reads. Media reads must be scoped to the selected website; their response does not include the website ID on each item. Keep any already-correct ID by explicitly mapping it to itself. Copy or recreate missing assets, published menus, and form definitions in the isolated stage first. Do not copy form recipients or provider credentials into these exports.

```bash
umask 077
npm run --silent legacy:preflight -- --stage-plan /path/to/staging-export.json > /path/to/staged-updates.json
```

This file-only command checks the account and website IDs, installed registry identities, and manifest compatibility. It emits one complete `update-page-tool` argument object per nonempty source page, using only the target page ID, installed definition UUIDs and staged reference IDs. It does not change target titles, paths, or other settings. A missing or nonempty target page or an invalid reference fails the whole plan without a write payload. Empty source pages are listed without an update.

Omit `sourcePages` only when an isolated staging copy already contains the raw Legacy blocks. In either case, the tool only reads the supplied exports; it does not contact Backstage or check live state. Re-read each target page immediately before a separately approved staging update: the payload replaces the complete block list, so regenerate it after a concurrent edit. Verify rendered media and menus, form field behavior, and approved delivery separately. Keep these files private. Never use this workflow to switch a live site's renderer in place.

Rehearse legacy forms separately. Capture the public form's visible control metadata without entering or submitting data, then explicitly pair each control with its saved Backstage field ID. The `--form-plan` input contains `formId`, one saved `definition` (for example, the authenticated form-definition response), and an ordered `legacyFields` list. Each legacy item has `fieldId`, `name` (the browser's submission key), `type` (the browser control type), and boolean `required`. Do not include input values, recipients, or credentials. Set `constraints` to the names of any other meaningful attributes, such as `multiple` or `pattern`; those fail planning rather than disappear silently.

```bash
umask 077
npm run --silent legacy:preflight -- --form-plan /path/to/form-rehearsal.json > /path/to/private-form-plan.json
```

The form plan lists proposed fields in the legacy order, changed attributes by field ID, and the expected encoding. It blocks ambiguous or incomplete pairings, unsupported controls and choice sets, and mismatched file fields. A blocked run prints only redacted diagnostics to stderr and exits `2`. The plan includes no action, recipients, or reCAPTCHA settings. It is not an update request: verify account ownership, test a staged copy with isolated transport, and obtain approval before updating any live form.

For a verified legacy **JSON** form, set `submissionFormat: "json"` in the plan input. Include each select's non-placeholder `options` as an ordered list of `{ label, value }` objects. This mode supports the enabled, empty-value "Select an option" placeholder; record other placeholder behavior under `constraints` so it is not silently changed. An unselected optional dropdown keeps its empty string. The saved definition must represent the choices exactly, and uploads and multi-value controls are not supported in this mode. On the staged Headless page, sync the Contact Form definition and set **Submission format** to **Legacy JSON**; keep the explicit planned field names on the selected form and recheck them after editing. This option requires JavaScript and does not change the default request format or reCAPTCHA policy.

If the old site uses plural menu URLs, set the menu base to `menus` in the rehearsal website's route settings when Backstage manages those routes. For a single location, confirm the first published menu in its location association is the intended landing menu. Keep the existing navigation pointed at `/menus/`, use a [redirect](#redirects) for any old singular alias, and check the landing menu, each plural detail URL, and its PDF link before changing the live site.

For a legacy restaurant with one public location and one published menu, keep the usual generated detail route unless you verified it never served a page. Set `SITE_SINGLE_MENU_ROUTE=landing-only` in a Headless build to keep the root menu landing and leave its duplicate detail unbuilt. Both routes must resolve to the same published menu, and a detail used by navigation, the site CTA, an alert, or a separately owned route is retained. Before enabling, also check authored links and redirects for references, then verify the landing and the expected detail 404 on the replacement host.

A PDF-only menu from Backstage's public media CDN also displays inline. On desktop, Starter uses the native browser viewer when available. Otherwise, it loads a local PDF.js preview that reads from the public CDN without a third-party viewer. The direct download link remains available if inline viewing fails or JavaScript is off. Menus with categories keep their HTML layout. External and signed PDF links remain link-only.

If a branch has separate published menu details, its generated landing can redirect to the first published menu in **Locations → Menus**. Starter requires an unambiguous detail URL for that same menu and branch in the website route graph. Otherwise the landing continues to render normally. Astro's static redirect has a direct fallback link and is excluded from the sitemap; it does not by itself configure an HTTP redirect on the host. Verify the landing and destination in the replacement site's preview before cutover.

Rehearse visit and service links separately from menu URLs. On a single-location site, confirm the generated location page shows the saved hours, contact information, and provider links. An older location URL that rendered the same page may redirect to that location only after you approve changing it from a page to a redirect. Keep existing direct provider navigation links. To preserve a legacy waitlist URL even when no location offers that service, publish a page at that URL with a Locations block set to Waitlist. The block shows an unavailable message until a published location's waitlist link is configured. Without an authored page, Starter still generates the chooser only when at least one public, routable location offers the service.

Compare saved pathname casing with the live site. If an old mixed-case URL already redirects to a lowercase page, keep the saved path unchanged in the conversion plan. In the isolated account, configure just that page at its public destination and add a case-sensitive 301 for the old path. Verify the actual host serves the destination and redirects the old path before cutover; do not lowercase unrelated paths.

Inventory policy pages and footer actions even if they do not appear in the editable page export. Preserve the approved policy content and public path in an authored Rich Text page. Link to that path in the assigned **Footer Navigation**. For an existing third-party signup, use its saved destination as an external navigation item with **Button** style; this does not create a form or send a submission from Starter. Reverify any dated accessibility claims against the replacement site before publishing.

To preserve whole site-wide promotions, such as a loyalty program or hosted email signup near the footer, configure `src/site/footer-promotions.ts` in the site repository. Each entry takes a `heading`, optional rich-text `body`, and an `action` with a `label` and absolute HTTPS `href`. Entries appear in order after Location & Hours and before footer navigation, where present. For a promotion that goes above the location details, set Footer Location & Hours to **Show** and set the entry's `placement` to `"before-location-hours"`. Use approved content and the existing provider destinations; the buttons open in a new tab without loading a provider form or script. An empty list renders nothing.

For linked sister-site logos, configure `src/site/footer-brand-links.ts` in the site repository. Keep the approved link order, use the existing HTTPS destinations, and provide a descriptive link label and a logo with its original width and height. Use a local public asset or approved HTTPS logo. An optional `tone` selects the original, dark, or light monochrome treatment; check contrast against the site's surface color. The row appears after promotions and before footer navigation, and the links stay in the same tab. An empty list renders nothing.

Use `footerPartnerBadges` in the same file for a separate row of partner and award logos. It takes the same link and logo fields, appears after the sister-site row when both are configured, and opens approved HTTPS destinations in a new tab. It is empty by default and needs no Backstage settings. Include the award year in the label when relevant.

The preview adapter reads rendered legacy blocks (`block` and `data`), not editable CMS data. It keeps selected menu and form IDs and preserves the order of hero and gallery images. Legacy `gallery` opens the shared Starter photo viewer in both Preview and the conversion plan; legacy `imageGrid` stays an uncropped static grid for promotional graphics. Unresolved images and unsupported gallery column counts report the page and block instead of dropping content or choosing a different layout. Check the result against the legacy site before planning a cutover: the adapter cannot report content already omitted by the API, and it does not recreate routes implemented only by the old frontend.

This bounded slice also maps legacy `hero-video` blocks with exactly one supported `media` asset and an optional single `poster` from their arrays, and preserves validated `html_id` anchors on legacy `form` and `contactForm` sections; missing video, malformed or multiple assets, duplicate anchors, or reserved IDs fail with page/block context.

Menu pages render the full category and placement model, including local menu-item overrides and multiple prices. The generated Press index and detail pages include only records with a public detail route.

Use the Press Archive block on an authored page to list published coverage by date and link directly to publishers. It requires the Press module but does not require or create individual detail routes. Legacy Preview maps a saved Press block set to Show all articles to this renderer. Curated legacy selections are reported as a migration gap rather than replaced with all articles.

Use Newsletter Signup for a hosted Campaigner signup. Enter the numeric `fid` from the provider's hosted form link and, optionally, a descriptive iframe title. The form and its direct fallback link render only in a Headless build with `BACKSTAGE_FORM_SUBMISSIONS_ENABLED=true`. Development, Legacy Preview, and forms-disabled builds never load Campaigner. Legacy Preview recognizes the supported single-iframe Campaigner markup for migration; other HTML remains unsupported.

The shared Location & Hours footer uses `#location`. Menu section links use the same title-derived fragments as the original Starter (for example, `#appetizers`), with numeric suffixes only to avoid page-level collisions.

Legacy `opentable-widget` blocks use the shared **OpenTable Reservations** block. The only provider setting is the saved numeric restaurant ID. The widget and visible fallback link go to OpenTable, not to Backstage. No arbitrary embed HTML is accepted.

For a legacy restaurant preview, set `BACKSTAGE_SITE_PROFILE=restaurant` to use Backstage as the design source. Configure site colors in **Theme Tokens** before previewing or cutting over; legacy color roles are not imported. Legacy `default`, `heading`, and `nav-item` font roles and saved Adobe Fonts project stylesheets are reused. A local design source still ignores remote theme values, families, and stylesheets.

Each assignable layout lives in `src/layouts/<slug>/` with a `manifest.json` and Astro renderer. Its manifest uses the same envelope as block manifests (`manifest_version`, `type`, `name`, `slug`, and `schema.fields`) while keeping layout-specific fields in its schema. The manifest describes the Backstage editing contract; the explicit renderer map in `src/components/PageLayoutRenderer.astro` connects its slug to Astro code. `src/layouts/definitions.ts` imports layout manifests, supplies the definitions to runtime validation, and derives the default layout slug. Keep Astro routes under `src/pages` and the non-assignable site shell at `src/layouts/SiteLayout.astro`. The root `backstage.config.ts` provides the layout definitions and points block discovery to `src/blocks`; it is the SDK CLI configuration entry point. Run `npm run sync:layouts` with the account's CMS Custom Layouts module enabled and a token that can manage layouts. Assign a synced layout to a page in Backstage; Astro passes its data and page settings to the matching component. Pages without an assigned layout use the default Standard Page. API builds verify that Custom Layouts is enabled and the assigned layout's field schema matches the local manifest. An assigned layout without a matching component fails the build, so add the renderer before assigning a new layout slug.

## Design tokens

CSS custom properties are the canonical design-token source. `src/styles/global.css` wires the token files into Tailwind CSS v4 and imports only its theme and utility layers, preserving the starter's existing native styles. `src/styles/tokens/brand.css` defines portable identity slots and their local default colors/font stacks. Explicit declaration sync reads these defaults without modifying them; normal development and builds never mutate the file. Font asset loading remains site-owned.

`src/styles/tokens/theme.css` maps identity into site-owned semantic roles such as background, surface, foreground, muted, action, accent, and heading/body fonts. Use those semantic properties or Tailwind utilities such as `bg-action`, `text-foreground`, and `font-heading` in new presentation code. `src/styles/tokens/ui.css` is reserved for a small set of site-owned mechanics such as radius, spacing, container width, and page gutter. Do not add component-specific values there unless they are genuinely reused. Existing flat color/font variables are compatibility aliases; do not add new uses of them.

Brand tokens describe identity, not component appearance. Change `theme.css` for site-specific semantic choices, `ui.css` for shared interface mechanics, and component styles for one-off presentation. Do not add a UI library or a runtime Backstage theme request for token access.

Button-style actions share `--theme-radius-button` (default `6px`) through `--ui-radius-button`. Set it in `theme.css` to change the site's buttons together without changing the shape of cards, images, or form fields.

Use **Action** and **Primary Foreground** for filled buttons. **Link** controls action-colored text links and outlined actions on page content without changing those fills or the header and footer foregrounds. If Link is unset, it follows Action. For light button fills, give Link a darker palette value and check it on the actual page background and card surfaces.

### Local or Backstage design

Choose design ownership in `backstage.config.ts`, independently of `BACKSTAGE_SOURCE`
and API credentials. The default is local, including when the setting is omitted:

```ts
export default defineConfig({
  designTokens: { source: "local" }, // change to "backstage" to pull Brand + Theme
  // Keep the existing block, layout, and themeTokens declarations here.
});
```

- **Local:** committed CSS controls Brand, Theme, and UI. Website design values are ignored, and theme-token sync (including dry runs) makes no requests. Backstage may still supply content. Local CSS is not constrained by Backstage's token declaration rules.
- **Backstage:** the build reads Brand palette/font-family values and saved Theme overrides from the website response already fetched for content. No additional request, account write, or CSS-file rewrite is performed. Invalid configuration fails clearly.
- `BACKSTAGE_SOURCE=fixture` remains entirely offline in both modes. Backstage design mode uses sample website design values from the fixture rather than real account data.

This switch controls design tokens, not content assets. Website logos/favicons and
page media continue to follow the selected content source.

The header uses the **Standard** logo size by default. Set
`SITE_HEADER_LOGO_SIZE=prominent` in the site's build environment and rebuild
for a taller mark and more room for wide logos. This changes only the header,
not the underlying logo or its aspect ratio. Use a tightly exported logo with
a transparent background and check contrast against the header color.

The footer uses the original logo by default. If a legacy site used an
inverted logo on a dark footer, set `SITE_FOOTER_LOGO_TREATMENT=invert` and
rebuild. Use it with single-color transparent marks and verify contrast
against the Footer color set in Theme Tokens. This leaves the header logo
and linked footer brand logos unchanged.

To show two quick actions on mobile, set `SITE_MOBILE_ACTION_LAYOUT=paired`
and rebuild. The bar uses the first two distinct top-level **Button** or
**Outline** links in the site's Backstage Header navigation, in saved order.
Both appear as outline buttons. No link is copied to a separate setting. If
there are fewer than two eligible links, the existing single-action behavior
is unchanged.

Brand mapping is limited to slots declared in `brand.css`. A palette token `primary`
maps to `--brand-color-primary`; custom tokens work the same way when a matching
slot exists. Tokenless legacy names are trimmed, lowercased, and spaces become
hyphens. Explicit tokens win over legacy names; the first valid duplicate wins.
Generated legacy colors such as `theme.colors.primary` are not Brand values and
are not imported. Supported colors are `#RGB` and `#RRGGBB`.

Font-family mappings named `display` and `body` map to `--brand-font-display` and
`--brand-font-body`. Other declared Brand font slots work by the same convention;
full `--brand-font-*` names are also accepted. Legacy `heading` maps to `display`
unless the site declares a separate heading slot. Font values must be ordinary
comma-separated family names, optionally quoted; CSS functions, declarations and
markup are rejected. These mappings only set family stacks; they do not load
font assets by themselves.

The order is local CSS defaults, matching Backstage Brand values, then valid saved
Theme overrides. Missing/cleared/invalid remote values leave CSS in control. UI
mechanics are always site-owned, and unknown remote slots are ignored. A Brand
color therefore updates aliased Theme roles unless a Theme override replaces that
role. This is not a named-theme library or a universal token engine.

For a new account, set Headless rendering, enable CMS Custom Blocks, sync the manifests, then optionally create the generic site skeleton. Keep Backstage's canonical site graph as the source of public content routes; the Starter does not require the legacy Application owned routing mode. An API build with page blocks stops if Custom Blocks is disabled or a page references a block definition that has not been synced, because those blocks would not be editable in Backstage.

To use a Contact Form block, create and configure its fields in Backstage, sync the block manifest, then select the existing form in the block editor. Older forms without configured fields need field definitions before they can be rendered. The public reCAPTCHA site key is read from Backstage; register each production hostname with the matching reCAPTCHA configuration. The secret API token is only used during the build and is never sent to site visitors.

Form submissions are disabled in `astro dev`, Netlify Deploy Previews, and Netlify branch deploys. Preview forms show a notice, have disabled fields, and contain no action or form-specific submission wiring. Netlify production builds enable submissions. For a non-Netlify production build, set `BACKSTAGE_FORM_SUBMISSIONS_ENABLED=true`; it is false by default. This is a build-time setting, so rebuild after changing it. Do not enable the flag for a preview build.


### Backstage theme overrides

`backstage.theme-tokens.ts` derives the supported `--theme-color-*` declarations and
hex defaults from the existing brand/theme CSS. CSS remains the source of truth;
there is no second hand-maintained default palette. Only hex colors and `var(...)`
aliases resolving to hex can be registered as colors. The Starter also declares
Button Radius from `--theme-radius-button`. Its CSS default must be a whole-pixel
length from `0px` to `32px`, or `9999px` for Pill. **Body**, **Headings**, and
**Navigation** derive their fallback family stacks from `--theme-font-*` and the
local CSS aliases. Navigation covers header and footer links.

Managed fonts require font support in Backstage and SDK **2.1.1** or later. Set
`designTokens: { source: "backstage" }`, then register or preview supported Theme
tokens explicitly (local mode skips this step):

```bash
npm run sync:theme-tokens -- --dry-run
npm run sync:theme-tokens
```

Run the explicit sync with a Backstage account token that has website write access.
Builds can keep using a read-only token. Sync replaces declarations only and retains
saved editor values, including overrides for temporarily removed declarations.
It does not write `brand.css`, `theme.css`, or font assets. Upgrade every command
runner that syncs this site's Theme Tokens; older SDKs reject font declarations.
The version 1 restaurant setup manifest stays color-only; run the explicit sync
after setup to register radius and font controls.

When upgrading from SDK 1.22, add the explicit Backstage source to retain managed
design and declaration sync. Existing account editor values are not deleted by
choosing local mode; they are simply not used.

Under Backstage Settings → Theme Tokens, editors can pick palette references or
custom hex colors, and choose Square, Soft, Pill, or a custom Button Radius.
Clearing a value restores the CSS default. The build reads `theme_tokens` from the website response it
already fetches, resolves palette tokens (or legacy palette names), and emits the
saved color, radius, and font overrides on `<html>`. Missing, cleared, or invalid
values and missing palette colors or font families leave the current CSS defaults in control; synced defaults are not
inlined. This preserves aliases such as topbar to background when only background
is changed. The build uses the same local CSS-derived declarations as sync and
ignores removed keys or remotely remapped CSS variables. The published SDK validates
the declaration contract. Sites without declarations keep their existing CSS
behavior. Theme color values cannot override Brand, font, or interface properties,
and no browser-side theme request is added. Declaration extraction supports the
committed `:root` definitions and direct `var(...)` aliases,
not a selectable or conditional theme library.

To assign a font, add a named family stack under **Settings → Branding** (for
example, `"Editorial Serif", Georgia, serif`), then select that name for the
appropriate role under **Settings → Theme Tokens**. A normal Headless build with
a valid selection can link saved HTTPS Adobe Fonts project stylesheets from
Branding (`https://use.typekit.net/<project>.css`). A Theme Token cannot supply CSS
or a URL. Load locally owned or other licensed font assets in the site CSS; each
stack should include fallback families in case an external stylesheet fails.
**Default** removes that role's override; it does not remove the Branding family.
After rebuilding, verify the actual fonts load on the preview and production
domains, on headings and in the opened mobile navigation as well as body text.

A baked site's colors change on its next production rebuild. Configure the site's
opt-in Backstage build hook to rebuild after editor changes, or trigger its usual
production deployment manually.


## Search indexing

The default build is noindex and robots.txt disallows crawling. This is suitable for local previews and unpublished environments.

Netlify Deploy Previews and branch deploys use fixture content and stay noindex. Before enabling production deploys, configure BACKSTAGE_SOURCE=api, BACKSTAGE_API_KEY, BACKSTAGE_ACCOUNT_ID, SITE_URL, and SITE_INDEXABLE=true in the production build environment. Keep secrets in Netlify's environment settings, not netlify.toml.

For a production build, set SITE_URL to the final HTTPS origin and SITE_INDEXABLE=true. This enables canonical and Open Graph URLs, an XML sitemap, and crawlable robots.txt. The build fails if indexing is enabled without an HTTPS URL. Do not enable indexing for preview deployments.

When an old URL must remain a full HTTP 200 page with the same content as another page, declare it in `src/site/application-route-paths.json` and use the existing `SiteLayout` with `canonicalPath="/location/"` (or the actual primary path). The compatibility page keeps its own title and content, links to the primary canonical URL, and stays out of the sitemap. Point directly to a built, indexable, self-canonical page on the same site, and do not add a Backstage redirect for the compatibility URL. Preview builds remain noindex.

### Redirects

For an existing site migration, keep public URLs unchanged where possible. Add rules under **Redirects** in Backstage for URLs that need to move. Backstage-backed builds automatically publish saved rules using the existing read-only account key. Set `SITE_URL` to the site's origin when publishing redirects. The build appends rules to `dist/_redirects` for [Netlify](https://docs.netlify.com/manage/routing/redirects/overview/) or [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/redirects/). It does not write to Backstage.

Use exact old paths such as `/old-menu` and root-relative paths or absolute HTTP(S) URLs as destinations. Use 301 for a permanent move or 302 for a temporary one. Point directly to the final destination: duplicate sources, chains, loops and collisions with built routes or assets fail the build. Wildcards, forced rules, host or query conditions, and rewrites are outside this feature. Existing site-owned `public/_redirects` rules stay first. Check for overlap with any provider rules before launch.

Fixture builds never fetch rules. If no rules are saved, the build leaves any site-owned redirects untouched. Rebuild after adding, editing, or removing a rule, then verify the HTTP status and destination on the host; `astro preview` does not apply the host's redirect rules.

### Google Analytics

For a Backstage-managed site, set **Settings → Integrations → Google Analytics → Measurement ID** to the existing GA4 web stream ID (`G-...`), then rebuild. A site can override it with the build variable `GOOGLE_ANALYTICS_ID`. Leave the ID unset to keep tracking off; local dev, noindex builds, and 404 pages never load the Starter's Google tag.

The Starter preserves `click_to_call`, `click_to_map` (directions), `click_to_order` (ordering and delivery provider clicks), `click_to_waitlist`, `find_location`, and `click_to_social`. It also sends `click_to_reserve` for configured booking provider links. Direct provider links are tracked in navigation, the mobile bar, and CMS content when the destination matches a configured location link. An internal page like `/reservations/` or `/order-online/` does not count. These are link interactions, not completed calls, reservations, or orders.

Location links send `location` (placement), `store` (location slug), and `order_type` (`pickup` or `delivery`) when known. A shared provider URL with no unambiguous location or order type omits that dimension. To break down reports, register these parameters as event-scoped custom dimensions in GA4. Alert CTAs retain their configured event name, category, and label.

The Contact Form block sends `generate_lead` once after Backstage confirms acceptance (`201 Created`). It sends only the Backstage form ID as `form_id`, not any submitted field values. Keep the GA4 enhanced-measurement `form_submit` event separate from confirmed leads.

Use the same GA4 property to preserve existing reports and key events. For Backstage dashboard reporting, also set the numeric GA4 **Property ID** and grant the Backstage service account listed there read access. This is separate from the web Measurement ID.

Verify one `page_view` and one event per intentional click with [Tag Assistant or DebugView](https://developers.google.com/analytics/devguides/collection/ga4/troubleshoot). Don't load a second Google tag for the same stream. Keep analytics off until any consent requirements for the site are addressed; this tag does not implement a consent banner.

### Structured data

The Starter generates JSON-LD from the same content it renders. The home page describes the organization and, for a single-location restaurant with a visible location section, that location. Location detail pages describe one business (`Restaurant` with the restaurant profile or `LocalBusiness` otherwise). Generated menu pages describe only the selected menu and its visible numeric USD prices. On canonical Backstage event detail pages, choose a public account location or enter a custom venue in the event editor. The custom venue belongs only to that event. A confirmed venue with a street address is also included in Event JSON-LD. The Starter never guesses the venue, even for single-location sites. Other pages do not repeat the restaurant menu or review data, and reviews and ratings are not included in JSON-LD.

Use `SITE_URL` for absolute page identifiers and URLs. The Starter does not fetch Backstage's account-wide structured-data document; existing Backstage and SDK consumers can still use that endpoint.

For locations with multiple hour groups, label the main schedule **Regular Hours**. Only an identifiable business schedule and dated exceptions are included in opening-hours JSON-LD. Other schedules, such as brunch or bar hours, still display on the page.

## Cloudflare Workers Static Assets

Wrangler serves the existing static `dist` output. The configuration uses Astro's folder-style routes, returns a native 404 for missing assets, and does not enable SPA fallback or include a Worker script. Change the generic `name` in `wrangler.jsonc` to a unique Worker name for the target account before deploying. No account ID, zone, route, or secret belongs in that file. Netlify remains configured for fixture-backed deploy previews.

Build a noindex preview from fixtures with submissions disabled, then run a local preview without Cloudflare login:

```sh
BACKSTAGE_SOURCE=fixture \
SITE_INDEXABLE=false \
BACKSTAGE_FORM_SUBMISSIONS_ENABLED=false \
npm run build
node scripts/assert-cloudflare-output.mjs
npx --yes wrangler@4.149.0 dev --local
```

For production, provide `BACKSTAGE_API_KEY`, `BACKSTAGE_ACCOUNT_ID`, and optional `BACKSTAGE_API_URL` only to the build process. In CI, expose them only to the Astro build step. Set the final HTTPS `SITE_URL`, enable indexing, and explicitly enable form submissions. Keep this in a separate CI step from Wrangler; the deploy step must not receive any `BACKSTAGE_*` values.

```sh
BACKSTAGE_SOURCE=api \
BACKSTAGE_API_KEY="$BACKSTAGE_API_KEY" \
BACKSTAGE_ACCOUNT_ID="$BACKSTAGE_ACCOUNT_ID" \
SITE_URL=https://www.example.com \
SITE_INDEXABLE=true \
BACKSTAGE_FORM_SUBMISSIONS_ENABLED=true \
npm run build
node scripts/assert-cloudflare-output.mjs
```

In a separate deploy step, expose only `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the deployment provider's secret store, then run:

```sh
npx --yes wrangler@4.149.0 deploy
```

For an interactive local deploy, authenticate once with `npx --yes wrangler@4.149.0 login`. This starter does not configure a custom domain or DNS; configure that separately in the site's Cloudflare account.

## Accessibility baseline

The starter includes semantic header, navigation, main, and footer landmarks; a skip link; visible keyboard focus; responsive layouts; reduced-motion handling; and image alt text from Backstage media or the block's imageAlt field. This is a starting baseline, not an accessibility conformance certification. Review each site's content, contrast, interactions, and complete rendered routes before launch.

## Validation

- npm run check validates Astro and TypeScript contracts.
- npm run build runs the checker and creates the static site.
- CI builds both a noindex preview and an indexable site with sitemap output, then checks rendered route links, accessibility landmarks and image text, SEO directives, sitemap coverage, and that server credentials are absent from public assets.
- To run the rendered output checks locally after building, use `node scripts/assert-built-site.mjs preview` for the default noindex output or `node scripts/assert-built-site.mjs indexable` with the same `SITE_URL` and `SITE_INDEXABLE=true` values used for the production build.
- After a static build, `node scripts/assert-cloudflare-output.mjs` checks that the configured asset directory contains Astro's nested route output.

The Astro compiler requires Node.js 22.23.4 or newer. Keep the SDK and Astro versions updated through reviewed dependency changes, then run both production build modes.
