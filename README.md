# Xalitoria Wiki

Documentation site for Xalitoria's public Paper, Folia, and Velocity plugins, extensions, and Kotlin libraries, built with [Astro Starlight](https://starlight.astro.build/) and hosted on GitHub Pages at **https://wiki.xalitoria.com**.

> [!NOTE]
> **AI assistance:** We use AI to help write code, tests, and docs across Xalitoria projects. A human carefully reviews and tests everything before it is released.

> [!WARNING]
> **0.x.x versions can break things:** Any plugin or library on a `0.x.x` version is still in active development. Configs, commands, APIs, and saved data can change or break between updates, so always back up your server and check the changelog before updating. Once a project reaches `1.0.0` (like XaliChat), updates stay backward compatible.

## How it works

Documentation lives alongside the source code inside each public repository's `wiki/` directory. At build time, `scripts/import-wikis.mjs` pulls every project's `wiki/*.md` pages, adds Starlight frontmatter (including direct **Edit page** links back to the source repository), rewrites intra-wiki links, converts GitHub Alerts into Starlight admonitions, and builds a single searchable static site.

To show the same example in Kotlin and Java, put the two code blocks next to each other and label their fences `kotlin` and `java`. The wiki shows them as tabs and remembers which language the reader picks.

Kotlin and Java examples use the wiki's light and dark syntax themes. Declarations and simple values are bold. Annotations are platinum (a slate gray in the light theme). Mutable names are underlined, and static and companion members are italicized when the example shows their declarations.

Use `yaml` or `hocon` fences for configuration examples. Both themes highlight section keys, values, comments, and MiniMessage tags.

### Documented repositories

- **Plugins**: `xali-chat`, `xali-menu`, `xali-crates`, `xali-friends`, `xali-playtime`, `xali-redeem`, `xali-refer`, `xali-vote`
- **Extensions**: `xali-menu-ext`
- **Libraries & Build Tools**: `xali-util`, `xali-gradle`, `k2wasm`

## Local development

```bash
npm install
npm run dev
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
