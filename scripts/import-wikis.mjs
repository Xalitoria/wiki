import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORG, PROJECTS, pageToSlug } from './projects.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'src', 'content', 'docs');

const args = new Set(process.argv.slice(2));
const mode = args.has('--local') ? 'local' : 'remote';

const ALERT_MAP = {
  NOTE: 'note',
  TIP: 'tip',
  IMPORTANT: 'note[Important]',
  WARNING: 'caution',
  CAUTION: 'danger',
};

const FORBIDDEN = [
  /xali-craft/i,
  /scripts\/xali\b/i,
  /\bxali\.workspace\b/i,
];

function stripMarkdown(text) {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTitleAndBody(raw, fallbackTitle) {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let title = fallbackTitle;
  let bodyStart = 0;

  while (bodyStart < lines.length && lines[bodyStart].trim() === '') {
    bodyStart++;
  }

  if (bodyStart < lines.length && /^#\s+/.test(lines[bodyStart])) {
    title = stripMarkdown(lines[bodyStart].replace(/^#\s+/, '').trim());
    bodyStart++;
    while (bodyStart < lines.length && lines[bodyStart].trim() === '') {
      bodyStart++;
    }
  }

  return { title, body: lines.slice(bodyStart).join('\n') };
}

function extractDescription(body, fallback) {
  const lines = body.split('\n');
  const para = [];
  let inCode = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (trimmed === '') {
      if (para.length > 0) break;
      continue;
    }
    if (
      trimmed.startsWith('#') ||
      trimmed.startsWith('>') ||
      trimmed.startsWith('|') ||
      trimmed.startsWith('-') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith(':::') ||
      /^\d+\.\s/.test(trimmed)
    ) {
      if (para.length > 0) break;
      continue;
    }
    para.push(trimmed);
  }

  const text = stripMarkdown(para.join(' ')) || fallback;
  if (text.length <= 160) return text;
  const cut = text.slice(0, 157);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:!?-]+$/, '')}...`;
}

function parseFileLabel(line) {
  const patterns = [
    /^(\s*)(?:\*\*File:?\*\*|\*\*FILE:?\*\*)\s+`([^`]+)`(?:\s+\*?(\([^)]+\))\*?)?\s*:?\s*$/,
    /^(\s*)\*\*`([^`\s]+(?:\/[^`\s]*|\.[A-Za-z0-9_-]+))`\*\*(?:\s+\*?(\([^)]+\))\*?)?\s*:?\s*$/,
    /^(\s*)`([^`\s]+(?:\/[^`\s]*|\.[A-Za-z0-9_-]+))`(?:\s+\*?(\([^)]+\))\*?)?\s*:?\s*$/,
  ];
  for (const pat of patterns) {
    const m = line.match(pat);
    if (m) {
      const label = m[3] ? `${m[2]} ${m[3]}` : m[2];
      return { indent: m[1], label };
    }
  }
  return null;
}

