import { fileURLToPath } from 'node:url';
import { InlineStyleAnnotation } from '@expressive-code/core';
import { Language, Parser } from 'web-tree-sitter';

const palettes = {
  dark: {
    keyword: '#ae82d8', type: '#8fa9d4', global: '#85bad6', local: '#dca4cd',
    parameter: '#d68283', function: '#e3a088', annotation: '#e5e4e2', string: '#afc0e8', number: '#e3c17d',
    literal: '#efaab9', comment: '#909fba', text: '#e4ddec',
  },
  light: {
    keyword: '#401863', type: '#234777', global: '#13536d', local: '#74296f',
    parameter: '#8c2739', function: '#773c0e', annotation: '#454857', string: '#344954', number: '#604216',
    literal: '#7e2844', comment: '#444e65', text: '#1f2030',
  },
};

const grammarPackages = {
  java: 'tree-sitter-java/tree-sitter-java.wasm',
  kotlin: '@tree-sitter-grammars/tree-sitter-kotlin/tree-sitter-kotlin.wasm',
};

const parsers = new Map();
const parserRuntime = Parser.init();

async function getParser(language) {
  if (!parsers.has(language)) {
    parsers.set(language, (async () => {
      await parserRuntime;
      const grammar = await Language.load(fileURLToPath(import.meta.resolve(grammarPackages[language])));
      const parser = new Parser();
      parser.setLanguage(grammar);
      return parser;
    })());
  }
  return parsers.get(language);
}

export function customizeJvmSyntax(theme) {
  const colors = palettes[theme.type];
  const rules = [
    ['text', '', ['keyword.operator', 'punctuation', 'meta.import', 'entity.name.package']],
    ['keyword', 'bold', ['keyword.control', 'keyword.hard', 'keyword.soft', 'storage.modifier', 'storage.type.primitive']],
    ['type', 'bold', ['entity.name.type', 'entity.other.inherited-class', 'storage.type']],
    ['annotation', '', ['entity.name.type.annotation', 'storage.type.annotation', 'punctuation.definition.annotation']],
    ['function', '', ['entity.name.function']],
    ['parameter', '', ['variable.parameter']],
    ['string', '', ['string', 'punctuation.definition.string']],
    ['number', 'bold', ['constant.numeric']],
    ['literal', 'bold', ['constant.language', 'string.quoted.single']],
    ['comment', 'italic', ['comment', 'punctuation.definition.comment']],
  ];
  for (const [role, fontStyle, scopes] of rules) {
    theme.settings.push({
      scope: Object.keys(grammarPackages).flatMap(language => scopes.flatMap(scope => [
        // Both inherited scopes (e.g. string) and the grammar's language-specific form.
        `source.${language} ${scope}`,
        `${scope}.${language}`,
      ])),
      settings: { foreground: colors[role], fontStyle },
    });
  }
}

const scopes = new Set([
  'annotation_type_body', 'block', 'catch_clause', 'class_body', 'class_declaration',
  'constructor_declaration', 'enhanced_for_statement', 'enum_body', 'for_statement',
  'for_expression', 'function_declaration', 'interface_body', 'lambda_expression',
  'lambda_literal', 'method_declaration',
]);
const typeDeclarations = new Set([
  'annotation_type_declaration', 'class_declaration', 'enum_declaration', 'interface_declaration',
  'object_declaration', 'record_declaration', 'type_alias',
]);
const callables = new Set(['constructor_declaration', 'function_declaration', 'method_declaration']);
const parameterDeclarations = new Set([
  'catch_formal_parameter', 'class_parameter', 'formal_parameter', 'parameter', 'spread_parameter',
]);
const memberScopes = new Set(['annotation_type_body', 'class_body', 'enum_body', 'interface_body']);
const annotations = new Set(['annotation', 'file_annotation', 'marker_annotation']);
const booleanLiterals = new Set(['true', 'false', 'null', 'null_literal']);
const numericLiterals = new Set([
  'binary_integer_literal', 'decimal_floating_point_literal', 'decimal_integer_literal',
  'float_literal', 'hex_floating_point_literal', 'hex_integer_literal', 'number_literal',
  'octal_integer_literal',
]);

function modifiers(node) {
  return node.children.find(child => child.type === 'modifiers')?.children.map(child => child.type) ?? [];
}

function lastIdentifier(node) {
  if (node?.type === 'identifier') return node;
  if (node?.type === 'navigation_expression') return node.lastNamedChild;
  return null;
}

