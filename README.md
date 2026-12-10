# Xalitoria Wiki

Documentation site for Xalitoria's public Paper, Folia, and Velocity plugins, extensions, and Kotlin libraries, built with [Astro Starlight](https://starlight.astro.build/) and hosted on GitHub Pages at **https://wiki.xalitoria.com**.

## How it works

Documentation lives alongside the source code inside each public repository's `wiki/` directory. At build time, `scripts/import-wikis.mjs` pulls every project's `wiki/*.md` pages, adds Starlight frontmatter (including direct **Edit page** links back to the source repository), rewrites intra-wiki links, converts GitHub Alerts into Starlight admonitions, and builds a single searchable static site.

### Documented repositories

- **Plugins**: `xali-chat`, `xali-menu`, `xali-crates`, `xali-friends`, `xali-playtime`, `xali-redeem`, `xali-refer`, `xali-vote`
- **Extensions**: `xali-menu-ext`
- **Libraries & Build Tools**: `xali-util`, `xali-gradle`

## Local development

```console
user $ npm install
user $ npm run dev
```

`npm run dev` fetches the latest `wiki/` files from each public GitHub repository before starting the Astro dev server. If you have sibling repository checkouts locally next to this directory, run `npm run dev:local` (or `npm run build:local`) to import directly from disk instead.

## Deployment

Pushing to `main`, dispatching the `wiki-updated` event, triggering **Deploy Wiki** manually, or waiting for the scheduled 6-hour refresh runs `.github/workflows/deploy.yml` and publishes `dist/` to GitHub Pages.

Custom domain (`public/CNAME`):

| Record type | Host | Value |
|---|---|---|
| `CNAME` | `wiki` | `xalitoria.github.io` |

## License

Copyright (C) 2026 Xalitoria. Licensed under the **GNU General Public License v3.0 or later** (`GPL-3.0-or-later`), see [`LICENSE`](LICENSE).