function convertAlertsAndLinks(markdown, project, validPageBases) {
  const lines = markdown.split('\n');
  const out = [];
  let i = 0;
  let fence = null;

  while (i < lines.length) {
    const line = lines[i];
    const fenceMatch = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);

    if (fence) {
      out.push(line);
      if (fenceMatch && fenceMatch[2][0] === fence[0] && fenceMatch[2].length >= fence.length && fenceMatch[3].trim() === '') {
        fence = null;
      }
      i++;
      continue;
    }

    // Promote a standalone **File:** `path` label right before a code fence into Expressive Code's title="...".
    const fileLabel = parseFileLabel(line);
    if (fileLabel) {
      let nextIdx = i + 1;
      if (nextIdx < lines.length && lines[nextIdx].trim() === '') {
        nextIdx++;
      }
      if (nextIdx < lines.length) {
        const nextFence = lines[nextIdx].match(/^(\s*)(`{3,}|~{3,})(.*)$/);
        if (nextFence && nextFence[1].length === fileLabel.indent.length) {
          const rawInfo = nextFence[3].trim();
          const hasTitle = /\btitle=/.test(rawInfo);
          const safeTitle = fileLabel.label.replace(/"/g, '\\"');
          const newInfo = hasTitle
            ? rawInfo
            : rawInfo
              ? `${rawInfo} title="${safeTitle}"`
              : `text title="${safeTitle}"`;
          fence = nextFence[2];
          out.push(`${nextFence[1]}${nextFence[2]}${newInfo}`);
          i = nextIdx + 1;
          continue;
        }
      }
    }

    if (fenceMatch) {
      fence = fenceMatch[2];
      out.push(line);
      i++;
      continue;
    }

    const alertMatch = line.match(/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
    if (alertMatch) {
      const kind = ALERT_MAP[alertMatch[1].toUpperCase()];
      const alertLines = [];
      i++;
      while (i < lines.length && /^>/.test(lines[i])) {
        alertLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      out.push(`:::${kind}`);
      for (const al of alertLines) {
        out.push(rewriteInlineLinks(al, project, validPageBases));
      }
      out.push(':::');
      continue;
    }

    out.push(rewriteInlineLinks(line, project, validPageBases));
    i++;
  }

  return out.join('\n');
}

function rewriteInlineLinks(line, project, validPageBases) {
  // Split around inline code spans so we never touch code.
  const parts = line.split(/(`+[^`]*`+)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/(!?\[[^\]]*\])\(([^)\s]+)(\s+"[^"]*")?\)/g, (full, label, target, titlePart = '') => {
        if (label.startsWith('!')) return full;
        if (target.startsWith('#') || target.startsWith('mailto:')) return full;

        // Rewrite cross-repo GitHub wiki or wiki.xalitoria.com URLs into Starlight internal links.
        const ghWiki = target.match(
          new RegExp(`^https://github\\.com/${ORG}/(xali-[a-z0-9-]+)/wiki(?:/([^#]+))?(#.+)?$`, 'i')
        );
        if (ghWiki) {
          const otherSlug = ghWiki[1].toLowerCase();
          const page = (ghWiki[2] || '').replace(/\.md$/i, '');
          const anchor = ghWiki[3] || '';
          const sub = page && page !== 'Home' ? `${page.toLowerCase()}/` : '';
          return `${label}(/${otherSlug}/${sub}${anchor}${titlePart})`;
        }

        const selfWiki = target.match(
          /^https:\/\/wiki\.xalitoria\.com\/(xali-[a-z0-9-]+)(?:\/([^#]*))?(#.+)?$/i
        );
        if (selfWiki) {
          const otherSlug = selfWiki[1].toLowerCase();
          const rawSub = (selfWiki[2] || '').replace(/\/+$/, '').replace(/\.md$/i, '');
          const anchor = selfWiki[3] || '';
          const sub = rawSub && rawSub !== 'Home' ? `${rawSub.toLowerCase()}/` : '';
          return `${label}(/${otherSlug}/${sub}${anchor}${titlePart})`;
        }

        if (/^https?:\/\//i.test(target)) return full;
        if (target.startsWith('/')) return full;

        const [rawPage, rawAnchor] = target.split('#');
        const base = rawPage.replace(/\.md$/i, '');
        if (!base) return full;

        if (!validPageBases.has(base)) {
          throw new Error(`Broken intra-wiki link in ${project.slug}: "${target}"`);
        }

        const sub = pageToSlug(base);
        const anchor = rawAnchor ? `#${rawAnchor}` : '';
        const href = sub ? `/${project.slug}/${sub}/${anchor}` : `/${project.slug}/${anchor}`;
        return `${label}(${href}${titlePart})`;
      });
    })
    .join('');
}

function fetchRemoteWiki(project, tmpRoot) {
  const cloneDir = path.join(tmpRoot, project.repo);
  const url = `https://github.com/${ORG}/${project.repo}.git`;
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };

  execFileSync(
    'git',
    ['clone', '--quiet', '--depth', '1', '--filter=blob:none', '--sparse', url, cloneDir],
    { env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  execFileSync('git', ['-C', cloneDir, 'sparse-checkout', 'set', 'wiki'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return path.join(cloneDir, 'wiki');
}

function importProject(project, tmpRoot) {
  const sourceDir =
    mode === 'local'
      ? path.resolve(ROOT, '..', project.localDir, 'wiki')
      : fetchRemoteWiki(project, tmpRoot);

  if (!fs.existsSync(sourceDir)) {
    throw new Error(`Missing wiki directory for ${project.slug}: ${sourceDir}`);
  }

  const destDir = path.join(DOCS_DIR, project.slug);
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });

  const mdFiles = fs
    .readdirSync(sourceDir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort();

  const validPageBases = new Set(mdFiles.map((f) => f.slice(0, -3)));
  let count = 0;

  for (const file of mdFiles) {
    const base = file.slice(0, -3);
    const raw = fs.readFileSync(path.join(sourceDir, file), 'utf8');

    for (const pattern of FORBIDDEN) {
      if (pattern.test(raw)) {
        throw new Error(`Forbidden private reference matching ${pattern} in ${project.repo}/wiki/${file}`);
      }
    }

    const fallbackTitle = base === 'Home' ? project.name : base.replace(/-/g, ' ');
    const { title, body } = extractTitleAndBody(raw, fallbackTitle);
    const transformed = convertAlertsAndLinks(body, project, validPageBases);
    const description = extractDescription(transformed, project.summary);

    const orderIdx = project.pages.indexOf(base);
    const order = base === 'Home' ? 0 : orderIdx >= 0 ? orderIdx : 100;
    const sidebarLabel = base === 'Home' ? 'Overview' : title;
    const editUrl = `https://github.com/${ORG}/${project.repo}/edit/main/wiki/${file}`;

    const frontmatter = [
      '---',
      `title: ${JSON.stringify(title)}`,
      `description: ${JSON.stringify(description)}`,
      `editUrl: ${JSON.stringify(editUrl)}`,
      'sidebar:',
      `  label: ${JSON.stringify(sidebarLabel)}`,
      `  order: ${order}`,
      '---',
      '',
    ].join('\n');

    const outName = base === 'Home' ? 'index.md' : `${pageToSlug(base)}.md`;
    fs.writeFileSync(path.join(destDir, outName), `${frontmatter}${transformed.trimEnd()}\n`, 'utf8');
    count++;
  }

  return count;
}

function main() {
  const tmpRoot = mode === 'remote' ? fs.mkdtempSync(path.join(os.tmpdir(), 'xali-wiki-')) : null;
  let total = 0;

  try {
    console.log(`Importing ${PROJECTS.length} Xalitoria wikis (mode: ${mode})...`);
    for (const project of PROJECTS) {
      const count = importProject(project, tmpRoot);
      total += count;
      console.log(`  - ${project.slug}: ${count} pages`);
    }
    console.log(`Done: imported ${total} pages into src/content/docs/.`);
  } finally {
    if (tmpRoot) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }
}

main();
