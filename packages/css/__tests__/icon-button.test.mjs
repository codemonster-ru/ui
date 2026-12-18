import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { readCssForContract } from './read-css-for-contract.mjs';

const css = await readCssForContract(new URL('../dist/components/icon-button.css', import.meta.url));
const base = await readCssForContract(new URL('../dist/primitives/button-base.css', import.meta.url));

test('styles every IconButton variant and square size from shared tokens', () => {
  for (const modifier of ['primary', 'secondary', 'danger', 'ghost', 'sm', 'md', 'lg']) {
    assert.match(css, new RegExp(`\\.cm-icon-button--${modifier}(?:[\\s:{])`));
  }

  assert.match(css, /inline-size: var\(--cm-control-height-sm\)/);
  assert.match(css, /block-size: var\(--cm-control-height-lg\)/);
  assert.match(css, /--cm-color-interactive-primary-background/);
  assert.match(css, /--cm-color-status-danger-solid-background/);
});

test('styles the decorative icon hook and native button states', () => {
  assert.match(css, /\.cm-icon-button:is\(:disabled, \[aria-disabled='true'\]\)/);
  assert.match(css, /\.cm-icon-button:focus-visible/);
  assert.match(css, /\.cm-icon-button__icon/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.doesNotMatch(css, /--(?:vf|vueforge)-|\.vf-/);
});

test('preserves the reference IconButton geometry and shared variant states', () => {
  assert.match(css, /flex-shrink: 0;/);
  assert.match(css, /color: var\(--cm-color-icon-primary\);/);
  assert.match(
    css,
    /\.cm-icon-button:is\(:disabled, \[aria-disabled='true'\]\)[\s\S]*color: var\(--cm-color-icon-disabled\);/,
  );
  assert.match(
    css,
    /\.cm-icon-button:focus-visible\s*\{[^}]*outline: var\(--cm-focus-ring-width\) solid var\(--cm-icon-button-focus-color, var\(--cm-color-focus-ring\)\);\s*outline-offset: var\(--cm-border-width-thick\);/u,
  );
  assert.match(
    css,
    /\.cm-icon-button--danger\s*\{[^}]*--cm-icon-button-status-color: var\(--cm-color-status-danger-border\);/u,
  );
  assert.match(css, /@import '\.\.\/primitives\/button-base\.css';/u);
  assert.match(css, /\.cm-icon-button--secondary\s*\{[^}]*background: var\(--cm-secondary-action-background\);/u);
  assert.match(base, /\.cm-icon-button--secondary,[^{}]+\.cm-icon-button--ghost[^{}]*\{[^{}]*&:hover:not\(:active\)/u);
  assert.doesNotMatch(css, /\.cm-icon-button--secondary[^{}]*\{[^}]*\bborder(?:-color)?:/u);
});
