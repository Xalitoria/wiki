# Xalitoria Wiki

Documentation site for Xalitoria's public Paper, Folia, and Velocity plugins, extensions, and Kotlin libraries. It is built with [Astro Starlight](https://starlight.astro.build/) and hosted on GitHub Pages at **https://wiki.xalitoria.com**.

> [!NOTE]
> **AI assistance:** We use AI to help write code, tests, and docs across Xalitoria projects. A human carefully reviews and tests everything before it is released.

> [!WARNING]
> **0.x.x — Early Development:** Any plugin or library on a `0.x.x` version is still in active development. Configs, commands, APIs, and saved data can change or break between updates. Always back up your server (or pin your library version) and check the release notes before updating. Once a project reaches `1.0.0` (like XaliChat), we keep configs and saved data compatible within the same major version.

## How it works

Each project stores its docs in its own `wiki/` folder next to its source code. Building the site happens in two steps:

1. `scripts/import-wikis.mjs` pulls every project's `wiki/*.md` pages and prepares them as Markdown/MDX files. It adds Starlight frontmatter (the page settings block at the top of each file, including **Edit page** links), rewrites wiki links, and turns GitHub Alerts into Starlight admonitions (colored callout boxes).
2. Astro compiles those prepared pages into a single searchable static website.

To show the same code example in Kotlin and Java, place the two code blocks right next to each other and label their fences (the ```` ``` ```` lines around each code block) `kotlin` and `java`. The site turns them into tabs and remembers whichever language the reader picks.

Kotlin and Java blocks use the site's light and dark syntax themes:
- Declarations and simple values are bold.
- Annotations are light gray (slate gray in the light theme).
- Mutable names are underlined.
- Static and companion members are italicized when their declarations are shown.

Use `yaml` or `hocon` fences for config examples. Both themes highlight keys, values, comments, and MiniMessage tags.

### Documented repositories

- **Plugins**: `xali-chat`, `xali-menu`, `xali-crates`, `xali-friends`, `xali-playtime`, `xali-redeem`, `xali-refer`, `xali-vote`, `uppercut`
- **Extensions**: `xali-menu-ext`
- **Libraries & Build Tools**: `xali-util`, `xali-gradle`, `k2wasm`

## Local development

### Prerequisites

- **Node.js** `22+` (with its bundled **npm**)
- **Git** (needed to fetch docs from GitHub during remote imports)

Install packages and start the local preview server:

```bash
npm ci
npm run dev
```

Open **http://localhost:4321** in your browser to preview the site.

`npm run dev` downloads the latest `wiki/` files from each public GitHub repository first. If you already have the repositories checked out on your machine, use `npm run dev:local` or `npm run build:local` to import straight from disk instead. Local mode expects this folder layout relative to `wiki/`:

```text
parent-folder/
├── k2wasm/wiki/            # ../../k2wasm/wiki/ from wiki/
└── workspace/
    ├── chat/wiki/          # ../chat/wiki/ from wiki/
    ├── menu/wiki/          # ../menu/wiki/ from wiki/
    ├── ...                 # sibling plugin, extension, and library folders
    └── wiki/               # this repository
```

## Deployment

The workflow `.github/workflows/deploy.yml` builds `dist/` and publishes it to GitHub Pages whenever any of these happen:

- Someone pushes to `main`.
- Another repo sends a `wiki-updated` event.
- A maintainer runs the manual workflow (**GitHub Actions** -> **Deploy Wiki** -> **Run workflow**).
- The automatic 6-hour scheduled refresh runs.

Custom domain (`public/CNAME`):

| Record type | Host | Value |
|---|---|---|
| `CNAME` | `wiki` | `xalitoria.github.io` |

## License

Copyright (C) 2026 Xalitoria. Licensed under the **GNU General Public License v3.0 or later** (`GPL-3.0-or-later`). See [`LICENSE`](LICENSE).
