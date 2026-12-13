import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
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
  for (const path of libraryCss) {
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

test('showcase sources leave visual CSS to the published packages', async () => {
  const trees = ['examples/shared', 'examples/ui-showcase', 'examples/vanilla'];
  const files = (await Promise.all(trees.map((tree) => listFiles(resolve(root, tree))))).flat();
  const relative = (path) => path.replace(`${root}/`, '');
  assert.deepEqual(files.filter((path) => path.endsWith('.css')).map(relative), [], 'Private showcase stylesheets');

  const authoredStyles =
    /(?:^|\s)(?::|v-bind:)?style\s*=\s*['"]|(?:^|[{\s,])style\s*:\s*\{|<style(?=[\s>])|\.style\.\w+\s*=(?!=)|\.style\.setProperty\(/mu;
  const inline = [];
  for (const path of files.filter((file) => /\.(?:[cm]?[jt]s|html|vue)$/u.test(file))) {
    if (authoredStyles.test(await readFile(path, 'utf8'))) inline.push(relative(path));
  }
  assert.deepEqual(inline, [], 'Showcase-authored style overrides');
});
