import { InlineStyleAnnotation } from '@expressive-code/core';
import { LineCounter, isCollection, parseAllDocuments, visit } from 'yaml';

const palettes = {
  dark: {
    key: '#c996ff', string: '#9cc8ff', number: '#f5c66f', literal: '#ff819a',
    tag: '#ddd4ff', comment: '#8391ae',
  },
  light: {
    key: '#53257B', string: '#19467c', number: '#68420c', literal: '#862c48',
    tag: '#453271', comment: '#444e65',
  },
};

const formattingPattern = String.raw`</?(?:[a-z][a-z0-9_:-]*|#[0-9a-f]{6})(?::[^>"'\r\n]*)?>|[&§](?:#[0-9a-f]{6}|[0-9a-fk-or])|%[a-z0-9_.:-]+%|\{[a-z0-9_.:-]+\}`;
const inlineFormatting = {
  name: 'markup.inline-format.xali-config',
  match: '(?i)' + formattingPattern,
};

const hoconKey = String.raw`(?:"(?:\\.|[^"\\])*"|[\w.\-]+)`;
const valueBoundary = String.raw`(?=$|[ \t,\]}#]|//)`;

export const hoconGrammar = {
  name: 'hocon',
  scopeName: 'source.hocon',
  patterns: [
    { name: 'comment.line.hocon', match: String.raw`(?:#|//).*$` },
    { name: 'entity.name.section.hocon', match: String.raw`${hoconKey}(?=[ \t]*(?:[=:][ \t]*)?\{)` },
    { name: 'entity.name.key.hocon', match: String.raw`${hoconKey}(?=[ \t]*(?:\+=|[=:]))` },
    { name: 'string.quoted.triple.hocon', begin: '"""', end: '"""', patterns: [inlineFormatting] },
    {
      name: 'string.quoted.double.hocon',
      begin: '"',
      end: '"',
      patterns: [{ name: 'constant.character.escape.hocon', match: String.raw`\\.` }, inlineFormatting],
    },
    { name: 'markup.inline-format.xali-config', match: String.raw`\$\{[^}\r\n]+\}` },
    { name: 'keyword.control.hocon', match: String.raw`\b(?:include(?=[ \t]+)|(?:required|file|url|classpath)(?=[ \t]*\())` },
    { name: 'constant.language.hocon', match: String.raw`(?:true|false|null)${valueBoundary}` },
    {
      name: 'constant.numeric.hocon',
      match: String.raw`-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?:ns|us|µs|ms|[smhdt])?${valueBoundary}`,
    },
    { name: 'punctuation.separator.hocon', match: String.raw`\+=|[=:{}\[\],()]` },
    { name: 'string.unquoted.hocon', match: String.raw`(?:[^\s=:{}\[\],()"#$\/]|\/(?!\/))+` },
  ],
};

export function customizeConfigSyntax(theme) {
  const colors = palettes[theme.type];
  const rules = [
    ['string', '', ['source.yaml string', 'string.quoted.double.yaml', 'string.quoted.single.yaml', 'source.hocon string', 'source.yaml punctuation.definition.string', 'source.hocon punctuation.definition.string']],
    ['key', '', ['entity.name.tag.yaml', 'entity.name.key.hocon']],
    ['key', 'bold', ['entity.name.section.hocon', 'source.yaml keyword.control', 'keyword.control.hocon']],
    ['number', '', ['source.yaml constant.numeric', 'constant.numeric.hocon']],
    ['literal', 'bold', ['constant.language.boolean.yaml', 'constant.language.null.yaml', 'constant.language.hocon']],
    ['tag', '', ['markup.inline-format.xali-config', 'storage.type.tag-handle.yaml']],
    ['comment', 'italic', ['source.yaml comment', 'source.hocon comment', 'source.yaml punctuation.definition.comment', 'source.hocon punctuation.definition.comment']],
  ];
  for (const [role, fontStyle, scope] of rules) {
    theme.settings.push({ scope, settings: { foreground: colors[role], fontStyle } });
  }
}

export const yamlCodeTheme = {
  name: 'YAML section keys and inline formatting',
  hooks: {
    annotateCode({ codeBlock, styleVariants }) {
      if (codeBlock.language !== 'yaml' && codeBlock.language !== 'yml') return;
      const lines = codeBlock.getLines();
      const source = lines.map(line => line.text).join('\n');
      const lineCounter = new LineCounter();
      const formatting = new RegExp(formattingPattern, 'gi');

      function annotate(start, end, role, bold = false) {
        const from = lineCounter.linePos(start);
        const to = lineCounter.linePos(end);
        if (from.line !== to.line || from.col === to.col) return;
        for (const [styleVariantIndex, variant] of styleVariants.entries()) {
          lines[from.line - 1].addAnnotation(new InlineStyleAnnotation({
            inlineRange: { columnStart: from.col - 1, columnEnd: to.col - 1 },
            color: palettes[variant.theme.type][role],
            styleVariantIndex,
            bold,
          }));
        }
      }

      // The parsed ranges keep block scalar contents separate from mapping keys and comments.
      for (const doc of parseAllDocuments(source, { lineCounter })) {
        visit(doc, {
          Pair(_, { key, value }) {
            const empty = !value || value.range && value.range[0] === value.range[1];
            if (key?.range && (empty || isCollection(value) && !value.flow)) {
              annotate(key.range[0], key.range[1], 'key', true);
            }
          },
          Scalar(_, node, path) {
            if (typeof node.value !== 'string' || !node.range || path.at(-1)?.key === node) return;
            const [start, end] = node.range;
            const valueStart = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED'
              ? source.indexOf('\n', start) + 1
              : start;
            if (valueStart < start) return;
            for (const match of source.slice(valueStart, end).matchAll(formatting)) {
              const offset = valueStart + match.index;
              annotate(offset, offset + match[0].length, 'tag');
            }
          },
        });
      }
    },
  },
};
