import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORG, PROJECTS, pageToSlug } from './projects.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'src', 'content', 'docs');
const KNOWN_SLUGS = new Set(PROJECTS.map((p) => p.slug));
const KNOWN_PAGES = new Map(PROJECTS.map((p) => [p.slug, new Set(p.pages.map((pg) => pg.toLowerCase()))]));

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
  return splitInlineCode(text)
    .map(({ code, text: part }) => {
      if (code) {
        const ticks = part.match(/^`+/)[0].length;
        return part.slice(ticks, part.length - ticks);
      }
      return part
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/<[^>]+>/g, '');
    })
    .join('')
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
  let inAdmonition = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (trimmed.startsWith(':::')) {
      inAdmonition = trimmed !== ':::';
      if (para.length > 0) break;
      continue;
    }
    if (inAdmonition) continue;
    if (trimmed === '') {
      if (para.length > 0) break;
      continue;
    }
    if (
      trimmed.startsWith('#') ||
      trimmed.startsWith('>') ||
      trimmed.startsWith('|') ||
      /^[-*+]\s/.test(trimmed) ||
      /^-{3,}$/.test(trimmed) ||
      trimmed.startsWith('<') ||
      /^\d+\.\s/.test(trimmed) ||
      (para.length === 0 && /^\*\*[^*]+\*\*\s*:?\s*$/.test(trimmed) && stripMarkdown(trimmed).endsWith(':'))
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

function maybeConvertConsoleFence(lines, startIdx, marker, info) {
  const lang = (info.split(/\s+/)[0] || '').toLowerCase();
  if (lang !== 'console') return { info, strip: false };
  let k = startIdx + 1;
  while (k < lines.length) {
    const cl = lines[k].match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (cl && cl[2][0] === marker[0] && cl[2].length >= marker.length && cl[3].trim() === '') break;
    if (/^\s*(?:user|root)\s+[$#]\s+/.test(lines[k])) {
      return { info: `bash${info.slice('console'.length)}`, strip: true };
    }
    k++;
  }
  return { info, strip: false };
}

function convertAlertsAndLinks(markdown, project, validPageBases) {
  const lines = markdown.split('\n');
  const out = [];
  let i = 0;
  let fence = null;
  let stripConsolePrompt = false;

  while (i < lines.length) {
    const line = lines[i];
    const fenceMatch = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);

    if (fence) {
      if (fenceMatch && fenceMatch[2][0] === fence[0] && fenceMatch[2].length >= fence.length && fenceMatch[3].trim() === '') {
        out.push(line);
        fence = null;
        stripConsolePrompt = false;
      } else if (stripConsolePrompt) {
        out.push(line.replace(/^(\s*)(?:user|root)\s+[$#]\s+/, '$1'));
      } else {
        out.push(line);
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
          const conv = maybeConvertConsoleFence(lines, nextIdx, nextFence[2], rawInfo);
          const hasTitle = /\btitle=/.test(conv.info);
          const safeTitle = fileLabel.label.replace(/`/g, '').replace(/\*\*/g, '').replace(/"/g, '\\"');
          const newInfo = hasTitle
            ? conv.info
            : conv.info
              ? `${conv.info} title="${safeTitle}"`
              : `text title="${safeTitle}"`;
          fence = nextFence[2];
          stripConsolePrompt = conv.strip;
          out.push(`${nextFence[1]}${nextFence[2]}${newInfo}`);
          i = nextIdx + 1;
          continue;
        }
      }
    }

    if (fenceMatch) {
      fence = fenceMatch[2];
      const conv = maybeConvertConsoleFence(lines, i, fenceMatch[2], fenceMatch[3].trim());
      stripConsolePrompt = conv.strip;
      out.push(conv.strip ? `${fenceMatch[1]}${fenceMatch[2]}${conv.info}` : line);
      i++;
      continue;
    }

    const alertMatch = line.match(/^(\s*)>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
    if (alertMatch) {
      const indent = alertMatch[1];
      const kind = ALERT_MAP[alertMatch[2].toUpperCase()];
      const alertLines = [];
      const contRe = new RegExp(`^${indent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}>\\s?`);
      i++;
      while (i < lines.length && contRe.test(lines[i])) {
        alertLines.push(lines[i].replace(contRe, ''));
        i++;
      }
      out.push(`${indent}:::${kind}`);
      for (const al of alertLines) {
        out.push(al ? `${indent}${rewriteInlineLinks(al, project, validPageBases)}` : '');
      }
      out.push(`${indent}:::`);
      continue;
    }

    out.push(rewriteInlineLinks(line, project, validPageBases));
    i++;
  }

  return out.join('\n');
}

