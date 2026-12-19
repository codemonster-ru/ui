import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

test('publishes a non-empty framework-independent CSS entry', async () => {
  const css = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');

  assert.ok(css.trim().length > 0);
  assert.doesNotMatch(css, /(?:vue|react|angular|--vf-|\.vf-)/i);
});

test('separates foundation-only and complete stylesheet compositions', async () => {
  const foundationCss = await readFile(new URL('../dist/foundation.css', import.meta.url), 'utf8');
  const stylesCss = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');

  assert.match(foundationCss, /@import '\.\/foundation\/reset\.css';/);
  assert.match(foundationCss, /@import '\.\/foundation\/preferences\.css';/);
  assert.doesNotMatch(foundationCss, /primitives|components/);
  assert.match(stylesCss, /^@import '\.\/foundation\.css';/);
  assert.match(stylesCss, /@import '\.\/primitives\/control\.css';/);
  assert.match(stylesCss, /@import '\.\/primitives\/surface\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/accordion\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/alert\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/avatar\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/badge\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/button\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/data-table\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/container\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/divider\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/field\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/fieldset\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/icon-button\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/input\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/grid\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/inline\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/progress-bar\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/progress-spinner\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/section\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/skeleton\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/stack\.css';/);
  assert.match(stylesCss, /@import '\.\/components\/table\.css';/);
});

test('every distributed component stylesheet is reachable from styles.css', async () => {
  // The list above spot-checks a subset by name, which is exactly what let icon.css,
  // theme-switch.css, app-shell.css and document-layout.css exist as real, exported component
  // stylesheets without styles.css importing any of them -- nothing here enumerated the directory,
  // so a component missing from the bundle never failed a check. This reads the actual output
  // instead, so a future component can't go missing the same way.
  const stylesCss = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
  const componentFiles = await readdir(new URL('../dist/components', import.meta.url));

  for (const file of componentFiles) {
    assert.match(
      stylesCss,
      new RegExp(`@import '\\./components/${file.replace('.', '\\.')}';`),
      `styles.css does not import components/${file}`,
    );
  }
});

test('individual stylesheets include the styles of their owned components', async () => {
  const dependencies = {
    'column-chooser': ['checkbox', 'popover'],
    dropdown: ['menu'],
    'menu-bar': ['icon'],
    'nav-menu': ['icon'],
  };

  for (const [component, children] of Object.entries(dependencies)) {
    const css = await readFile(new URL(`../dist/components/${component}.css`, import.meta.url), 'utf8');
    const imports = [...css.matchAll(/@import '\.\/([^']+)\.css';/gu)].map(([, name]) => name);
    for (const child of children) {
      assert.ok(imports.includes(child), `${component}.css must include ${child}.css`);
    }
  }
});
