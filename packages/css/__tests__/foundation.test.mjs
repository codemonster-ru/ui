import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { readCssForContract } from './read-css-for-contract.mjs';

const resetCss = await readCssForContract(new URL('../dist/foundation/reset.css', import.meta.url));
const documentCss = await readCssForContract(new URL('../dist/foundation/document.css', import.meta.url));
const focusCss = await readCssForContract(new URL('../dist/foundation/focus.css', import.meta.url));
const preferencesCss = await readCssForContract(new URL('../dist/foundation/preferences.css', import.meta.url));

test('ships a small predictable document reset', () => {
  assert.match(resetCss, /box-sizing: border-box;/);
  assert.match(resetCss, /button,[\s\S]*font: inherit;/);
  assert.match(resetCss, /\[hidden\][\s\S]*display: none !important;/);
  assert.doesNotMatch(resetCss, /--(?:vf|vueforge)-|\.vf-/);
});

test('uses semantic tokens for document colors and typography', () => {
  assert.match(documentCss, /background: var\(--cm-color-background-canvas\);/);
  assert.match(documentCss, /color: var\(--cm-color-text-primary\);/);
  assert.match(documentCss, /font-family: var\(--cm-font-family-base\);/);
  assert.match(documentCss, /:root\s*\{[^}]*font-size: 100%;/u);
  assert.match(documentCss, /body\s*\{[^}]*font-size: var\(--cm-text-body-font-size\);/u);
  assert.match(documentCss, /body\s*\{[^}]*line-height: var\(--cm-text-body-line-height\);/u);
  assert.match(documentCss, /a:hover:where\(:not\(\.cm-button\)\)\s*\{[^}]*color: var\(--cm-color-text-link-hover\);/u);
  assert.match(
    documentCss,
    /a:active:where\(:not\(\.cm-button\)\)\s*\{[^}]*color: var\(--cm-color-text-link-active\);/u,
  );
  assert.doesNotMatch(documentCss, /:root\s*\{[^}]*font-size: var\(--cm-font-size-/s);
  assert.match(documentCss, /\[data-cm-theme='dark'\]\s*\{\s*color-scheme: dark;/u);
  assert.match(documentCss, /\[data-cm-theme='light'\]\s*\{\s*color-scheme: light;/u);
  assert.match(
    documentCss,
    /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-cm-theme='light'\]\)\s*\{\s*color-scheme: dark;/u,
  );
  assert.doesNotMatch(documentCss, /--(?:vf|vueforge)-|\.vf-/);
});

test('shows token-backed focus rings only for focus-visible', () => {
  assert.match(focusCss, /\.cm-focus-ring:focus-visible/);
  assert.match(
    focusCss,
    /outline: var\(--cm-focus-ring-width\) solid var\(--cm-forced-focus-outline-color, var\(--cm-color-focus-ring\)\);/,
  );
  assert.match(focusCss, /outline-offset: var\(--cm-border-width-thick\);/);
  assert.match(focusCss, /:focus:not\([\s\S]*:focus-visible/);
  assert.doesNotMatch(focusCss, /(?:^|[,}])\s*:focus\s*\{[^}]*outline:\s*none/m);
  assert.doesNotMatch(focusCss, /--(?:vf|vueforge)-|\.vf-/);
});

test('respects reduced motion and forced color preferences', () => {
  assert.match(preferencesCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(preferencesCss, /transition: none !important;/);
  assert.match(preferencesCss, /animation-duration: var\(--cm-motion-duration-none\) !important;/);
  assert.match(preferencesCss, /@media \(forced-colors: active\)/);
  assert.match(preferencesCss, /outline-color: CanvasText;/);
  assert.match(preferencesCss, /color: GrayText;/);
  assert.doesNotMatch(preferencesCss, /--(?:vf|vueforge)-|\.vf-/);
});
