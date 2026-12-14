import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

const readComponent = (slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');
const field = await readFile(new URL('../src/primitives/field-control.css', import.meta.url), 'utf8');

test('preserves reference Select and DatePicker control geometry', async () => {
  const controls = await Promise.all(['select', 'date-picker'].map(readComponent));

  for (const css of controls) {
    assert.match(css, /@import '\.\.\/primitives\/field-control\.css';/u);
  }
  assert.match(
    field,
    /:is\(\.cm-input, \.cm-select, \.cm-date-picker, \.cm-textarea\) \{[^}]*box-sizing: border-box;/u,
  );
  assert.match(field, /padding: 0\.3125rem var\(--cm-space-3\);/u);
  assert.match(
    field,
    /:is\(\.cm-input, \.cm-select, \.cm-date-picker, \.cm-textarea\)\s*\{[^}]*--cm-field-font-size: var\(--cm-control-font-size-md\);/u,
  );
  assert.match(field, /font-size: var\(--cm-field-font-size\);/u);
  assert.match(
    field,
    /\.cm-select--sm, \.cm-date-picker--sm\) \{[^}]*padding: var\(--cm-space-1\) var\(--cm-space-2\);/u,
  );
  assert.match(
    field,
    /\.cm-select--sm, \.cm-date-picker--sm, \.cm-textarea--sm\) \{[^}]*--cm-field-font-size: var\(--cm-control-font-size-sm\);/u,
  );
  assert.match(field, /\.cm-select--lg, \.cm-date-picker--lg\) \{[^}]*padding: var\(--cm-space-2\) 0\.875rem;/u);
  assert.match(
    field,
    /\.cm-select--lg, \.cm-date-picker--lg, \.cm-textarea--lg\) \{[^}]*--cm-field-font-size: var\(--cm-control-font-size-lg\);/u,
  );
});

test('preserves reference native-control interaction states', async () => {
  const [select, datePicker] = await Promise.all(['select', 'date-picker'].map(readComponent));

  for (const css of [select, datePicker]) {
    assert.match(css, /@import '\.\.\/primitives\/form-validation\.css';/u);
  }
  assert.match(
    field,
    /border: var\(--cm-border-width\) solid\s+color-mix\(in srgb, var\(--cm-color-border-interactive\) 91%, var\(--cm-color-background-canvas\)\);/u,
  );
  assert.match(field, /\.cm-select__clear, \.cm-date-picker__clear\):focus-visible \{[^}]*outline:/u);
  assert.match(
    field,
    /\.cm-select, \.cm-date-picker, \.cm-textarea\):disabled \{[^}]*background: var\(--cm-color-background-surface-disabled\);/u,
  );
});

test('positions clear actions and reserves trigger space only when the action is shown', async () => {
  const [select, datePicker] = await Promise.all(['select', 'date-picker'].map(readComponent));

  for (const [name, css] of [
    ['select', select],
    ['date-picker', datePicker],
  ]) {
    const action = css.split(`.cm-${name}__clear {`)[1].split('}')[0];
    assert.ok(action.includes(`inset-inline-end: var(--cm-${name}-action-inset);`));
    const trigger = css
      .split(`.cm-${name}-wrap:has(> .cm-${name}__clear:not([hidden])) > .cm-${name} {`)[1]
      .split('}')[0];
    assert.ok(
      trigger.includes(
        `padding-inline-end: calc(var(--cm-${name}-action-inset) + var(--cm-icon-size-xl) + var(--cm-space-1));`,
      ),
    );
  }
  assert.match(field, /\.cm-select__clear, \.cm-date-picker__clear\) \{[^}]*position: absolute;/u);
  assert.match(field, /\.cm-select__clear, \.cm-date-picker__clear\) \{[^}]*inline-size: var\(--cm-icon-size-xl\);/u);
  assert.match(field, /\.cm-select__clear, \.cm-date-picker__clear\) \{[^}]*block-size: var\(--cm-icon-size-xl\);/u);
  assert.match(
    field,
    /\.cm-select__clear, \.cm-date-picker__clear\) \{[^}]*border-radius: var\(--cm-radius-control-tight\);/u,
  );
});
