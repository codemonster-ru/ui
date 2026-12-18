import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { CmRuntime, createCmDataTableController, createCmSelectController } from '../dist/index.js';

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contractDirectory = resolve(packageDirectory, '../../contracts/data-table');
const scenarioFiles = (await readdir(resolve(contractDirectory, 'behavior')))
  .filter((file) => file.endsWith('.scenario.json'))
  .sort();

test('authored resizable tables enhance one bounded width editor and release it on stop', async (t) => {
  const markup = await readFile(resolve(contractDirectory, 'cases/resizable.html'), 'utf8');
  const { window } = new JSDOM(`<form>${markup}</form>`);
  t.after(() => window.close());
  const { document } = window;
  const root = document.querySelector('.cm-data-table');
  const table = root.querySelector('table');
  for (const cell of table.tHead.rows[0].cells) {
    cell.getBoundingClientRect = () => ({ width: Number.parseFloat(cell.style.inlineSize) });
  }
  root.setAttribute('data-cm-data-table-width-editor-label', 'Column "sizes" <safe>');
  const changes = [];
  const ends = [];
  root.addEventListener('cm:data-table-column-widths-change', ({ detail }) => changes.push(detail.columnWidths));
  root.addEventListener('cm:data-table-column-resize-end', ({ detail }) => ends.push(detail.columnWidths));
  const runtime = new CmRuntime().register('data-table', createCmDataTableController);
  const editorSelector = '.cm-data-table__width-editor';
  assert.equal(root.querySelector(editorSelector), null);

  runtime.start(root);
  runtime.start(root);
  assert.equal(root.querySelectorAll(editorSelector).length, 1);
  const editor = root.querySelector(editorSelector);
  const summary = editor.querySelector('summary');
  const input = editor.querySelector('input');
  const column = editor.querySelector('select');
  const apply = editor.querySelector('button');
  assert.equal(summary.textContent, 'Column "sizes" <safe>');
  assert.equal(summary.firstElementChild, null);
  const opened = new Promise((resolve) => editor.addEventListener('toggle', resolve, { once: true }));
  summary.click();
  await opened;

  assert.deepEqual(
    [...column.options].map(({ text }) => text),
    ['Resize Name column'],
  );
  assert.equal(input.value, '240');
  assert.match(input.labels[0].textContent, /96–480/u);
  input.value = 'invalid';
  apply.click();
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(document.querySelector('form').checkValidity(), true);
  assert.deepEqual(changes, []);
  assert.deepEqual(ends, []);

  input.value = '277';
  apply.click();
  const widths = { name: '277px', status: '299px' };
  assert.deepEqual(changes, [widths]);
  assert.deepEqual(ends, [widths]);
  assert.equal(editor.open, false);
  assert.equal(document.activeElement, summary);
  assert.equal(table.tHead.rows[0].cells[0].style.inlineSize, '277px');

  summary.click();
  runtime.stop(root);
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(root.querySelector(editorSelector), null);
  runtime.start(root);
  assert.equal(root.querySelectorAll(editorSelector).length, 1);
});

test('uses a wrapped authored separator and ignores separators owned by nested tables', async (t) => {
  const markup = await readFile(resolve(contractDirectory, 'cases/resizable.html'), 'utf8');
  const { window } = new JSDOM(markup);
  t.after(() => window.close());
  const document = window.document;
  const root = document.querySelector('.cm-data-table');
  const table = root.querySelector('table');
  const [first, second] = table.tHead.rows[0].cells;
  const handle = first.querySelector('[data-cm-data-table-resize]');
  const wrapper = document.createElement('span');
  handle.before(wrapper);
  wrapper.append(handle);
  const third = second.cloneNode(true);
  third.dataset.cmDataTableColumn = 'team';
  second.after(third);
  const next = handle.cloneNode(true);
  next.ariaLabel = 'Resize Status column';
  second.append(next);
  const nestedRoot = root.cloneNode(true);
  nestedRoot.id = 'nested-projects';
  first.append(nestedRoot);
  for (const cell of [first, second, third]) {
    cell.getBoundingClientRect = () => ({ width: Number.parseFloat(cell.style.inlineSize) });
  }
  const changes = [];
  root.addEventListener('cm:data-table-column-widths-change', (event) => {
    if (event.target === root) changes.push(event.detail.columnWidths);
  });
  const runtime = new CmRuntime().register('data-table', createCmDataTableController);
  runtime.start(root);
  const editor = root.querySelector(':scope > .cm-data-table__width-editor');
  assert.ok(nestedRoot.querySelector(':scope > .cm-data-table__width-editor'));
  assert.equal(table.style.getPropertyValue('--cm-data-table-resize-guide-height'), '0px');
  assert.equal(handle.ariaValueNow, '240');
  editor.querySelector('summary').click();
  const chooser = editor.querySelector('select');
  const input = editor.querySelector('input');
  const submit = editor.querySelector('button');
  assert.deepEqual(
    [...chooser.options].map(({ text }) => text),
    ['Resize Name column', 'Resize Status column'],
  );

  input.value = '277';
  handle.remove();
  submit.click();
  assert.deepEqual(changes, []);
  assert.equal(editor.open, true);
  assert.equal(input.value, '336');
  assert.equal(chooser.selectedOptions[0].text, 'Resize Status column');

  input.value = '350';
  submit.click();
  assert.deepEqual(changes, [{ name: '240px', status: '350px', team: '322px' }]);
  runtime.stop(root);
  next.remove();
  runtime.start(root);
  assert.equal(root.querySelector(':scope > .cm-data-table__width-editor'), null);
  assert.ok(nestedRoot.querySelector(':scope > .cm-data-table__width-editor'));
  assert.equal(table.style.getPropertyValue('--cm-data-table-resize-guide-height'), '');
});