function rewriteInlineLinks(line, project, validPageBases) {
  // Split around inline code spans (supporting multi-backtick spans) so we never touch code.
  return splitInlineCode(line)
    .map(({ code, text: part }) => {
      if (code) return part;
      return part.replace(/(!?\[[^\]]*\])\(([^)\s]+)(\s+"[^"]*")?\)/g, (full, label, target, titlePart = '') => {
        if (label.startsWith('!')) return full;
        if (target.startsWith('#') || target.startsWith('mailto:')) return full;

        // Rewrite cross-repo GitHub wiki or wiki.xalitoria.com URLs into Starlight internal links.
        const ghWiki = target.match(
          new RegExp(`^https://github\\.com/${ORG}/([a-z0-9-]+)/wiki(?:/([^#]+))?(#.+)?$`, 'i')
        );
        if (ghWiki && KNOWN_SLUGS.has(ghWiki[1].toLowerCase())) {
          const otherSlug = ghWiki[1].toLowerCase();
          const page = (ghWiki[2] || '').replace(/\/+$/, '').replace(/\.md$/i, '');
          if (page && page.toLowerCase() !== 'home' && !KNOWN_PAGES.get(otherSlug)?.has(page.toLowerCase())) {
            throw new Error(`Broken cross-wiki link in ${project.slug}: "${target}"`);
          }
          const anchor = ghWiki[3] || '';
          const sub = page && page.toLowerCase() !== 'home' ? `${page.toLowerCase()}/` : '';
          return `${label}(/${otherSlug}/${sub}${anchor}${titlePart})`;
        }

        const selfWiki = target.match(
          /^https:\/\/wiki\.xalitoria\.com\/([a-z0-9-]+)(?:\/([^#]*))?(#.+)?$/i
        );
        if (selfWiki && KNOWN_SLUGS.has(selfWiki[1].toLowerCase())) {
          const otherSlug = selfWiki[1].toLowerCase();
          const rawSub = (selfWiki[2] || '').replace(/\/+$/, '').replace(/\.md$/i, '');
          if (rawSub && rawSub.toLowerCase() !== 'home' && !KNOWN_PAGES.get(otherSlug)?.has(rawSub.toLowerCase())) {
            throw new Error(`Broken cross-wiki link in ${project.slug}: "${target}"`);
          }
          const anchor = selfWiki[3] || '';
          const sub = rawSub && rawSub.toLowerCase() !== 'home' ? `${rawSub.toLowerCase()}/` : '';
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

function classifyTabLabel(rawLabel) {
  const clean = stripMarkdown(rawLabel).replace(/:\s*$/, '').trim();

  // Language examples
  const ktMatch = clean.match(/^kotlin(?:\s+example)?(?:\s*\(([^)]+)\))?$/i);
  if (ktMatch) return { group: 'lang', label: 'Kotlin', note: ktMatch[1] || null };
  const javaMatch = clean.match(/^java(?:\s+example)?(?:\s*\(([^)]+)\))?$/i);
  if (javaMatch) return { group: 'lang', label: 'Java', note: javaMatch[1] || null };

  // Build tools
  if (/^gradle\s*\(kotlin(?:\s+dsl)?\)$/i.test(clean)) return { group: 'build-tool', label: 'Gradle (Kotlin DSL)' };
  if (/^gradle\s*\(groovy(?:\s+dsl)?\)$/i.test(clean)) return { group: 'build-tool', label: 'Gradle (Groovy DSL)' };
  if (/^gradle$/i.test(clean)) return { group: 'build-tool', label: 'Gradle' };
  if (/^maven$/i.test(clean)) return { group: 'build-tool', label: 'Maven' };

  // Gradle configuration style (util/Installation)
  if (/^standard\s+gradle\s+projects$/i.test(clean)) return { group: 'gradle-style', label: 'Standard Gradle' };
  if (/^with\s+the\s+xali-gradle\s+version\s+catalog$/i.test(clean)) return { group: 'gradle-style', label: 'xali-gradle Catalog' };

  // Deployment topology (checked before database because labels like "Single Server (SQLite)" mention SQLite)
  const singleMatch = clean.match(/^single(?:[-\s]+paper)?[-\s]+server(?:\s+(?:setup|installation))?(?:\s*\(([^)]+)\))?$/i);
  if (singleMatch) {
    return { group: 'deployment', label: 'Single Server', note: singleMatch[1] || null };
  }
  const multiMatch = clean.match(/^multi[-\s]+server(?:\s+(?:network|setup|installation|variable\s+sharing))?(?:\s*\(([^)]+)\))?$/i);
  if (multiMatch) {
    return { group: 'deployment', label: 'Multi-Server Network', note: multiMatch[1] || null };
  }

  // Database backends (strict setup-heading match only)
  const sqliteMatch = clean.match(/^sqlite(?:\s*\(([^)]+)\))?$/i);
  if (sqliteMatch) {
    return { group: 'database', label: 'SQLite', note: sqliteMatch[1] || null };
  }
  const mariaMatch = clean.match(/^(?:mariadb|mysql)(?:\s*(?:\/|or)\s*(?:mysql|mariadb))?(?:\s*\(([^)]+)\))?$/i);
  if (mariaMatch) {
    return { group: 'database', label: 'MariaDB / MySQL', note: mariaMatch[1] || null };
  }

  // Relay hosting
  const cfMatch = clean.match(/^cloudflare\s+workers(?:\s*\(([^)]+)\))?$/i);
  if (cfMatch) {
    return { group: 'relay-host', label: 'Cloudflare Workers', note: cfMatch[1] || null };
  }
  const nodeMatch = clean.match(/^(?:self[-\s]?hosted\s+)?node\.js(?:\s*\(([^)]+)\))?$/i);
  if (nodeMatch) {
    return { group: 'relay-host', label: 'Node.js', note: nodeMatch[1] || null };
  }

  // Plugin platform layouts (xali-gradle/Plugin-DSL)
  if (/^paper-only\s+plugin$/i.test(clean)) return { group: 'plugin-platform', label: 'Paper-Only' };
  if (/^velocity-only\s+plugin$/i.test(clean)) return { group: 'plugin-platform', label: 'Velocity-Only' };
  if (/^paper\s+and\s+velocity\s+multi-project\s+plugin$/i.test(clean)) {
    return { group: 'plugin-platform', label: 'Paper + Velocity' };
  }

  // Resource pack providers
  if (/^(?:nexo|itemsadder|vanilla)$/i.test(clean)) return { group: 'pack-plugin', label: clean };

  return null;
}

