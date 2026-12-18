import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// This lives at the repository root, not inside packages/css/__tests__, because it reads
// packages/tokens/dist, a sibling package's build output. A standalone CSS workspace test does not
// require a tokens build. The repository verification and cold workspace run build the shared
// artifacts before checking the cross-package CSS contract.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cssRoot = resolve(root, 'packages/css');
const tokensRoot = resolve(root, 'packages/tokens');
const documentationCss = 'examples/shared/showcase-documentation.css';

async function listFiles(directory) {
  const files = [];

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'dist' || entry.name === 'node_modules') continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else {
      files.push(path);
    }
  }

  return files;
}

// A handful of custom properties are legitimately published only from JS/PHP (per-element indentation
// and offsets a controller or adapter writes as an inline style), not declared in any stylesheet.
const jsPublishedProperties = new Set([
  '--cm-toc-level',
  '--cm-nav-menu-level',
  '--cm-sticky-header-offset',
  '--cm-sticky-top-offset',
  '--cm-z-index-sticky',
]);

test('CSS references resolve to custom properties published by ui-css or ui-tokens', async () => {
  // This is exactly the check that would have caught --cm-space-3xs, --cm-space-xs, --cm-space-md,
  // --cm-space-lg, --cm-container-2xl, --cm-focus-ring-offset, --cm-motion-easing-standard,
  // --cm-color-text-tertiary, and --cm-color-background-overlay -- nine references to custom
  // properties that don't exist anywhere in this design system, each silently resolving to the
  // property's initial value (usually as good as unset) instead of failing anything. None of them
  // crashed, so nothing short of reading every generated pixel would have noticed on its own.
  const libraryCss = (await listFiles(resolve(cssRoot, 'src'))).filter((path) => path.endsWith('.css'));
  const definitionSources = [
    resolve(tokensRoot, 'dist/tokens.css'),
    resolve(tokensRoot, 'dist/breakpoints.css'),
    ...libraryCss,
  ];

  const defined = new Set();
  for (const path of definitionSources) {
    const source = await readFile(path, 'utf8');
    for (const match of source.matchAll(/(--cm-[a-zA-Z0-9-]+)\s*:/gu)) {
      defined.add(match[1]);
    }
  }

  const missing = [];
  for (const path of [...libraryCss, resolve(root, documentationCss)]) {
    const source = await readFile(path, 'utf8');
    const label = path.replace(`${root}/`, '');

    for (const match of source.matchAll(/var\((--cm-[a-zA-Z0-9-]+)([^)]*)\)/gu)) {
      const [, name, rest] = match;
      const hasFallback = rest.includes(',');

      if (!hasFallback && !defined.has(name) && !jsPublishedProperties.has(name)) {
        missing.push(`${name} (${label})`);
      }
    }
  }

  assert.deepEqual(missing, [], 'Unknown CodeMonster UI custom properties');
});

test('showcase sources restrict local CSS to documentation composition', async () => {
  const trees = ['examples/shared', 'examples/ui-showcase', 'examples/vanilla'];
  const files = (await Promise.all(trees.map((tree) => listFiles(resolve(root, tree))))).flat();
  const relative = (path) => path.replace(`${root}/`, '');
  assert.deepEqual(
    files.filter((path) => path.endsWith('.css')).map(relative),
    [documentationCss],
    'Only the documentation composition stylesheet may be local',
  );

  const { parse } = createRequire(resolve(cssRoot, 'package.json'))('postcss');
  const sheet = parse(await readFile(resolve(root, documentationCss), 'utf8'));
  const properties = new Set([
    '--cm-app-shell-frame-width',
    '--showcase-header-offset',
    'border-block',
    'border-block-end',
    'border-block-start',
    'border-inline-end',
    'border-inline-start',
    'color',
    'cursor',
    'display',
    'font-weight',
    'grid-column',
    'grid-row',
    'grid-template-rows',
    'margin',
    'margin-block-start',
    'margin-inline-start',
    'max-block-size',
    'outline',
    'outline-offset',
    'overflow-wrap',
    'overflow-y',
    'padding-block',
    'scroll-margin-block-start',
    'scroll-padding-block',
    'white-space',
  ]);
  sheet.walkAtRules((rule) => {
    assert.equal(rule.name, 'media', 'Only responsive rules may wrap documentation composition');
  });
  const tabsFrameComposition = '.showcase-shell .showcase-framed-tabs > .cm-tabs';
  sheet.walkRules((rule) => {
    for (const selector of rule.selectors) {
      if (selector === tabsFrameComposition) continue;
      assert.match(
        selector,
        /^\.showcase-(?:shell|navigation(?:-disclosure)?|sections(?:-disclosure)?|aside-label|disclosure-toggle)(?![\w-])/u,
      );
      assert.doesNotMatch(
        selector,
        /\.cm-(?!(?:app-shell__(?:body|content|sidebar|aside)|nav-menu__(?:label|group-label))(?![\w-]))/u,
        `Published component styles must own ${selector}`,
      );
    }
  });
  sheet.walkDecls((declaration) => {
    if (declaration.parent.selector === tabsFrameComposition) {
      assert.equal(declaration.toString(), 'border-width: 0');
      return;
    }
    const compactNavMenuComposition =
      declaration.parent.selector === '.showcase-shell .showcase-nav-menu-compact' &&
      declaration.prop === 'grid-template-columns' &&
      declaration.value === 'minmax(0, 4.5rem)';
    const previewComposition =
      (declaration.prop === 'grid-template-columns' &&
        declaration.parent.selectors.every((selector) =>
          /^\.showcase-shell \.showcase-(?:inline-scroll|tabs-width|menu-bar-width)$/u.test(selector),
        )) ||
      (declaration.prop === 'justify-content' &&
        declaration.parent.selector === '.showcase-shell .showcase-inline-scroll');
    const asideComposition =
      (declaration.prop === 'background' &&
        declaration.value === 'transparent' &&
        declaration.parent.selector === '.showcase-shell > .cm-app-shell__body > .cm-app-shell__aside') ||
      (declaration.prop === 'text-transform' &&
        declaration.value === 'uppercase' &&
        declaration.parent.selector === '.showcase-aside-label');
    assert(
      (properties.has(declaration.prop) || previewComposition || compactNavMenuComposition || asideComposition) &&
        !declaration.important,
      declaration.toString(),
    );
  });

  const authoredStyles =
    /(?:^|\s)(?::|v-bind:)?style\s*=\s*['"]|(?:^|[{\s,])style\s*:\s*\{|<style(?=[\s>])|\.style\.\w+\s*=(?!=)|\.style\.setProperty\(/mu;
  const inline = [];
  for (const path of files.filter((file) => /\.(?:[cm]?[jt]s|html|vue)$/u.test(file))) {
    if (authoredStyles.test(await readFile(path, 'utf8'))) inline.push(relative(path));
  }
  assert.deepEqual(inline, [], 'Showcase-authored style overrides');
});
