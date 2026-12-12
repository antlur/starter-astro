# @antlur/backstage-astro

Build-time helpers, not a renderer. Both Astro apps pass explicit server-side environment
values to `createBackstageClient`. Never import this module in a browser script.

- `readSite(client)` checks for exactly one website before reading Headless pages and
  its route graph. A caller can supply an alternate page reader for migration rehearsals.
- `resolveCanonicalPageRoutes(paths, pages, resolver)` matches public routes by resolved
  page ID, not by a guessed slug. The app owns non-page destinations and decides how
  to handle unresolved paths. See the [blank consumer](../../starters/blank/).

## Release order

1. Keep this package private and locally linked until both consumers pass clean builds.
   Release it separately with approval, then pin that version in each consumer.
2. Move the restaurant application to `antlur/template-restaurant` without changing
   the `restaurant` template key, setup schema or `starter-astro:*` registry identities.
3. Verify the new manifest at a pinned commit, update Backstage's template registry
   through a reviewed PR, and verify new account setup and existing hosting targets.
   Keep the previous pin and builds available for rollback.
4. Only after connected sites have moved, promote the blank app to `antlur/starter-astro`.
   Do not register a missing manifest as automatic Headless setup: Backstage currently
   treats missing manifests as manual setup.

Keep blocks, layouts, assets, theme declarations and module-specific routing in the
applications. Do not merge starter changes across customer repositories to distribute
integration updates; upgrade the package instead.
