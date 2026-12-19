import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { customizeConfigSyntax, hoconGrammar, yamlCodeTheme } from './scripts/config-code-theme.mjs';
import { customizeJvmSyntax, jvmCodeTheme } from './scripts/jvm-code-theme.mjs';
import { PROJECTS } from './scripts/projects.mjs';

function buildSidebar() {
  const byCategory = (cat) =>
    PROJECTS.filter((p) => p.category === cat).map((p) => ({
      label: p.name,
      collapsed: true,
      items: [{ autogenerate: { directory: p.slug } }],
    }));

  const extAttrs = { target: '_blank', rel: 'noopener noreferrer' };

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
    {
      label: 'Web Editors & Resources',
      items: [
        { label: 'XaliMenu Web Editor', link: 'https://menu.xali.to', attrs: extAttrs },
        { label: 'XaliCrates Web Editor', link: 'https://crate.xali.to', attrs: extAttrs },
        { label: 'Maven Repository', link: 'https://maven.xali.host/releases', attrs: extAttrs },
        { label: 'GitHub Organization', link: 'https://github.com/Xalitoria', attrs: extAttrs },
        { label: 'PaperMC Docs', link: 'https://docs.papermc.io/', attrs: extAttrs },
        { label: 'MiniMessage Docs', link: 'https://docs.advntr.dev/minimessage/format.html', attrs: extAttrs },
      ],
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
      customCss: [
        '@fontsource-variable/jetbrains-mono',
        '@fontsource-variable/jetbrains-mono/wght-italic.css',
        '@fontsource-variable/fira-code',
        './src/styles/custom.css',
      ],
      expressiveCode: {
        themes: ['catppuccin-mocha', 'gruvbox-light-soft'],
        customizeTheme(theme) {
          customizeJvmSyntax(theme);
          customizeConfigSyntax(theme);
        },
        plugins: [jvmCodeTheme, yamlCodeTheme],
        styleOverrides: {
          codeFontFamily:
            "'JetBrains Mono Variable', 'JetBrains Mono', 'Fira Code Variable', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          borderColor: 'var(--sl-color-gray-5)',
          borderRadius: '0.45rem',
          codeBackground: ({ theme }) =>
            theme.type === 'light' ? '#b5b8cc' : '#251d2e',
          frames: {
            editorTabBarBackground: ({ theme }) =>
              theme.type === 'light' ? '#aaadc4' : '#2d2338',
            editorActiveTabBackground: ({ theme }) =>
              theme.type === 'light' ? '#b5b8cc' : '#251d2e',
            editorActiveTabIndicatorTopColor: ({ theme }) =>
              theme.type === 'light' ? '#46358f' : '#cda8ed',
            terminalTitlebarBackground: ({ theme }) =>
              theme.type === 'light' ? '#aaadc4' : '#2d2338',
            terminalBackground: ({ theme }) =>
              theme.type === 'light' ? '#b5b8cc' : '#251d2e',
          },
        },
        shiki: {
          langs: [hoconGrammar],
          langAlias: {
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