test('pinned cells track measured header widths and release the authored table on stop', async (t) => {
  const html = await readFile(resolve(contractDirectory, 'cases/pinned.html'), 'utf8');
  const { window } = new JSDOM(html);
  const { document } = window;
  const name = document.querySelector('th[data-cm-data-table-column="name"]');
  const team = document.querySelector('td[data-cm-data-table-column="team"]');
  const table = document.querySelector('table');
  const scroll = table.parentElement;
  let scrollportWidth = 540;
  scroll.getBoundingClientRect = () => ({ width: scrollportWidth });
  Object.defineProperties(scroll, {
    clientWidth: { get: () => scrollportWidth },
    scrollWidth: { value: 612 },
  });
  for (const header of table.tHead.rows[0].cells) {
    header.getBoundingClientRect = () => ({ width: Number.parseFloat(header.style.inlineSize) });
  }
  let width = 88;
  name.getBoundingClientRect = () => ({ width });
  const offset = () => team.style.getPropertyValue('--cm-data-table-pin-offset');
  const runtime = new CmRuntime().register('data-table', createCmDataTableController);
  runtime.start(document);
  t.after(() => window.close());

  assert.equal(offset(), '88px');
  assert.equal(table.hasAttribute('data-cm-data-table-pins-ready'), true);
  assert.equal(table.hasAttribute('data-cm-data-table-pins-constrained'), false);
  const shadowEdges = () =>
    ['start', 'end'].filter((side) => table.hasAttribute(`data-cm-data-table-scrolled-${side}`));
  assert.deepEqual(shadowEdges(), ['end']);
  for (const [scrollLeft, edges] of [
    [36, ['start', 'end']],
    [72, ['start']],
  ]) {
    scroll.scrollLeft = scrollLeft;
    scroll.dispatchEvent(new window.Event('scroll'));
    assert.deepEqual(shadowEdges(), edges);
  }
  scrollportWidth = 294;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(table.hasAttribute('data-cm-data-table-pins-constrained'), true);
  scrollportWidth = 540;
  width = 96;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(offset(), '96px');
  assert.equal(table.hasAttribute('data-cm-data-table-pins-constrained'), false);
  scrollportWidth = 294;
  window.dispatchEvent(new window.Event('resize'));
  runtime.stop();
  assert.equal(table.hasAttribute('data-cm-data-table-pins-constrained'), false);
  assert.equal(table.hasAttribute('data-cm-data-table-pins-ready'), false);
  scroll.dispatchEvent(new window.Event('scroll'));
  assert.deepEqual(shadowEdges(), []);
  assert.equal(offset(), '');
});

