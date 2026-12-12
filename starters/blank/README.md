# Blank Astro starter

Run `npm ci`, then `npm run dev` from this directory. The default offline homepage
has no API calls, content blocks, setup manifest or restaurant dependencies.
Run `npm test` for the local mock API build and `npm run build` for the static site.

For a real preview set the server-only values in .env.example in your local .env,
select `BACKSTAGE_SOURCE=api` and use a read-only key for a single-website Headless
account. Only canonical CMS pages render. Add your components to the page template
before using assigned layouts, blocks or non-page routes. Unsupported content fails
the build rather than disappearing.

This base is preview-only: review the robots file and layout metadata before launch.
This directory stands alone: `@antlur/backstage/website` ships with the SDK.
In a full repository checkout run `npm ci` at the root first so Vite can resolve
the parent tsconfig. Standalone projects only need this folder.