export async function jvmTokenStyles(language, code) {
  const parser = await getParser(language);
  const tree = parser.parse(code);
  try {
    const tokens = new Map();
    const references = [];

    function mark(node, style) {
      // An annotation's name is also a type or a reference; the annotation style wins.
      if (tokens.get(node?.startIndex)?.role === 'annotation') return;
      if (node && !node.isMissing && node.startPosition.row === node.endPosition.row) {
        tokens.set(node.startIndex, { node, ...style });
      }
    }

    function declare(node, scope, style, availableFrom = 0) {
      if (!node || node.type !== 'identifier' || node.isMissing) return;
      const declarations = scope.names.get(node.text) ?? [];
      declarations.push({ style, availableFrom });
      scope.names.set(node.text, declarations);
      mark(node, { ...style, bold: true });
    }

    function collect(node, parentScope, companion = false) {
      const scope = scopes.has(node.type) ? { parent: parentScope, names: new Map() } : parentScope;
      const name = node.childForFieldName('name');
      const parentType = node.parent?.type;
      const inCompanion = node.type === 'companion_object' || companion && !typeDeclarations.has(node.type);

      if (annotations.has(node.type)) {
        // Java names the annotation with an identifier; Kotlin with a user type, possibly inside a constructor call.
        const nameType = node.children.find(child => child.type === 'user_type')
          ?? node.children.find(child => child.type === 'constructor_invocation')?.children.find(child => child.type === 'user_type');
        const names = nameType ? nameType.children.filter(child => child.type === 'identifier')
          : node.children.filter(child => child.type === 'identifier');
        for (const child of [...node.children.filter(child => child.type === '@'), ...names]) mark(child, { role: 'annotation' });
      } else if (typeDeclarations.has(node.type) || node.type === 'companion_object') {
        declare(name, parentScope, { role: 'type', bold: true, italic: node.type === 'companion_object' });
      } else if (callables.has(node.type)) {
        declare(name, parentScope, {
          role: node.type === 'constructor_declaration' ? 'type' : 'function',
          italic: companion && memberScopes.has(parentType) || modifiers(node).includes('static'),
        });
      } else if (parameterDeclarations.has(node.type)) {
        const identifier = name ?? node.children.find(child => child.type === 'identifier');
        const property = node.type === 'class_parameter' && node.children.find(child => child.type === 'val' || child.type === 'var');
        declare(identifier, scope, property ? { role: 'global', underline: property.type === 'var' } : { role: 'parameter' });
      } else if (node.type === 'variable_declarator') {
        const flags = modifiers(node.parent);
        const field = parentType === 'field_declaration' || parentType === 'constant_declaration';
        const parameter = parentType === 'spread_parameter';
        declare(name, scope, {
          role: field ? 'global' : parameter ? 'parameter' : 'local',
          italic: flags.includes('static') || parentType === 'constant_declaration',
          underline: !parameter && !flags.includes('final') && parentType !== 'constant_declaration',
        }, field ? 0 : node.endIndex);
      } else if (node.type === 'variable_declaration' && ['property_declaration', 'multi_variable_declaration'].includes(parentType)) {
        const property = parentType === 'property_declaration' ? node.parent : node.parent.parent;
        const member = memberScopes.has(property.parent?.type);
        const style = {
          role: member || property.parent?.type === 'source_file' ? 'global' : 'local',
          italic: companion && member,
          underline: property.children.some(child => child.type === 'var'),
        };
        const identifier = node.children.find(child => child.type === 'identifier');
        declare(identifier, scope, style, style.role === 'local' ? property.endIndex : 0);
        if (style.italic && scope.parent) declare(identifier, scope.parent, style);
      } else if (booleanLiterals.has(node.type) || language === 'kotlin' && node.type === 'identifier' && booleanLiterals.has(node.text)) {
        mark(node, { role: 'literal', bold: true });
      } else if (numericLiterals.has(node.type) || node.type === 'character_literal') {
        mark(node, { role: node.type === 'character_literal' ? 'literal' : 'number', bold: true });
      } else if (node.type === 'type_identifier' || node.type === 'user_type') {
        const identifiers = node.type === 'user_type' ? node.children.filter(child => child.type === 'identifier') : [node];
        for (const identifier of identifiers) mark(identifier, { role: 'type', bold: true });
      } else if (node.type === 'method_invocation' || node.type === 'call_expression') {
        const callee = name ?? lastIdentifier(node.firstNamedChild);
        if (callee?.type === 'identifier') {
          mark(callee, { role: 'function' });
          const qualified = language === 'java' ? node.childForFieldName('object') : node.firstNamedChild?.type === 'navigation_expression';
          if (!qualified) references.push({ node: callee, scope, callable: true });
        }
      } else if (node.type === 'identifier') {
        const isQualifiedMember = parentType === 'navigation_expression' && node.previousNamedSibling
          || parentType === 'field_access' && node.previousNamedSibling;
        if (!isQualifiedMember && !tokens.has(node.startIndex)) references.push({ node, scope });
      }

      for (const child of node.namedChildren) collect(child, scope, inCompanion);
    }

    collect(tree.rootNode, { names: new Map() });
    for (const { node, scope, callable } of references) {
      if (!callable && tokens.has(node.startIndex)) continue;
      // Only resolve names declared in the snippet's lexical scopes. Qualified
      // references may point to types or members outside the example.
      for (let current = scope; current; current = current.parent) {
        const declaration = current.names.get(node.text)?.findLast(entry => entry.availableFrom <= node.startIndex);
        if (declaration) {
          mark(node, declaration.style);
          break;
        }
      }
    }
    return [...tokens.values()].sort((a, b) => a.node.startIndex - b.node.startIndex).map(({ node, ...style }) => ({
      line: node.startPosition.row,
      start: node.startPosition.column,
      end: node.endPosition.column,
      ...style,
    }));
  } finally {
    tree.delete();
  }
}

export const jvmCodeTheme = {
  name: 'Kotlin and Java identifier styles',
  hooks: {
    async annotateCode({ codeBlock, styleVariants }) {
      if (!Object.hasOwn(grammarPackages, codeBlock.language)) return;
      const lines = codeBlock.getLines();
      const tokens = await jvmTokenStyles(codeBlock.language, lines.map(line => line.text).join('\n'));
      for (const { line, start, end, role, bold, italic, underline } of tokens) {
        for (const [styleVariantIndex, variant] of styleVariants.entries()) {
          lines[line].addAnnotation(new InlineStyleAnnotation({
            inlineRange: { columnStart: start, columnEnd: end },
            color: palettes[variant.theme.type][role],
            styleVariantIndex,
            bold,
            italic,
            underline,
          }));
        }
      }
    },
  },
};
