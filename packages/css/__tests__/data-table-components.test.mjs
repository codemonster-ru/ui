import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

const tableBase = await readFile(new URL('../src/primitives/table-base.css', import.meta.url), 'utf8');

for (const slug of ['data-table', 'table']) {
  test(`styles ${slug} only through shared tokens and cm selectors`, async () => {
    const css = await readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');
    assert.match(css, new RegExp(`\\.cm-${slug}`, 'u'));
    assert.match(css, /var\(--cm-/u);
    assert.doesNotMatch(css, /(?:--vf-|\.vf-|vue|react|angular)/iu);
  });
}

test('preserves responsive table and interactive data-table hooks', async () => {
  const [table, dataTable] = await Promise.all(
    ['table', 'data-table'].map((slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8')),
  );

  assert.match(tableBase, /:is\(\.cm-table__scroll, \.cm-data-table__scroll\) \{[^}]*overflow-x: auto/u);
  assert.match(table, /\.cm-table--sticky-header/u);
  assert.match(dataTable, /\[aria-sort='ascending'\]/u);
  assert.match(dataTable, /@import '\.\/checkbox\.css';/u);
  assert.match(dataTable, /@import '\.\/button\.css';/u);
  assert.match(dataTable, /@import '\.\/select\.css';/u);
  assert.match(dataTable, /\.cm-data-table__row--selected/u);
  assert.match(dataTable, /\.cm-data-table__page-button:focus-visible/u);
  assert.match(dataTable, /@media \(forced-colors: active\)/u);
});

test('uses the shared type and spacing roles and retains intrinsic table layout', async () => {
  const [table, dataTable] = await Promise.all(
    ['table', 'data-table'].map((slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8')),
  );

  for (const css of [table, dataTable]) {
    assert.match(css, /@import '\.\.\/primitives\/table-base\.css';/u);
    assert.match(css, /padding: var\(--cm-field-padding-lg\)/u);
    assert.match(css, /padding: var\(--cm-field-padding-md\)/u);
    assert.match(css, /vertical-align: middle/u);
    assert.match(css, /var\(--cm-color-background-surface\) 65%/u);
  }
  assert.match(tableBase, /:is\(\.cm-table-wrap, \.cm-data-table\) \{[^}]*border-radius: var\(--cm-radius-surface\)/u);
  assert.match(
    tableBase,
    /:is\(\.cm-table, \.cm-data-table__table\) \{[^}]*font-size: var\(--cm-text-body-font-size\)/u,
  );
  assert.match(tableBase, /font-variant-numeric: tabular-nums/u);
  assert.match(tableBase, /font-weight: var\(--cm-font-weight-regular\)/u);

  assert.match(
    tableBase,
    /:is\(\.cm-table__body, \.cm-data-table__body, \.cm-table__foot, \.cm-data-table__table > tfoot\) > tr > :where\(th, td\)/u,
  );
  assert.match(
    tableBase,
    /:is\(\.cm-table__body, \.cm-data-table__body\) > tr:nth-child\(1 of :not\(\[hidden\]\)\) > :where\(th, td\) \{[^}]*border-block-start-color: transparent/u,
  );
  assert.match(table, /\.cm-table--compact \.cm-table__caption\s*\{[^}]*padding: var\(--cm-field-padding-md\)/u);
  assert.match(dataTable, /inline-size: calc\(var\(--cm-space-4\) \+ var\(--cm-space-1\)\)/u);
  assert.doesNotMatch(tableBase, /:is\(\.cm-table, \.cm-data-table__table\)\s*\{[^}]*min-inline-size:/u);
  assert.match(
    dataTable,
    /\.cm-data-table__table\[data-cm-data-table-fixed-columns\]\s*\{[^}]*min-inline-size: calc\(var\(--cm-space-16\) \* 9\)/u,
  );
  assert.match(dataTable, /\.cm-data-table__row--selected\s*\{[^}]*var\(--cm-color-background-surface-selected\)/u);
  assert.match(
    dataTable,
    /\.cm-data-table__table :where\(th, td\),\s*\.cm-data-table__pagination\s*\{\s*padding: var\(--cm-field-padding-lg\)/u,
  );
  assert.match(
    dataTable,
    /\.cm-data-table--compact :is\([^\n]*\.cm-data-table__pagination\)\s*\{\s*padding: var\(--cm-field-padding-md\)/u,
  );
});
