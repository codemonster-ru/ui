import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

const readComponent = (slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');

test('preserves the reference Badge and Avatar geometry', async () => {
  const [badge, avatar] = await Promise.all([readComponent('badge'), readComponent('avatar')]);

  assert.match(badge, /min-block-size: 1\.375rem;/u);
  assert.match(badge, /padding: 0\.0625rem var\(--cm-space-1\);/u);
  assert.match(badge, /--cm-icon-size: var\(--cm-icon-size-sm\);/u);
  assert.match(badge, /border: var\(--cm-border-width\) solid var\(--cm-color-border-divider\);/u);
  assert.match(badge, /border-radius: var\(--cm-radius-control-tight\);/u);
  assert.match(badge, /font-size: var\(--cm-text-caption-font-size\);/u);
  assert.match(badge, /\.cm-badge--danger\s*\{[^}]*--cm-badge-outline-color: var\(--cm-color-status-danger-border\);/u);
  assert.match(badge, /\.cm-badge--outline\s*\{[^}]*border-color: var\(--cm-badge-outline-color\);/u);
  assert.match(badge, /font-weight: var\(--cm-font-weight-regular\);/u);
  assert.match(badge, /line-height: var\(--cm-line-height-tight\);/u);
  assert.match(avatar, /--cm-avatar-current-size: var\(--cm-control-height-md\);/u);
  assert.match(avatar, /--cm-avatar-current-font-size: var\(--cm-font-size-xl\);/u);
  assert.match(avatar, /\.cm-avatar--circle[\s\S]*border-radius: 50%;/u);
});

test('preserves the reference Alert surface and content geometry', async () => {
  const alert = await readComponent('alert');

  assert.match(alert, /padding: var\(--cm-space-3\) var\(--cm-space-4\);/u);
  assert.match(alert, /border: var\(--cm-border-width\) solid var\(--cm-color-border-default\);/u);
  assert.doesNotMatch(alert, /border-inline-start-color:/u);
  assert.match(
    alert,
    /background: color-mix\(in srgb, var\(--cm-color-background-surface-elevated\), var\(--cm-alert-tint\) 16%\);/u,
  );
  assert.match(alert, /box-shadow: var\(--cm-shadow-surface\);/u);
  assert.match(alert, /margin-block-start: calc\(\(var\(--cm-line-height-normal\) - 1\) \* 0\.5em\);/u);
  assert.match(alert, /max-inline-size: 68ch;/u);
  assert.match(alert, /\.cm-alert--warning\s*\{[^}]*--cm-alert-icon-color: var\(--cm-color-status-warning-icon\);/u);
  assert.match(alert, /\.cm-alert__icon\s*\{[^}]*color: var\(--cm-alert-icon-color\);/u);
});

test('preserves the reference progress indicator animation geometry', async () => {
  const [bar, spinner] = await Promise.all([readComponent('progress-bar'), readComponent('progress-spinner')]);

  assert.match(bar, /--cm-progress-bar-height: var\(--cm-space-2\);/u);
  assert.match(bar, /\.cm-progress-bar--striped \.cm-progress-bar__value/u);
  assert.match(bar, /animation: cm-progress-bar-indeterminate 2\.1s/u);
  assert.match(bar, /animation: cm-progress-bar-indeterminate-short 2\.1s/u);
  assert.match(spinner, /--cm-progress-spinner-size: var\(--cm-space-8\);/u);
  assert.match(spinner, /stroke-dasharray: 88 200;/u);
  assert.match(spinner, /animation: cm-progress-spinner-dash 1\.4s ease-in-out infinite;/u);
});

test('preserves the reference Skeleton shimmer including RTL', async () => {
  const skeleton = await readComponent('skeleton');

  assert.match(skeleton, /background: var\(--cm-color-background-surface-disabled\);/u);
  assert.match(skeleton, /transparent 24%/u);
  assert.match(skeleton, /transparent 76%/u);
  assert.match(skeleton, /\[dir='rtl'\] \.cm-skeleton--animated::after/u);
  assert.match(skeleton, /@keyframes cm-skeleton-shimmer-rtl/u);
});
