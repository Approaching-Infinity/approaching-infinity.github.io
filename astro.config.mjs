// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Published at the org-root GitHub Pages URL, so base is '/'.
// A custom domain later needs only a public/CNAME file + this `site` value updated.
export default defineConfig({
  site: 'https://approaching-infinity.github.io',
  integrations: process.env.SITE_REVIEW_MODE === 'true' ? [] : [sitemap()],
  build: { format: 'directory' },
  // Preserve the existing HTML whitespace behavior across Astro 7's JSX default.
  compressHTML: true,
});
