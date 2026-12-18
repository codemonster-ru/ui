import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';

const packageDirectory = resolve(import.meta.dirname, '..');
const sourceDirectory = resolve(packageDirectory, 'src');
const distDirectory = resolve(packageDirectory, 'dist');

rmSync(distDirectory, { force: true, recursive: true });
cpSync(sourceDirectory, distDirectory, { recursive: true });

for (const file of readdirSync(distDirectory, { recursive: true })) {
  if (!file.endsWith('.css')) continue;
  const path = resolve(distDirectory, file);
  const source = readFileSync(path, 'utf8');
  const stylesheet = postcss.parse(source, { from: path });
  stylesheet.walkComments((comment) => {
    if (!/^!|@(?:license|preserve)\b|\bcopyright\b/iu.test(comment.text)) comment.remove();
  });
  // Compact CSS whitespace while preserving selector terms, parameters, and declaration tokens.
  stylesheet.raws.after = '';
  stylesheet.walk((node) => {
    if (node.raws.before?.trim() === '') node.raws.before = '';
    if (node.raws.after?.trim() === '') node.raws.after = '';
    if (node.nodes && node.raws.between?.trim() === '') node.raws.between = '';
    if (node.type === 'decl' && node.value.trim() && node.raws.between?.trim() === ':') node.raws.between = ':';
    if (node.last?.type === 'decl') node.raws.semicolon = false;
  });
  stylesheet.walkRules((rule) => {
    // PostCSS trims list items as JavaScript strings. Preserve CSS escapes and non-CSS whitespace.
    if (rule.raws.selector || /\\|[^\S \t\n\r\f]/u.test(rule.selector)) return;
    // Explicit combinators and list separators do not need adjacent whitespace.
    // An exact boolean state can be an identifier. Preserve all other strings.
    rule.selector = rule.selector
      .split(/("[^"]*"|'[^']*')/u)
      .map((part, index, parts) => {
        if (index % 2 === 0) {
          return part.replace(/[ \t\r\n\f]+/gu, ' ').replace(/ *([>,+~]) */gu, '$1');
        }
        if (
          /^(['"])(?:true|false)\1$/u.test(part) &&
          /\[(?:aria|data-cm)-[a-z0-9-]+=$/u.test(parts[index - 1]) &&
          parts[index + 1].startsWith(']')
        ) {
          return part.slice(1, -1);
        }
        return part;
      })
      .join('');
  });
  stylesheet.walkAtRules(/^(media|container)$/u, (rule) => {
    // Keep authored raw values and complex queries intact.
    if (rule.raws.params || /['"\\]|\/\*|--|[a-z0-9_-]\(/iu.test(rule.params)) return;
    rule.params = rule.params.replace(/\(([a-z][-a-z]*)[ \t]*(:|[<>]=?)[ \t]*([-a-z\d.]+)\)/giu, '($1$2$3)');
    // An opening parenthesis terminates the at-keyword without whitespace.
    if (rule.params.startsWith('(') && /^[ \t\r\n\f]*$/u.test(rule.raws.afterName ?? '')) {
      rule.raws.afterName = '';
    }
  });
  stylesheet.walkDecls((declaration) => {
    // Fold ordinary inter-token line breaks without modifying raw or custom values.
    if (
      declaration.prop.startsWith('--') ||
      declaration.raws.value ||
      /['"\\]|\/[ \t\r\n\f]*\*|url\(/iu.test(declaration.value)
    )
      return;
    declaration.value = declaration.value
      .replace(/[ \t]*\r?\n[ \t]*/gu, ' ')
      // Preserve whitespace-only substitution fallbacks.
      .replace(/,[ \t\r\n\f]+(?=[^ \t\r\n\f,)])/gu, ',')
      // These delimiters are separate CSS tokens with or without surrounding spaces.
      .replace(/[ \t\r\n\f]*([*/])[ \t\r\n\f]*/gu, '$1');
  });
  const output = stylesheet.toString();
  if (output !== source) writeFileSync(path, output);
}
