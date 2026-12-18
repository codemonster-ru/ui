import { readFile } from 'node:fs/promises';
import postcss from 'postcss';

export function formatSelectorDelimiters(selector) {
  if (/\\|[^\S \t\n\r\f]/u.test(selector)) return selector;
  return selector
    .split(/('[^']*'|"[^"]*")/u)
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(/[ \t\r\n\f]+/gu, ' ')
            .replace(/\s*,\s*/gu, ', ')
            .replace(/\s*([>+~])(?![=])\s*/gu, ' $1 ')
            .replace(/\( (?=[>+~])/gu, '(')
            .replace(/(\[(?:aria|data-cm)-[a-z0-9-]+=)(true|false)\]/gu, "$1'$2']"),
    )
    .join('');
}

export function formatValueSeparators({ prop, value, raws }) {
  if (prop.startsWith('--') || raws.value || /['"\\]|\/[ \t\r\n\f]*\*|url\(/iu.test(value)) return value;
  return value
    .replace(/[ \t\r\n\f]+/gu, ' ')
    .replace(/,(?=[^ ,)])/gu, ', ')
    .replace(/ *([*/]) */gu, ' $1 ');
}

export function formatFeatureQueries({ name, params, raws }) {
  if (!/^(media|container)$/u.test(name) || raws.params || /['"\\]|\/\*|--|[a-z0-9_-]\(/iu.test(params)) return params;
  return params.replace(/\(([a-z][-a-z]*)[ \t]*(:|[<>]=?)[ \t]*([-a-z\d.]+)\)/giu, (_, feature, operator, value) =>
    operator === ':' ? `(${feature}: ${value})` : `(${feature} ${operator} ${value})`,
  );
}

// Present declaration and selector separators consistently to the literal contract checks.
export async function readCssForContract(file) {
  const stylesheet = postcss.parse(await readFile(file, 'utf8'));
  stylesheet.walk((node) => {
    if (node.type === 'decl') {
      if (node.value.trim() && node.raws.between?.trim() === ':') node.raws.between = ': ';
      node.value = formatValueSeparators(node);
    }
    if (node.type === 'rule' && !node.raws.selector) node.selector = formatSelectorDelimiters(node.selector);
    if (node.type === 'atrule' && /^(media|container)$/u.test(node.name) && !node.raws.params) {
      node.params = formatFeatureQueries(node);
      if (node.raws.afterName === '') node.raws.afterName = ' ';
    }
    if (node.last?.type === 'decl') node.raws.semicolon = true;
  });
  return stylesheet.toString();
}