function escapeAttr(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function renderTabs(syncKey, items) {
  const blocks = items.map(({ label, note, content }) => {
    const body = note ? `*${note}*\n\n${content.trim()}` : content.trim();
    const icon = syncKey === 'lang' ? ` icon="seti:${label.toLowerCase()}"` : '';
    return `<TabItem label="${escapeAttr(label)}"${icon}>\n\n${body}\n\n</TabItem>`;
  });
  return `\n<Tabs syncKey="${escapeAttr(syncKey)}">\n${blocks.join('\n')}\n</Tabs>\n`;
}

/**
 * Promote consecutive sibling headings (level 2..4) that belong to the same
 * setup/language tab group into Starlight <Tabs>. Recurses into section bodies
 * so nested groups (e.g. Gradle styles inside a Build Tool tab) work cleanly.
 */
function promoteHeadingTabs(markdown, level = 2) {
  if (level > 4) return markdown;
  const lines = markdown.split('\n');
  const headingRe = new RegExp(`^#{${level}}\\s+(.+?)\\s*$`);
  const higherRe = level > 2 ? new RegExp(`^#{1,${level - 1}}\\s+`) : /^#\s+/;

  const sections = [];
  let current = { heading: null, rawHeading: null, lines: [] };
  let fence = null;

  for (const line of lines) {
    const fm = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fence) {
      current.lines.push(line);
      if (fm && fm[2][0] === fence[0] && fm[2].length >= fence.length && fm[3].trim() === '') {
        fence = null;
      }
      continue;
    }
    if (fm) {
      fence = fm[2];
      current.lines.push(line);
      continue;
    }

    const hm = line.match(headingRe);
    if (hm) {
      sections.push(current);
      current = { heading: hm[1], rawHeading: line, lines: [] };
      continue;
    }
    if (higherRe.test(line) && current.heading !== null) {
      sections.push(current);
      current = { heading: null, rawHeading: null, lines: [line] };
      continue;
    }
    current.lines.push(line);
  }
  sections.push(current);

  // Recurse into every section body at the next heading level first.
  for (const sec of sections) {
    sec.body = promoteHeadingTabs(sec.lines.join('\n'), level + 1);
  }

  const out = [];
  let i = 0;
  while (i < sections.length) {
    const sec = sections[i];
    const meta = sec.heading ? classifyTabLabel(sec.heading) : null;
    if (meta && sec.body.trim()) {
      const run = [{ label: meta.label, note: meta.note, content: sec.body, sec }];
      const seenLabels = new Set([meta.label]);
      let j = i + 1;
      while (j < sections.length) {
        const nextSec = sections[j];
        const nextMeta = nextSec.heading ? classifyTabLabel(nextSec.heading) : null;
        if (nextMeta && nextMeta.group === meta.group && !seenLabels.has(nextMeta.label) && nextSec.body.trim()) {
          run.push({ label: nextMeta.label, note: nextMeta.note, content: nextSec.body, sec: nextSec });
          seenLabels.add(nextMeta.label);
          j++;
        } else {
          break;
        }
      }

      if (run.length >= 2) {
        out.push(renderTabs(meta.group, run));
        i = j;
        continue;
      }
    }

    if (sec.rawHeading) {
      out.push(`${sec.rawHeading}\n${sec.body}`);
    } else {
      out.push(sec.body);
    }
    i++;
  }

  return out.join('\n');
}