test('Vanilla keyboard resize preserves the paired width and reports the completed action', async () => {
  const html = await readFile(resolve(contractDirectory, 'cases/resizable.html'), 'utf8');
  const { window } = new JSDOM(html);
  const root = window.document.querySelector('.cm-data-table');
  const headers = [...root.querySelectorAll('th[data-cm-data-table-column]')];
  const handle = root.querySelector('[role="separator"]');
  for (const header of headers) {
    header.getBoundingClientRect = () => ({ width: Number.parseFloat(header.style.inlineSize) });
  }
  const changes = [];
  const ends = [];
  root.addEventListener('cm:data-table-column-widths-change', (event) => changes.push(event.detail.columnWidths));
  root.addEventListener('cm:data-table-column-resize-end', (event) => ends.push(event.detail.columnWidths));
  new CmRuntime().register('data-table', createCmDataTableController).start(window.document);
  handle.focus();
  assert.equal(handle.getAttribute('aria-valuenow'), '240');
  handle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(handle.getAttribute('aria-valuenow'), '248');
  assert.equal(handle.getAttribute('aria-valuemin'), '96');
  assert.deepEqual(changes, [{ name: '248px', status: '328px' }]);
  assert.deepEqual(ends, changes);
  assert.equal(root.querySelector('td[data-cm-data-table-column="name"]').style.inlineSize, '248px');
  assert.equal(window.document.activeElement, handle);
});

for (const scenarioFile of scenarioFiles) {
  test(`passes DataTable progressive enhancement scenario ${scenarioFile}`, async () => {
    const scenario = JSON.parse(await readFile(resolve(contractDirectory, 'behavior', scenarioFile), 'utf8'));
    const basename = scenario.case.replace(/^data-table-/u, '');
    const html = await readFile(resolve(contractDirectory, 'cases', `${basename}.html`), 'utf8');
    const dom = new JSDOM(html);
    const root = dom.window.document.querySelector('.cm-data-table');
    const events = new Map();
    for (const name of [
      'cm:data-table-page-change',
      'cm:data-table-page-size-change',
      'cm:data-table-selection-change',
      'cm:data-table-sort-change',
      'cm:data-table-expansion-change',
    ]) {
      root.addEventListener(name, () => events.set(name, (events.get(name) ?? 0) + 1));
    }
    new CmRuntime()
      .register('data-table', createCmDataTableController)
      .register('select', createCmSelectController)
      .start(dom.window.document);

    for (const step of scenario.steps) executeStep({ events, root, step });
  });
}

test('closing a detail row restores focus and leaves its named fields under the form owner', async (t) => {
  const html = await readFile(resolve(contractDirectory, 'cases/expansion.html'), 'utf8');
  const { window } = new JSDOM(`<form>${html}</form>`);
  const { document } = window;
  const root = document.getElementById('expanded-accounts');
  const panel = document.getElementById('expanded-accounts-expanded-atlas');
  const button = root.querySelector('[data-cm-data-table-expand]');
  const field = document.createElement('input');
  field.name = 'notes';
  field.value = 'Draft';
  panel.cells[0].append(field);
  const events = [];
  root.addEventListener('cm:data-table-expansion-change', (event) => events.push(event.detail));
  const runtime = new CmRuntime().register('data-table', createCmDataTableController);
  runtime.start(document);
  t.after(() => {
    runtime.stop();
    window.close();
  });

  field.focus();
  button.click();
  assert.equal(document.activeElement, button);
  assert.equal(panel.hidden, true);
  assert.equal(new window.FormData(document.querySelector('form')).get('notes'), 'Draft');
  field.disabled = true;
  assert.equal(new window.FormData(document.querySelector('form')).has('notes'), false);
  button.click();
  assert.equal(panel.hidden, false);
  assert.deepEqual(events, [
    { rowId: 'atlas', expanded: false },
    { rowId: 'atlas', expanded: true },
  ]);
});

test('a nested detail table owns its own disclosures and selection', async (t) => {
  const html = await readFile(resolve(contractDirectory, 'cases/expansion.html'), 'utf8');
  const { window } = new JSDOM(html);
  const { document } = window;
  const outer = document.getElementById('expanded-accounts');
  const outerPanel = document.getElementById('expanded-accounts-expanded-atlas');
  outerPanel.cells[0].insertAdjacentHTML('beforeend', dataTableHtml());
  const inner = outerPanel.querySelector('.cm-data-table');
  inner
    .querySelector('tbody')
    .insertAdjacentHTML(
      'beforeend',
      '<tr id="nested-detail" class="cm-data-table__expanded-row" hidden><td>Details</td></tr>',
    );
  inner
    .querySelector('[data-cm-data-table-row="second"] td')
    .insertAdjacentHTML(
      'beforeend',
      '<button type="button" aria-controls="nested-detail" data-cm-data-table-expand>Toggle details</button>',
    );
  const innerButton = inner.querySelector('[data-cm-data-table-expand]');
  const outerButton = outer.querySelector('[data-cm-data-table-expand]');
  const events = [];
  outer.addEventListener('cm:data-table-expansion-change', (event) => events.push(event.target));
  const runtime = new CmRuntime().register('data-table', createCmDataTableController);
  runtime.start(document);
  t.after(() => {
    runtime.stop();
    window.close();
  });

  innerButton.click();
  assert.equal(document.getElementById('nested-detail').hidden, false);
  assert.equal(outerPanel.hidden, false);
  inner.querySelector('[data-cm-data-table-select-all]').click();
  assert.equal(inner.getAttribute('data-cm-data-table-selected-count'), '2');
  assert.equal(outer.getAttribute('data-cm-data-table-selected-count'), '1');

  outerButton.setAttribute('aria-controls', 'nested-detail');
  outerButton.click();
  assert.equal(document.getElementById('nested-detail').hidden, false);
  assert.deepEqual(events, [inner]);
});

