import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

for (const slug of ['checkbox', 'radio', 'switch', 'textarea']) {
  test(`styles ${slug} only through shared tokens and cm selectors`, async () => {
    const css = await readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');

    assert.match(css, new RegExp(`\\.cm-${slug}`, 'u'));
    assert.match(css, /var\(--cm-/u);
    assert.match(css, /@import '\.\.\/primitives\/form-validation\.css';/u);
    assert.doesNotMatch(css, /(?:--vf-|\.vf-|vue|react|angular)/iu);
  });
}

for (const slug of ['checkbox', 'radio', 'switch']) {
  test(`keeps the native ${slug} input focusable`, async () => {
    const [css, validation] = await Promise.all(
      [`components/${slug}`, 'primitives/form-validation'].map((name) =>
        readFile(new URL(`../src/${name}.css`, import.meta.url), 'utf8'),
      ),
    );
    const inputRule = validation.match(new RegExp(`\\.cm-${slug}__input[^{]*\\{(?<declarations>[^}]*)\\}`, 'u'))?.groups
      ?.declarations;

    assert.match(css, /@import '\.\.\/primitives\/form-validation\.css';/u);
    assert.ok(inputRule);
    assert.match(inputRule, /opacity: 0;/u);
    assert.doesNotMatch(inputRule, /display: none;/u);
    assert.ok(validation.includes(`.cm-${slug}__input:enabled:focus-visible + .cm-${slug}__control`));
  });
}

test('preserves frozen selection-control geometry and typography', async () => {
  const [checkbox, radio] = await Promise.all(
    ['checkbox', 'radio'].map((slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8')),
  );

  for (const css of [checkbox, radio]) {
    assert.match(css, /align-items: flex-start;/u);
    assert.match(css, /gap: var\(--cm-space-3\);/u);
    assert.match(css, /font-size: var\(--cm-control-font-size-md\);/u);
    assert.match(css, /border-color: var\(--cm-color-interactive-primary-border\);/u);
  }

  assert.match(checkbox, /--cm-checkbox-control-size: var\(--cm-space-5\);/u);
  assert.match(radio, /--cm-radio-control-size: var\(--cm-space-5\);/u);
  assert.match(checkbox, /--cm-checkbox-control-offset: 0\.125rem;/u);
  assert.match(checkbox, /border-radius: calc\(var\(--cm-radius-control-tight\) - 0\.0625rem\);/u);
  assert.match(checkbox, /\.cm-checkbox__input:disabled:indeterminate \+ \.cm-checkbox__control \.cm-checkbox__mark/u);
  assert.doesNotMatch(
    checkbox,
    /\.cm-checkbox__input:disabled \+ \.cm-checkbox__control \.cm-checkbox__mark \{[^}]*background:/su,
  );
  assert.match(radio, /--cm-radio-dot-size: 0\.5rem;/u);
  assert.match(radio, /\.cm-radio__input:checked \+ \.cm-radio__control \{\s*border-color:[^}]+\}/u);
  assert.doesNotMatch(
    radio,
    /\.cm-radio__input:checked \+ \.cm-radio__control \{[^}]*background: var\(--cm-color-interactive-primary-background\)/su,
  );
});

test('preserves frozen switch and textarea dimensions', async () => {
  const [switchCss, textarea, field] = await Promise.all(
    ['components/switch', 'components/textarea', 'primitives/field-control'].map((slug) =>
      readFile(new URL(`../src/${slug}.css`, import.meta.url), 'utf8'),
    ),
  );

  assert.match(switchCss, /--cm-switch-track-inline-size: 2\.375rem;/u);
  assert.match(switchCss, /--cm-switch-track-block-size: calc\(var\(--cm-space-5\) \+ 0\.125rem\);/u);
  assert.match(switchCss, /--cm-switch-thumb-size: 1rem;/u);
  assert.match(switchCss, /\.cm-switch:dir\(rtl\)/u);
  assert.match(switchCss, /border-color: var\(--cm-color-interactive-primary-border\);/u);
  assert.match(textarea, /min-block-size: 6rem;/u);
  assert.match(textarea, /\.cm-textarea--sm[\s\S]*min-block-size: 4\.5rem;/u);
  assert.match(textarea, /\.cm-textarea--lg[\s\S]*min-block-size: 7rem;/u);
  assert.match(textarea, /padding: var\(--cm-field-padding-md\);/u);
  assert.match(textarea, /@import '\.\.\/primitives\/field-control\.css';/u);
  assert.match(
    field,
    /:is\(\.cm-input, \.cm-select, \.cm-date-picker, \.cm-textarea\)\s*\{[^}]*border: var\(--cm-border-width\) solid\s+color-mix\(in srgb, var\(--cm-color-border-interactive\) 91%, var\(--cm-color-background-canvas\)\);/u,
  );
  assert.match(textarea, /border-color: var\(--cm-color-interactive-primary-border\);/u);
});
