import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

for (const slug of ['breadcrumbs', 'dropdown', 'link', 'menu', 'tabs']) {
  test(`styles ${slug} only through shared tokens and cm selectors`, async () => {
    const css = await readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8');

    assert.match(css, new RegExp(`\\.cm-${slug}`, 'u'));
    assert.match(css, /var\(--cm-/u);
    assert.doesNotMatch(css, /(?:--vf-|\.vf-|vue|react|angular)/iu);
  });
}

test('preserves navigation focus and hidden-state hooks', async () => {
  const [tabs, menu, dropdown] = await Promise.all(
    ['tabs', 'menu', 'dropdown'].map((slug) =>
      readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8'),
    ),
  );

  assert.match(tabs, /\.cm-tabs__tab:focus-visible/u);
  assert.match(tabs, /\.cm-tabs__panel\[hidden\]/u);
  assert.match(menu, /\.cm-menu__item:focus-visible/u);
  assert.match(dropdown, /\.cm-dropdown__menu\[hidden\]/u);
  const tabsWithoutDecorations = tabs
    .replace(/\.cm-tabs__(?:scroll::after|indicator)\s*\{[^{}]*\}/gu, '')
    .replace(/:not\(\.cm-tabs--underline\) > \.cm-tabs__list > \[aria-selected='true'\]::before\s*\{[^{}]*\}/gu, '');
  assert.doesNotMatch(`${tabsWithoutDecorations}${menu}${dropdown}`, /pointer-events:\s*none/u);
});

test('preserves the reference Breadcrumbs and Link geometry', async () => {
  const [breadcrumbs, link] = await Promise.all(
    ['breadcrumbs', 'link'].map((slug) => readFile(new URL(`../src/components/${slug}.css`, import.meta.url), 'utf8')),
  );

  assert.match(breadcrumbs, /gap: calc\(var\(--cm-space-2\) \* 0\.75\);/u);
  assert.match(breadcrumbs, /font-size: var\(--cm-text-body-font-size\);/u);
  assert.match(breadcrumbs, /inline-size: var\(--cm-icon-size-sm\);/u);
  assert.match(breadcrumbs, /outline: var\(--cm-focus-ring-width\) solid var\(--cm-color-focus-ring\);/u);
  assert.match(breadcrumbs, /outline-offset: var\(--cm-border-width-thick\);/u);
  assert.match(link, /display: inline-flex;/u);
  assert.match(link, /border: var\(--cm-border-width\) solid transparent;/u);
  assert.match(link, /text-decoration-thickness: var\(--cm-border-width\);/u);
  assert.match(link, /text-underline-offset: 0\.2em;/u);
  assert.match(link, /\.cm-link:focus-visible \{[^}]*outline-offset: var\(--cm-border-width-thick\);/u);
});

test('preserves the reference Tabs geometry on the canonical DOM', async () => {
  const tabs = await readFile(new URL('../src/components/tabs.css', import.meta.url), 'utf8');

  assert.match(tabs, /\.cm-tabs__list\s*\{[^}]*gap: var\(--cm-space-2\);/u);
  assert.match(tabs, /min-block-size: var\(--cm-control-height-md\);/u);
  assert.match(tabs, /padding: var\(--cm-field-padding-md\);/u);
  assert.match(tabs, /font-size: var\(--cm-control-font-size-md\);/u);
  assert.match(tabs, /border-block-end-color: transparent;/u);
  assert.match(tabs, /box-shadow: inset 0 -1px var\(--cm-color-border-divider\);/u);
  assert.match(tabs, /\.cm-tabs__tab\[aria-selected='true'\]::after\s*\{[^}]*block-size: 3px;/u);
  assert.match(
    tabs,
    /:not\(\.cm-tabs--underline\) > \.cm-tabs__list > \[aria-selected='true'\]::before\s*\{[^}]*radial-gradient\(\s*circle at top left,[^}]*radial-gradient\(\s*circle at top right,[^}]*pointer-events: none;/u,
  );
  assert.match(tabs, /padding: var\(--cm-space-3\) 0 0;/u);
  assert.match(
    tabs,
    /\.cm-tabs__tab:focus-visible,\s*\.cm-tabs__panel:focus-visible\s*\{[^}]*outline-offset: calc\(-1\s*\*\s*var\(--cm-focus-ring-width\)\);/u,
  );
});

test('preserves the reference Menu surface and item geometry', async () => {
  const menu = await readFile(new URL('../src/components/menu.css', import.meta.url), 'utf8');

  assert.match(menu, /min-inline-size: min\(100%, 12rem\);/u);
  assert.match(menu, /\.cm-menu\s*\{[^}]*padding: var\(--cm-space-1\);/u);
  assert.match(menu, /border-radius: var\(--cm-radius-control\);/u);
  assert.match(menu, /min-block-size: var\(--cm-control-height-sm\);/u);
  assert.match(menu, /padding: var\(--cm-field-padding-sm\);/u);
  assert.match(menu, /\.cm-menu__item-icon/u);
  const selected = menu.match(/\.cm-menu__item--active:not\(:disabled, \[aria-disabled='true'\]\)\s*\{([^}]*)\}/u);
  assert.ok(selected, 'Menu must style enabled selected items');
  assert.match(selected[1], /background: var\(--cm-color-background-surface-selected\);/u);
  assert.match(selected[1], /color: var\(--cm-color-selected-foreground\);/u);
  assert.doesNotMatch(selected[1], /\bfont(?:-weight)?:/u);
  assert.match(menu, /\.cm-menu__item:hover:not\(\.cm-menu__item--active, :disabled, \[aria-disabled='true'\]\)/u);
  assert.match(menu, /\.cm-menu__item:focus-visible[^}]*outline-offset: var\(--cm-border-width-thick\);/u);
  assert.match(
    menu,
    /\.cm-menu__item--danger \{[^}]*--cm-menu-item-status-color: var\(--cm-color-status-danger-border\);/u,
  );
});
