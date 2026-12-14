import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

const readComponent = (slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');
const readFieldControl = () => readFile(new URL('../src/primitives/field-control.css', import.meta.url), 'utf8');

test('preserves the Input and Textarea sizes through shared field typography', async () => {
  const [input, field, textarea] = await Promise.all([
    readComponent('input'),
    readFieldControl(),
    readComponent('textarea'),
  ]);

  for (const css of [input, textarea]) {
    assert.match(css, /@import '\.\.\/primitives\/field-control\.css';/u);
  }
  assert.match(field, /padding: 0\.3125rem var\(--cm-space-3\);/u);
  assert.match(
    field,
    /:is\(\.cm-input, \.cm-select, \.cm-date-picker, \.cm-textarea\)\s*\{[^}]*--cm-field-font-size: var\(--cm-control-font-size-md\);/u,
  );
  assert.match(
    field,
    /:is\(\.cm-input, \.cm-select, \.cm-date-picker, \.cm-textarea\)\s*\{[^}]*font-size: var\(--cm-field-font-size\);/u,
  );
  assert.match(field, /\.cm-input--sm[^}]*padding: var\(--cm-space-1\) var\(--cm-space-2\);/u);
  assert.match(
    field,
    /\.cm-input--sm, \.cm-select--sm, \.cm-date-picker--sm, \.cm-textarea--sm\)\s*\{\s*--cm-field-font-size: var\(--cm-control-font-size-sm\);/u,
  );
  assert.match(field, /\.cm-input--lg[^}]*padding: var\(--cm-space-2\) 0\.875rem;/u);
  assert.match(
    field,
    /\.cm-input--lg, \.cm-select--lg, \.cm-date-picker--lg, \.cm-textarea--lg\)\s*\{\s*--cm-field-font-size: var\(--cm-control-font-size-lg\);/u,
  );
  assert.match(
    field,
    /@media \(width <= 680px\), \(any-pointer: coarse\)\s*\{\s*:is\(\.cm-input, \.cm-textarea\)\s*\{\s*font-size: max\(16px, var\(--cm-field-font-size\)\);/u,
  );
  assert.match(textarea, /\.cm-textarea\s*\{[^}]*min-block-size: 6rem;[^}]*resize: vertical;/u);
  assert.match(textarea, /\.cm-textarea--sm\s*\{[^}]*min-block-size: 4\.5rem;/u);
  assert.match(textarea, /\.cm-textarea--lg\s*\{[^}]*min-block-size: 7rem;/u);
});

test('preserves the reference Input state matrix and adornment geometry', async () => {
  const [input, field] = await Promise.all([readComponent('input'), readFieldControl()]);

  assert.match(
    field,
    /border: var\(--cm-border-width\) solid\s+color-mix\(in srgb, var\(--cm-color-border-interactive\) 91%, var\(--cm-color-background-canvas\)\);/u,
  );
  assert.match(
    field,
    /background: color-mix\(in srgb, var\(--cm-color-background-surface\) 40%, var\(--cm-color-background-canvas\)\);/u,
  );
  assert.match(field, /\.cm-input__action,[^}]*:focus-visible \{[^}]*outline:/u);
  assert.match(input, /\.cm-input:read-only:where\(:not\(:disabled\)\)::placeholder/u);
  assert.match(input, /\.cm-input-wrap:has\(\.cm-input__leading\) \.cm-input/u);
  assert.match(input, /--cm-input-adornment-padding: 2\.125rem;/u);
  assert.match(input, /padding-inline-start: var\(--cm-input-adornment-padding\);/u);
  assert.match(input, /\.cm-input__action:has\(\+ \.cm-input__action:not\(\[hidden\]\)\)/u);
});

test('shares an offset focus outline that follows form validation', async () => {
  const validation = await readFile(new URL('../src/primitives/form-validation.css', import.meta.url), 'utf8');
  for (const name of ['input', 'textarea', 'select', 'date-picker']) {
    const css = await readComponent(name);
    assert.match(css, /@import '\.\.\/primitives\/form-validation\.css';/u);
    assert.ok(validation.includes(`.cm-${name}:is(.cm-${name}--invalid, [aria-invalid='true']):enabled`));
  }
  assert.match(validation, /:is\(\.cm-input, \.cm-textarea, \.cm-select, \.cm-date-picker\):enabled:focus-visible/u);
  assert.match(
    validation,
    /--cm-form-focus-color: color-mix\(\s*in oklab,\s*var\(--cm-form-validation-color\),\s*var\(--cm-status-focus-tint, transparent 0%\)\s*\);/u,
  );
  assert.match(
    validation,
    /outline: var\(--cm-focus-ring-width\) solid\s+var\(--cm-forced-focus-outline-color, var\(--cm-form-focus-color, var\(--cm-color-focus-ring\)\)\);/u,
  );
  assert.match(validation, /outline-offset: var\(--cm-border-width-thick\);/u);
  assert.match(validation, /\[data-cm-valid='true'\]:enabled/u);
  assert.match(validation, /--cm-form-validation-color: var\(--cm-color-status-success-border\);/u);
  assert.match(validation, /--cm-form-validation-color: var\(--cm-color-status-danger-border\);/u);
});

test('preserves the reference Field and Fieldset text rhythm', async () => {
  const [field, fieldset] = await Promise.all([readComponent('field'), readComponent('fieldset')]);

  for (const css of [field, fieldset]) {
    assert.match(css, /box-sizing: border-box;/u);
    assert.match(css, /inline-size: 100%;/u);
    assert.match(css, /row-gap: var\(--cm-space-2\);/u);
    assert.match(css, /font-weight: var\(--cm-text-label-font-weight\);/u);
    assert.match(css, /font-size: var\(--cm-text-caption-font-size\);/u);
  }
  assert.match(field, /\.cm-field__label\s*\{[^}]*font-size: var\(--cm-text-label-font-size\);/u);
  assert.match(field, /\.cm-field__control[\s\S]*display: grid;/u);
  assert.match(fieldset, /\.cm-fieldset__legend\s*\{[^}]*font-size: var\(--cm-text-label-font-size\);/u);
  assert.match(field, /\.cm-field--invalid \.cm-field__label[\s\S]*color: var\(--cm-color-text-primary\);/u);
  assert.match(fieldset, /\.cm-fieldset--invalid \.cm-fieldset__legend[\s\S]*color: var\(--cm-color-text-primary\);/u);
});