function readFencedBlock(lines, startIdx) {
  const fm = lines[startIdx].match(/^(\s*)(`{3,}|~{3,})(.*)$/);
  if (!fm || fm[1].length > 0) return null;
  const marker = fm[2];
  const info = fm[3].trim();
  const lang = (info.split(/\s+/)[0] || '').toLowerCase();
  let endIdx = startIdx + 1;
  while (endIdx < lines.length) {
    const close = lines[endIdx].match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (close && close[2][0] === marker[0] && close[2].length >= marker.length && close[3].trim() === '') {
      return {
        start: startIdx,
        end: endIdx,
        lang,
        info,
        text: lines.slice(startIdx, endIdx + 1).join('\n'),
      };
    }
    endIdx++;
  }
  return null;
}

function nextNonBlank(lines, idx) {
  let k = idx;
  while (k < lines.length && lines[k].trim() === '') k++;
  return k;
}

/**
 * Promote consecutive bold-label + fenced-code blocks (e.g. **Kotlin:** / **Java:**,
 * **Gradle (Kotlin DSL):** / **Maven:**) and adjacent bare language/proxy fences
 * (kotlin+java, caddyfile+nginx) into Starlight <Tabs>.
 */
function promoteInlineCodeTabs(markdown) {
  const lines = markdown.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Pattern 1: Bold label line (**Kotlin:**, **Gradle (Kotlin DSL):**) followed by a code fence
    const boldMatch = line.match(/^\*\*([^*]+?):?\*\*:?\s*$/);
    if (boldMatch) {
      const meta = classifyTabLabel(boldMatch[1]);
      if (meta) {
        const items = [];
        const seen = new Set();
        let cursor = i;
        while (cursor < lines.length) {
          const bm = lines[cursor].match(/^\*\*([^*]+?):?\*\*:?\s*$/);
          if (!bm) break;
          const m = classifyTabLabel(bm[1]);
          if (!m || m.group !== meta.group || seen.has(m.label)) break;
          const fenceStart = nextNonBlank(lines, cursor + 1);
          if (fenceStart >= lines.length) break;
          const block = readFencedBlock(lines, fenceStart);
          if (!block) break;
          items.push({ label: m.label, content: block.text, end: block.end });
          seen.add(m.label);
          cursor = nextNonBlank(lines, block.end + 1);
        }
        if (items.length >= 2) {
          out.push(renderTabs(meta.group, items));
          i = items[items.length - 1].end + 1;
          continue;
        }
      }
    }

    // Pattern 2: Adjacent bare fenced code blocks (kotlin + java, or caddyfile + nginx)
    const firstFence = readFencedBlock(lines, i);
    if (firstFence) {
      const fenceGroups = {
        kotlin: { group: 'lang', label: 'Kotlin' },
        java: { group: 'lang', label: 'Java' },
        caddyfile: { group: 'reverse-proxy', label: 'Caddy' },
        nginx: { group: 'reverse-proxy', label: 'Nginx' },
      };
      const firstMeta = fenceGroups[firstFence.lang];
      if (firstMeta) {
        const items = [{ label: firstMeta.label, content: firstFence.text, end: firstFence.end }];
        const seen = new Set([firstMeta.label]);
        let cursor = nextNonBlank(lines, firstFence.end + 1);
        while (cursor < lines.length) {
          const nextBlock = readFencedBlock(lines, cursor);
          if (!nextBlock) break;
          const nm = fenceGroups[nextBlock.lang];
          if (!nm || nm.group !== firstMeta.group || seen.has(nm.label)) break;
          items.push({ label: nm.label, content: nextBlock.text, end: nextBlock.end });
          seen.add(nm.label);
          cursor = nextNonBlank(lines, nextBlock.end + 1);
        }
        if (items.length >= 2) {
          out.push(renderTabs(firstMeta.group, items));
          i = items[items.length - 1].end + 1;
          continue;
        }
      }

      // Copy normal code fence verbatim
      for (let k = firstFence.start; k <= firstFence.end; k++) {
        out.push(lines[k]);
      }
      i = firstFence.end + 1;
      continue;
    }

    out.push(line);
    i++;
  }

  return out.join('\n');
}

function promoteToTabs(markdown, { allowHeadingTabs = true } = {}) {
  let result = allowHeadingTabs ? promoteHeadingTabs(markdown, 2) : markdown;
  result = promoteInlineCodeTabs(result);
  return result;
}

function wrapMarkdownTables(markdown) {
  const lines = markdown.split('\n');
  const out = [];
  let i = 0;
  let fence = null;

  const isTableSep = (line) => /^\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
  const isTableRow = (line) => /^\|/.test(line);

  while (i < lines.length) {
    const line = lines[i];
    const fm = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fence) {
      out.push(line);
      if (fm && fm[2][0] === fence[0] && fm[2].length >= fence.length && fm[3].trim() === '') {
        fence = null;
      }
      i++;
      continue;
    }
    if (fm) {
      fence = fm[2];
      out.push(line);
      i++;
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const tableLines = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      out.push('<div class="xali-table-wrap">', '', ...tableLines, '', '</div>');
      continue;
    }

    out.push(line);
    i++;
  }

  return out.join('\n');
}

const SAFE_MDX_TAGS = /^<\/?(?:Tabs|TabItem|div|a|span|br|hr|sup|sub|kbd|details|summary)(?=[\s/>])/;
const SAFE_BLOCK_LINE = /^<\/?(?:Tabs|TabItem|div)(?:\s[^<>]*)?\/?>$/;

function splitInlineCode(line) {
  const out = [];
  let i = 0;
  let textStart = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let ticks = 1;
      while (i + ticks < line.length && line[i + ticks] === '`') ticks++;
      const delim = '`'.repeat(ticks);
      const close = line.indexOf(delim, i + ticks);
      if (close !== -1) {
        if (i > textStart) out.push({ code: false, text: line.slice(textStart, i) });
        out.push({ code: true, text: line.slice(i, close + ticks) });
        i = close + ticks;
        textStart = i;
        continue;
      }
      i += ticks;
      continue;
    }
    i++;
  }
  if (textStart < line.length) out.push({ code: false, text: line.slice(textStart) });
  return out;
}

