# Standard Restaurant Launch

Use one revision of the shared Astro starter for standard sites. Each restaurant has a separate Backstage account, website, build environment, and deploy target. A multi-location restaurant uses multiple Location records under that website. This workflow needs no changes to the starter repository or CSS.

## Before Starting the Clock

Have approval to use the deployment target and final domain, plus a site name, logo/favicon, palette, rights-cleared images and copy, location names and contact details, local hours and holiday dates, published menus or accessible PDFs, external service links by location, and a verified form recipient or public contact channel. Identify the person who can approve the preview. DNS propagation, third-party account approval, content creation, and legacy migrations are outside the one-business-day target.

For a rehearsal use an isolated account or local Backstage instance, a noindex build, and disabled form submissions. Noindex is not access control; use restricted staging for private content. Never assume saving in an existing account is safe: check existing deployment/rebuild hooks before writing.

## 1. Prepare the Account

1. Have a platform admin choose **Headless** and **Managed** routing in **Rendering and Routing**. Enable **CMS Custom Blocks** and **Restaurant Menus**, and configure the website identity. Use one website in the account. Do not change routing on an existing site without a separate URL migration review.
2. Under **Locations**, create each public branch. Add its address, directions, phone or email, time zone, named hours and special hours. Add ordering, delivery, reservation or waitlist links only where available.
3. Under **Menus**, create or verify published menus, then assign them to the appropriate branches in the intended order. A menu may be shared; never copy a location-specific menu to another branch just to fill a gap. Use **Pages → Routes** (or the account's route list) to verify Location and Menu paths. Leave generated routes owned by their source records.
4. For Contact, configure an existing **Backstage Form** with approved fields, recipient, and spam protection. If not using a form, put a real email/phone or an explicit link to the location directory on the Contact page. For other inquiry pages use the same form block or a valid external link, not a hardcoded form.
5. If the restaurant has Events or Press content, enable the corresponding Engagement modules and add its records. Use the venue's local time zone for events and real publication dates for press. Confirm the generated index and detail paths in **Pages → Routes**.

## 2. Connect the Shared Template

The repository exports Backstage's restaurant setup definition as `backstage.setup.json`. After changing a block, layout, theme declaration, or starter page, run `npm run export:setup` and commit the generated file with the change. The test suite checks for drift. The export contains definitions and placeholder page compositions only, never account IDs, credentials, live theme values, or form bindings. A consumer can read the file at a pinned commit without installing or running the Starter. Setup and deployment are separate operations.

Set deployment environment values, not source files:

```dotenv
BACKSTAGE_SOURCE=api
BACKSTAGE_PAGE_MODE=headless
BACKSTAGE_SITE_PROFILE=restaurant
BACKSTAGE_API_KEY=<read-only-account-key>
BACKSTAGE_ACCOUNT_ID=<account-id>
SITE_INDEXABLE=false
BACKSTAGE_FORM_SUBMISSIONS_ENABLED=false
```

Use a separate write-capable account key for the following explicit setup operations. Keep both keys outside version control and use only the read key for builds:

```sh
npm run setup
npm run setup -- --apply
npm run sync:theme-tokens -- --dry-run
npm run sync:theme-tokens
npm run setup -- --site
```

Optionally bind the approved Contact form when planning: `npm run setup -- --site --contact-form-id FORM_ID --confirm-contact-form-recipient`. After reviewing the plan, rerun the exact command with `--apply`. The restaurant recipe only creates missing Home, About, and Contact pages. It does not overwrite existing pages, invent media, or create duplicate Menu/Location pages. New pages are not drafts; review the account isolation first.

Backstage may already have created a blank Home and a legacy Contact placeholder during account creation. Setup deliberately preserves them. In the editor add **Hero**, **Media With Text**, and **Call to Action** to Home. Set the Home Hero to **Full bleed image** and select a wide photo. On Contact, replace the legacy form block with **Contact Form** and select the configured form, or add verified contact links in **Rich Text**. About uses **Hero** and **Rich Text**. Use the existing pages rather than deleting and recreating them.

## 3. Finish in Backstage

- **Pages:** edit the seeded page copy, homepage hero content and images, actions, and SEO. Replace all starter content. Add or remove optional sections using the existing blocks. A form must use an existing configured form ID.
- **Branding and Theme Tokens:** set the logo, favicon and supported Brand palette/font slots; choose semantic theme values if needed. Test contrast for buttons, header, footer, and focus. Assets/fonts outside the template's supported setup are custom work.
- **Navigation:** choose the website's Header Navigation and enter Home, Menu, Locations (or Visit for a single location), About, and Contact. Link to the actual published paths; do not create CMS pages solely to own generated paths. On multi-location sites, readiness prints the branch menu chooser: typically `/menu/`, or `/menus-by-location/` when Backstage already owns `/menu/`. If an intentional CMS menu is in use, check that guests can still find their branch's menus. Add `/order-online/`, `/delivery/`, `/reservations/`, or `/waitlist/` only when configured and available; the built site omits unavailable service chooser links.
- **Events and Press:** link the generated indexes in navigation once relevant content is published. Use **Upcoming Events** or **Recent Press** for a list, and **Featured Event** or **Featured Press** for a single highlighted record. Feature records in Backstage instead of copying their details into a block. These sections are optional for sites that do not use the modules.

## 4. Rehearse, Verify, Publish

Start restaurant homepages with a full-bleed Hero. Choose a wide photo with a clear subject, and check the crop and copy contrast on phones and desktops. For a promotion-led restaurant, follow it with the Lead Feature layout in Card Grid and then a Compact Locations list. For a location-led restaurant, put Locations immediately after the Hero; use Photo Grid when each branch has useful photography. Save Compact Hero for interior pages. Edge to Edge in Media With Text gives a story or visit section a full-width split, with an optional Inverse tone drawn from the site's existing tokens.

The Locations block reads published locations, canonical menu paths, and available branch service links from the same source as generated routes. Edit addresses, hours, and provider links on the location record rather than copying them into Home. A block does not create routes, and it stays hidden when there are no public locations.

For an intentional, editable service page (including migration of an existing URL), sync the Locations definition, author a CMS page at the desired path, and set **Service** to **Order online**, **Reservations**, or **Waitlist**. That section lists only public locations with the matching action; Order online includes pickup and delivery. Add the page heading and introduction in the block. The regular site-wide Location & Hours footer can still appear beneath this focused list. Leave Service unset or choose All locations for a general directory. Existing generated fallbacks don't change.

Choose **Location & Hours** for a branded closing section with the full schedule, upcoming special hours, and a location map or venue photo. The layout uses the website's footer-location colors. Use a real, verified directions link or map embed for a live restaurant; if none is set, guests can still open the location page. On Home, this layout replaces the extra single-location hours section.

Give the Home hero one primary action and at most one secondary action. For a menu-led site, lead with **View menu** and offer **Find a location**; for a visit-led site, lead with **Hours & location** and offer **View menu**. Put practical information ahead of evergreen promotions unless a campaign is the reason for the page. Standard menu pages link next to published visit details, and the locations directory links to each branch's own menu. Make Contact about reaching the restaurant; use the public phone, email, or approved form, not another set of generic navigation links.

On an existing site, preview and sync the block definitions before selecting the new layouts in Backstage. Previously saved sections keep their original presentation.

Builds select upcoming and in-progress events at build time. Rebuild after an event ends to refresh upcoming sections. For fictional demos, use clearly labeled sample events spread across the next several months rather than dates years out. Leave ticket and reservation links blank and add a new future sample before the final one expires.

The fictional restaurant demos can showcase Reviews using Starter fixtures. Set `SITE_DEMO_REVIEWS` to the matching `fat-nickys-demo` or `franklin-perk-demo` build target and explicitly set `SITE_INDEXABLE=false`. Sync the Reviews block, add its Highlights layout on Home, and place its Directory layout on a regular CMS page at `/reviews/`. The demo supplies clearly labeled illustrative quotes from code, never Backstage review records. For real sites, leave the flag unset and add only guest quotes approved for publication to the block. The Starter does not import the Backstage reviews inbox; blocks with no approved quotes do not render.

1. Record start time and elapsed operator time per phase. Run `npm run setup -- --readiness` in restaurant mode, then build using the read-only key and preview with forms disabled. A passing check confirms only what it reports.
2. Open the five main destinations. Verify branch menus and labels, weekday/holiday hours, branch-specific provider links, and no stub or unpublished locations on desktop and mobile. Check keyboard/screen-reader navigation, contrast, forms and error states, redirects, canonicals, sitemap, and robots.
3. On an approved test target confirm real email delivery to the agreed recipient, and verify save → queue → one rebuild plus rollback to the last good deploy. Do not enable submissions or indexing on an unapproved preview.
4. After approval, use the final HTTPS origin for `SITE_URL`, enable production indexing and form submission as appropriate, and verify the actual domain. Record the released template revision, approval, timing, and remaining gaps. Existing customer settings and deployments are outside the rehearsal.

For a replacement site, map each existing menu, location, campaign and other important URL before cutover. Save redirects for changed paths in Backstage and verify that an approved API-backed preview [publishes them](README.md#redirects). Test the old URLs on the host against the intended status and final destination; a successful static build alone is not approval to cut over.

Custom sites can clone the same release, leave the profile unset or keep its managed design, then replace a renderer or add a site-specific block without changing these contracts.
