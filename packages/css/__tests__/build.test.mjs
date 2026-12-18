import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';
import postcss from 'postcss';
import { formatFeatureQueries, formatSelectorDelimiters, formatValueSeparators } from './read-css-for-contract.mjs';

const source = new URL('../src/', import.meta.url);
const output = new URL('../dist/', import.meta.url);

async function listStylesheets(directory) {
  const files = await readdir(directory, { recursive: true });
  return files.filter((file) => file.endsWith('.css')).sort();
}

function cssStructure({ type, selectors, name, params, prop, value, important, nodes, raws }) {
  return {
    type,
    selectors: raws.selector ? selectors : selectors?.map(formatSelectorDelimiters),
    selectorWithComments: raws.selector?.raw,
    name,
    params: type === 'atrule' ? formatFeatureQueries({ name, params, raws }) : params,
    prop,
    value: prop ? formatValueSeparators({ prop, value, raws }) : value,
    rawValue: raws.value?.raw,
    important,
    nodes: nodes?.filter((node) => node.type !== 'comment').map(cssStructure),
  };
}

test('packaged CSS keeps the source selectors, values and cascade order', async () => {
  const [sources, outputs] = await Promise.all([listStylesheets(source), listStylesheets(output)]);
  assert.deepEqual(outputs, sources);
  for (const file of sources) {
    const [authored, packaged] = await Promise.all(
      [source, output].map((directory) => readFile(new URL(file, directory), 'utf8')),
    );
    assert.deepEqual(cssStructure(postcss.parse(packaged)), cssStructure(postcss.parse(authored)), file);
  }
});

test('CSS contract selector formatting preserves strings while normalizing boolean state identifiers', () => {
  assert.equal(
    formatSelectorDelimiters(':is([aria-selected=true],[data-cm-open=false])'),
    ":is([aria-selected='true'], [data-cm-open='false'])",
  );
  assert.equal(
    formatSelectorDelimiters('[data-label="[aria-selected=true]"][aria-selected="true" i]'),
    '[data-label="[aria-selected=true]"][aria-selected="true" i]',
  );
});