function escapeMdxProse(markdown) {
  const lines = markdown.split('\n');
  const out = [];
  let fence = null;

  for (const line of lines) {
    const fm = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fence) {
      out.push(line);
      if (fm && fm[2][0] === fence[0] && fm[2].length >= fence.length && fm[3].trim() === '') {
        fence = null;
      }
      continue;
    }
    if (fm) {
      fence = fm[2];
      out.push(line);
      continue;
    }
    if (SAFE_BLOCK_LINE.test(line.trim())) {
      out.push(line);
      continue;
    }

    // Split around inline code spans (supporting multi-backtick spans) so code stays untouched.
    const parts = splitInlineCode(line);
    const escaped = parts
      .map(({ code, text: part }) => {
        if (code) return part;
        // Convert angle-bracket URLs like <https://menu.xali.to> into standard Markdown links.
        let text = part.replace(/<(https?:\/\/[^>\s]+)>/g, '[$1]($1)');
        // Escape bare curly braces so MDX does not evaluate them as JS expressions.
        text = text.replace(/\{/g, '\\{').replace(/\}/g, '\\}');
        // Escape angle brackets that are not our safe inline HTML/JSX tags (including MiniMessage `<tag:arg>` and `<a_b>`).
        text = text.replace(/<(\/?[A-Za-z][A-Za-z0-9:_.-]*(?:\s[^<>]*)?\/?)>/g, (full) =>
          SAFE_MDX_TAGS.test(full) ? full : `&lt;${full.slice(1, -1)}&gt;`
        );
        // Escape any remaining unclosed or non-tag `<`.
        text = text.replace(/<(?!\/?(?:Tabs|TabItem|div|a|span|br|hr|sup|sub|kbd|details|summary)(?=[\s/>]))/g, '&lt;');
        return text;
      })
      .join('');
    out.push(escaped);
  }

  return out.join('\n');
}

