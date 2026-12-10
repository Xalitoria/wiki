import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { PROJECTS } from './scripts/projects.mjs';

function buildSidebar() {
  const byCategory = (cat) =>
    PROJECTS.filter((p) => p.category === cat).map((p) => ({
      label: p.name,
      collapsed: true,
      items: [{ autogenerate: { directory: p.slug } }],
    }));

  return [
    { label: 'Welcome', slug: '' },
    {
      label: 'Plugins',
      items: byCategory('plugins'),
    },
    {
      label: 'Extensions',
      items: byCategory('extensions'),
    },
    {
      label: 'Libraries & Build Tools',
      items: byCategory('libraries'),
    },
  ];
}

export default defineConfig({
  site: 'https://wiki.xalitoria.com',
  integrations: [
    starlight({
      title: 'Xalitoria Wiki',
      description: 'Official documentation for Xalitoria Paper, Folia, and Velocity plugins, extensions, and Kotlin libraries.',
      favicon: '/favicon.png',
      head: [
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/xalitoria-icon.png' } },
        { tag: 'meta', attrs: { property: 'og:image', content: 'https://wiki.xalitoria.com/xalitoria-icon.png' } },
      ],
      logo: {
        src: './src/assets/xalitoria-logo.png',
        alt: 'Xalitoria',
      },
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/Xalitoria' },
      ],
      customCss: ['./src/styles/custom.css'],
      expressiveCode: {
        themes: ['rose-pine', 'gruvbox-light-soft'],
        styleOverrides: {
          borderColor: 'var(--sl-color-gray-5)',
          codeBackground: ({ theme }) =>
            theme.type === 'light' ? '#e4dad1' : '#211a26',
          frames: {
            editorTabBarBackground: ({ theme }) =>
              theme.type === 'light' ? '#dcd0c6' : '#281f2e',
            editorActiveTabBackground: ({ theme }) =>
              theme.type === 'light' ? '#e4dad1' : '#211a26',
            terminalTitlebarBackground: ({ theme }) =>
              theme.type === 'light' ? '#dcd0c6' : '#281f2e',
            terminalBackground: ({ theme }) =>
              theme.type === 'light' ? '#e4dad1' : '#211a26',
          },
        },
        shiki: {
          langAlias: {
            hocon: 'hcl',
            conf: 'ini',
            caddyfile: 'nginx',
          },
        },
      },
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
      sidebar: buildSidebar(),
      lastUpdated: false,
    }),
  ],
});
