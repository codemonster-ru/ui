import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { readCssForContract } from './read-css-for-contract.mjs';

const css = await readCssForContract(new URL('../dist/components/button.css', import.meta.url));
const base = await readCssForContract(new URL('../dist/primitives/button-base.css', import.meta.url));

test('styles every Button variant and size from shared tokens', () => {
  for (const modifier of [
    'primary',
    'secondary',
    'success',
    'info',
    'warn',
    'help',
    'danger',
    'contrast',
    'ghost',
    'block',
    'sm',
    'lg',
  ]) {
    assert.match(css + base, new RegExp(`\\.cm-button--${modifier}(?:[\\s:{,)])`));
  }

  assert.match(base, /--cm-control-height-sm/);
  assert.match(base, /--cm-control-height-lg/);
  assert.match(css, /--cm-color-interactive-primary-background/);
  assert.match(css, /--cm-color-status-danger-solid-background/);
});

test('styles canonical Button state and content hooks', () => {
  assert.match(base, /:is\(\.cm-button, \.cm-icon-button, \.cm-dropdown__trigger, \.cm-popover__trigger\):disabled/u);
  assert.match(base, /:is\(\.cm-button, \.cm-icon-button\)\[aria-disabled='true'\]/u);
  assert.match(css, /\.cm-button__leading/);
  assert.match(css, /\.cm-button__trailing/);
  assert.match(css, /\.cm-button__spinner/);
  assert.match(css, /--cm-button-spinner-duration: 1\.4s;/);
  assert.match(css, /\.cm-button__spinner-svg/);
  assert.match(css, /stroke: color-mix\(in srgb, currentcolor 30%, transparent\);/);
  assert.match(css, /\.cm-button__spinner-value[\s\S]*stroke-linecap: round;/);
  assert.match(css, /stroke-dasharray: 88 200;/);
  assert.match(css, /animation: cm-button-spinner-rotate var\(--cm-button-spinner-duration, 1\.4s\)/);
  assert.match(css, /@keyframes cm-button-spinner-rotate/);
  assert.match(css, /@keyframes cm-button-spinner-dash/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /--(?:vf|vueforge)-|\.vf-/);
});

test('preserves the reference Button geometry and shared variant states', () => {
  assert.match(css, /@import '\.\.\/primitives\/button-base\.css';/u);
  assert.match(base, /gap: var\(--cm-button-gap\);/);
  assert.match(base, /padding: var\(--cm-button-padding-md\);/);
  assert.match(base, /font-size: var\(--cm-control-font-size-md\);/);
  assert.match(base, /font-weight: var\(--cm-font-weight-regular\);/);
  assert.match(base, /line-height: var\(--cm-control-line-height\);/);
  assert.match(
    css,
    /\.cm-button:focus-visible\s*\{[^}]*outline: var\(--cm-focus-ring-width\) solid var\(--cm-button-focus-color, var\(--cm-color-focus-ring\)\);\s*outline-offset: var\(--cm-border-width-thick\);/u,
  );
  assert.match(css, /\.cm-button--danger\s*\{[^}]*--cm-button-status-color: var\(--cm-color-status-danger-border\);/u);
  assert.match(css, /\.cm-button--ghost[\s\S]*color: var\(--cm-color-text-primary\);/);
});

test('uses a raised secondary surface and border while leaving ghost actions transparent', () => {
  const secondary = /\.cm-button--secondary\s*\{([^}]*)\}/u.exec(css)?.[1] ?? '';

  assert.match(
    base,
    /--cm-secondary-action-background: var\(--cm-color-background-surface-elevated\);[^}]*border-color: var\(--cm-color-border-interactive\);/u,
  );
  assert.match(secondary, /\bbackground: var\(--cm-secondary-action-background\);/u);
  assert.match(base, /\.cm-button--secondary\s*\{\s*border-color: var\(--cm-color-border-default\);/u);

  for (const state of ['hover', 'active']) {
    assert.match(
      base,
      new RegExp(String.raw`&:${state}[^{}]*\{[^}]*background: var\(--cm-color-background-surface-${state}\);`, 'u'),
    );
  }
  assert.match(
    base,
    /\.cm-button--ghost,\s*\.cm-icon-button--ghost\s*\):where\(:not\(:disabled, \[aria-disabled='true'\]\)\)/u,
  );
  assert.match(base, /&:hover:not\(:active\)[^{}]*\{[^}]*color: var\(--cm-color-text-link-hover\);/u);

  assert.match(css, /\.cm-button--ghost\s*\{[^}]*background: transparent;/u);
  assert.doesNotMatch(css, /\.cm-button--ghost\s*\{[^}]*\bborder(?:-color)?:/u);
  assert.match(base, /:is\(\.cm-button,[^)]*\)\s*\{[^}]*border: var\(--cm-border-width\) solid transparent;/u);
  assert.match(
    base,
    /@media \(forced-colors: active\)\s*\{\s*:is\(\.cm-button, \.cm-icon-button, \.cm-dropdown__trigger\)\s*\{[^}]*border-color: ButtonText;/u,
  );
});