function buildPreReleaseBanner(project) {
  const message =
    project.category === 'libraries'
      ? `**${project.name}** is still on a \`0.x.x\` version. APIs, config options, and behavior can change or break between updates — pin your version, back up your project, and check the release notes before updating.`
      : `**${project.name}** is still on a \`0.x.x\` version. Configs, commands, APIs, and saved data can change or break between updates — always back up your server and check the release notes before updating.`;

  return [
    ':::caution[0.x.x — Early Development]',
    message,
    ':::',
  ].join('\n');
}

function buildProjectLinksBar(project) {
  const repoUrl = `https://github.com/${ORG}/${project.repo}`;
  const links = [];

  if (project.editor) {
    links.push({
      label: project.editor.label,
      href: project.editor.url,
      primary: true,
    });
  }
  links.push({ label: 'GitHub Repository', href: repoUrl });
  if (project.hasReleases) {
    links.push({ label: 'Releases', href: `${repoUrl}/releases` });
  }
  if (project.hasMaven) {
    links.push({ label: 'Maven Packages', href: 'https://maven.xali.host/releases' });
  }
  links.push({ label: 'Issues', href: `${repoUrl}/issues` });
  if (project.hasApiLicense || project.license?.includes('MPL-2.0 (API)')) {
    links.push({ label: 'Plugin License: GPL-3.0-or-later', href: `${repoUrl}/blob/main/LICENSE` });
    links.push({ label: 'API License: MPL-2.0', href: `${repoUrl}/blob/main/api/LICENSE` });
  } else if (project.license) {
    links.push({ label: `License: ${project.license}`, href: `${repoUrl}/blob/main/LICENSE` });
  }

  const anchors = links
    .map(({ label, href, primary }) => {
      const cls = primary ? ' class="xali-link-primary"' : '';
      return `  <a href="${href}" target="_blank" rel="noopener noreferrer"${cls}>${label} ↗</a>`;
    })
    .join('\n');

  return `<div class="xali-project-links not-content">\n${anchors}\n</div>`;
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
  let tabGroups = 0;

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
    const converted = convertAlertsAndLinks(body, project, validPageBases);
    const description = extractDescription(converted, project.summary);
    let finalBody = promoteToTabs(converted, { allowHeadingTabs: base !== 'Troubleshooting' });
    const pageTabCount = (finalBody.match(/<Tabs\b/g) || []).length;
    tabGroups += pageTabCount;
    finalBody = wrapMarkdownTables(finalBody);

    if (base === 'Home') {
      const preReleaseBanner = project.stable === false ? buildPreReleaseBanner(project) : null;
      const header = preReleaseBanner
        ? `${buildProjectLinksBar(project)}\n\n${preReleaseBanner}`
        : buildProjectLinksBar(project);
      finalBody = `${header}\n\n${finalBody}`;
    }

    const useMdx = pageTabCount > 0;
    if (useMdx) {
      finalBody = `import { Tabs, TabItem } from '@astrojs/starlight/components';\n\n${escapeMdxProse(finalBody)}`;
    }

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

    const ext = useMdx ? 'mdx' : 'md';
    const outName = base === 'Home' ? `index.${ext}` : `${pageToSlug(base)}.${ext}`;
    fs.writeFileSync(path.join(destDir, outName), `${frontmatter}${finalBody.trimEnd()}\n`, 'utf8');
    count++;
  }

  return { count, tabGroups };
}

function main() {
  const tmpRoot = mode === 'remote' ? fs.mkdtempSync(path.join(os.tmpdir(), 'xali-wiki-')) : null;
  let total = 0;
  let totalTabs = 0;

  try {
    console.log(`Importing ${PROJECTS.length} Xalitoria wikis (mode: ${mode})...`);
    for (const project of PROJECTS) {
      const { count, tabGroups } = importProject(project, tmpRoot);
      total += count;
      totalTabs += tabGroups;
      console.log(`  - ${project.slug}: ${count} pages (${tabGroups} tab groups)`);
    }
    console.log(`Done: imported ${total} pages (${totalTabs} tab groups) into src/content/docs/.`);
  } finally {
    if (tmpRoot) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }
}

main();
