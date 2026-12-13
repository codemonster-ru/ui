import { readFile } from 'node:fs/promises';
import postcss from 'postcss';

// Present declaration separators consistently to the existing literal contract checks.
export async function readCssForContract(file) {
  const stylesheet = postcss.parse(await readFile(file, 'utf8'));
  stylesheet.walk((node) => {
    if (node.type === 'decl' && node.value.trim() && node.raws.between?.trim() === ':') node.raws.between = ': ';
    if (node.last?.type === 'decl') node.raws.semicolon = true;
  });
  return stylesheet.toString();
}
