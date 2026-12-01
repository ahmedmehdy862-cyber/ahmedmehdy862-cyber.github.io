# A.Mahdy Portfolio (أحمد مهدي)

Static one-page Arabic (RTL) portfolio for a social media graphic designer.

- Live site: https://ahmedmahdyportofolio.vercel.app/
- This repo is the source of truth. `ahmedmehdy862-cyber.github.io` redirects visitors to the Vercel address.

## Files

- `index.html`: the page, SEO tags, Open Graph, JSON-LD.
- `src/core.js` (site), `src/admin.js` (admin panel + publisher, loaded only on demand), `src/styles.css`, `src/theme-mix.css`: sources.
- `dist/`: minified, content-hashed build output that `index.html` links to. Do not edit by hand.
- `build.mjs`: build script. Run `npm i esbuild` once, then `node build.mjs` after any change under `src/`, `fonts.css` or `assets/`, and commit `dist/` and `index.html`. WebP copies of the images live in `assets/webp/` (generate with the same names as the JPGs; the build maps them).
- `vercel.json`: security headers (CSP, etc.) and cache rules. `assets/fonts/`: self-hosted fonts (Noto Kufi Arabic, Almarai).
- `config.js`: fixed SEO settings (site URL, OG image).
- `data.json` / `data.js`: published content (projects, text, section order).
- `assets/`: images, including `og-image.png` (1200x630 share image).
- `robots.txt`, `sitemap.xml`: search engine files.

## How content is updated

The built-in admin panel edits content in the browser and publishes it by committing `data.json` (and the first-paint copy in `data.js`) to this repo with the GitHub API. A GitHub token is needed for that and is kept only in the editing browser's localStorage. Use a fine-grained token limited to this one repo with Contents read/write.

## Notes

- Old React prototype repo `portfolio` was removed on 2026-12-01 (backup kept by the owner).
- Update `sitemap.xml` lastmod when the content changes in a big way.