test('reports selected ids in rendered order and keeps select-all state synchronized', () => {
  const dom = new JSDOM(dataTableHtml());
  const root = dom.window.document.querySelector('.cm-data-table');
  const selectAll = root.querySelector('[data-cm-data-table-select-all]');
  const selections = [];
  root.addEventListener('cm:data-table-selection-change', (event) => selections.push(event.detail.selectedRowIds));
  new CmRuntime().register('data-table', createCmDataTableController).start(root);

  selectAll.click();
  assert.deepEqual(selections, [['first', 'second']]);
  assert.equal(root.getAttribute('data-cm-data-table-selected-count'), '2');
  assert.equal(selectAll.checked, true);
});

test('preserves custom sort labels through the sort cycle', () => {
  const dom =
    new JSDOM(`<div class="cm-data-table" data-cm-controller="data-table" data-cm-data-table-sort-key="" data-cm-data-table-sort-direction="">
    <table class="cm-data-table__table"><thead><tr><th aria-sort="none"><button type="button" data-cm-data-table-sort="name" data-cm-data-table-sort-ascending-label-template="Sort by {column} in ascending order" data-cm-data-table-sort-descending-label-template="Sort by {column} in descending order" data-cm-data-table-clear-sort-label-template="Reset sort order for {column}">Name<span class="cm-data-table__sort-indicator" aria-hidden="true"></span></button></th></tr></thead><tbody></tbody></table>
  </div>`);
  const root = dom.window.document.querySelector('.cm-data-table');
  const sort = root.querySelector('[data-cm-data-table-sort]');
  new CmRuntime().register('data-table', createCmDataTableController).start(root);

  assert.equal(sort.getAttribute('aria-label'), 'Sort by Name in ascending order');
  sort.click();
  assert.equal(sort.getAttribute('aria-label'), 'Sort by Name in descending order');
  sort.click();
  assert.equal(sort.getAttribute('aria-label'), 'Reset sort order for Name');
});

test('client sorting uses raw values and restores the source order with each row’s details', () => {
  const { window } = new JSDOM(`
    <div data-cm-controller="data-table" data-cm-data-table-sort-mode="client"
      data-cm-data-table-sort-key="price" data-cm-data-table-sort-direction="ascending">
      <table class="cm-data-table__table">
        <thead><tr><th><button data-cm-data-table-sort="price">Price</button></th></tr></thead>
        <tbody>
          <tr data-cm-data-table-row="low" data-cm-data-table-source-index="2"><td
            data-cm-data-table-column="price" data-cm-data-table-sort-value="2">$2</td></tr>
          <tr data-cm-data-table-row="high" data-cm-data-table-source-index="0"><td
            data-cm-data-table-column="price" data-cm-data-table-sort-value="10">
            <input type="checkbox" data-cm-data-table-select-row checked>$10</td></tr>
          <tr class="cm-data-table__expanded-row" id="details"><td>Details</td></tr>
          <tr data-cm-data-table-row="tie" data-cm-data-table-source-index="3"><td
            data-cm-data-table-column="price" data-cm-data-table-sort-value="10">$10.00</td></tr>
          <tr data-cm-data-table-row="unknown" data-cm-data-table-source-index="1"><td
            data-cm-data-table-column="price" data-cm-data-table-sort-value="null">—</td></tr>
          <tr id="summary"><td>Summary</td></tr>
        </tbody>
      </table>
    </div>`);
  const root = window.document.querySelector('[data-cm-controller]');
  const button = root.querySelector('[data-cm-data-table-sort]');
  const selection = root.querySelector('input');
  const events = [];
  root.addEventListener('cm:data-table-sort-change', ({ detail }) => events.push(detail.sort?.direction ?? null));
  const order = () => Array.from(root.querySelector('tbody').rows, (row) => row.dataset.cmDataTableRow ?? row.id);
  new CmRuntime().register('data-table', createCmDataTableController).start(root);

  assert.deepEqual(order(), ['low', 'high', 'details', 'tie', 'unknown', 'summary']);
  button.click();
  assert.deepEqual(order(), ['high', 'details', 'tie', 'low', 'unknown', 'summary']);
  button.click();
  assert.deepEqual(order(), ['high', 'details', 'unknown', 'low', 'tie', 'summary']);
  button.click();
  assert.deepEqual(order(), ['low', 'high', 'details', 'tie', 'unknown', 'summary']);
  assert.equal(root.querySelector('input'), selection);
  assert.equal(selection.checked, true);
  assert.deepEqual(events, ['descending', null, 'ascending']);
});

function executeStep({ events, root, step }) {
  const target = resolveTarget(root, step.target);
  if (step.action === 'setValue') {
    target.value = step.value;
    target.dispatchEvent(new root.ownerDocument.defaultView.Event('change', { bubbles: true }));
    return;
  }
  if (step.action === 'click') return target.click();
  if (step.expect === 'attribute') return assert.equal(target.getAttribute(step.name), step.value);
  if (step.expect === 'visible') return assert.equal(target.closest('[hidden]') === null, step.value);
  if (step.expect === 'text') return assert.equal(target.textContent.trim(), step.value);
  if (step.expect === 'eventCount') return assert.equal(events.get(step.name) ?? 0, step.count);
  assert.fail(`Unsupported DataTable scenario step: ${JSON.stringify(step)}`);
}

function resolveTarget(root, name) {
  if (name === 'root') return root;
  if (name === 'page-size-option-25') {
    const listboxId = root.querySelector('[data-cm-data-table-page-size-control]').getAttribute('aria-controls');
    const option = root.ownerDocument.getElementById(listboxId)?.querySelector('[data-cm-select-value="25"]');
    assert.ok(option, 'Missing page-size option 25.');
    return option;
  }
  const selectors = {
    'expand-first': '[data-cm-data-table-row="atlas"] [data-cm-data-table-expand]',
    'detail-first': '#expanded-accounts-expanded-atlas',
    'select-nova': '[data-cm-data-table-row="nova"] [data-cm-data-table-select-row]',
    'header-first': 'th[aria-sort]',
    'page-next': '[data-cm-data-table-page-action="next"]',
    'page-size': '[data-cm-data-table-page-size-control]',
    'page-summary': '.cm-data-table__page-summary',
    'pagination-summary': '.cm-data-table__pagination-summary',
    'select-first': 'tbody tr:first-child [data-cm-data-table-select-row]',
    'select-last': 'tbody tr:last-child [data-cm-data-table-select-row]',
    'sort-first': '[data-cm-data-table-sort]',
  };
  const target = root.querySelector(selectors[name]);
  assert.ok(target, `Missing DataTable scenario target ${name}.`);
  return target;
}

function dataTableHtml() {
  return `<div class="cm-data-table" data-cm-controller="data-table" data-cm-data-table-sort-key="" data-cm-data-table-sort-direction="" data-cm-data-table-page="1" data-cm-data-table-page-count="1" data-cm-data-table-selected-count="0">
    <table class="cm-data-table__table"><thead><tr><th><input type="checkbox" data-cm-data-table-select-all></th></tr></thead>
    <tbody><tr data-cm-data-table-row="first"><td><input type="checkbox" value="first" data-cm-data-table-select-row></td></tr><tr data-cm-data-table-row="second"><td><input type="checkbox" value="second" data-cm-data-table-select-row></td></tr></tbody></table>
  </div>`;
}

test('still handles a page-size select in existing authored DataTable markup', () => {
  const { window } = new JSDOM(dataTableHtml());
  const root = window.document.querySelector('.cm-data-table');
  root.dataset.cmDataTablePage = '2';
  root.dataset.cmDataTablePageSize = '10';
  root.dataset.cmDataTableTotalRows = '25';
  root.insertAdjacentHTML(
    'beforeend',
    '<select data-cm-data-table-page-size-control><option value="10">10</option><option value="25">25</option></select>',
  );
  new CmRuntime().register('data-table', createCmDataTableController).start(root);
  const control = root.querySelector('select');
  control.value = '25';
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(root.dataset.cmDataTablePage, '1');
  assert.equal(root.dataset.cmDataTablePageSize, '25');
  assert.equal(root.dataset.cmDataTablePageCount, '1');
  window.close();
});
