import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { buildVanillaShowcase } from './build-vanilla-showcase.mjs';
import sources from '../../examples/shared/showcase-layout-source.json' with { type: 'json' };

const root = resolve(import.meta.dirname, '../..');
const source = resolve(root, 'examples/vanilla');
const { values } = parseArgs({ options: { dev: { type: 'boolean' }, 'contract-fixtures': { type: 'string' } } });
const fixtureOutput = values['contract-fixtures'];
const output = fixtureOutput ? resolve(fixtureOutput) : resolve(source, values.dev ? '.generated' : 'dist');

if (fixtureOutput) {
  await mkdir(output);
} else {
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
}
await build({
  entryPoints: [resolve(source, 'runtime.mjs')],
  outfile: resolve(output, 'runtime.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'linked',
});
await Promise.all([
  cp(resolve(root, 'packages/tokens/dist'), resolve(output, 'tokens'), { recursive: true }),
  cp(resolve(root, 'packages/css/dist'), resolve(output, 'css'), { recursive: true }),
  cp(resolve(source, 'index.html'), resolve(output, 'accordion-example.html')),
  ...[
    'confirm-dialog-example.html',
    'confirm-dialog-example.mjs',
    'code-block-example.html',
    'code-block-example.mjs',
    'playground-example.html',
    'playground-example.mjs',
  ].map((asset) => cp(resolve(source, asset), resolve(output, asset))),
  cp(resolve(source, 'start.js'), resolve(output, 'start.js')),
  ...['annabel', 'vueforge'].map((name) =>
    cp(resolve(root, `examples/shared/${name}-logo-icon.svg`), resolve(output, `${name}-logo-icon.svg`)),
  ),
  cp(resolve(root, 'examples/shared/public/codemonster-logo-icon.svg'), resolve(output, 'codemonster-logo-icon.svg')),
  cp(resolve(root, 'contracts/avatar/fixture.png'), resolve(output, 'avatar.png')),
  cp(resolve(root, 'examples/shared/showcase-icon-catalog.js'), resolve(output, 'showcase-icon-catalog.js')),
  cp(resolve(root, 'examples/shared/showcase-reference.js'), resolve(output, 'showcase-reference.js')),
  cp(resolve(root, 'examples/shared/showcase-inline.mjs'), resolve(output, 'showcase-inline.mjs')),
  cp(resolve(root, 'examples/shared/showcase-layout-recipes.js'), resolve(output, 'showcase-layout-recipes.js')),
  cp(resolve(source, 'showcase-layouts.js'), resolve(output, 'showcase-layouts.js')),
  cp(resolve(source, 'layout-example.js'), resolve(output, 'layout-example.js')),
  ...(fixtureOutput ? [cp(resolve(source, 'layout-contract.js'), resolve(output, 'layout-contract.js'))] : []),
  cp(resolve(source, 'showcase.js'), resolve(output, 'showcase.js')),
  cp(resolve(root, 'examples/shared/showcase-theme.js'), resolve(output, 'showcase-theme.js')),
  cp(resolve(root, 'examples/shared/showcase-navigation.js'), resolve(output, 'showcase-navigation.js')),
  cp(resolve(root, 'examples/shared/showcase-documentation.css'), resolve(output, 'showcase-documentation.css')),
  ...[...sources.shared, ...sources.vanilla].map((path) =>
    cp(resolve(root, path), resolve(output, `recipe-source/${path}.txt`)),
  ),
  buildVanillaShowcase(resolve(root, 'contracts'), output, Boolean(fixtureOutput)),
]);
const packageStyles = [
  './packages/tokens/dist/tokens.css',
  './packages/tokens/dist/breakpoints.css',
  './packages/css/dist/fonts.css',
  './packages/css/dist/styles.css',
  './packages/utilities/dist/utilities.css',
];

await build({
  stdin: {
    contents: packageStyles.map((style) => `@import "${style}";`).join('\n'),
    resolveDir: root,
    loader: 'css',
  },
  outfile: resolve(output, 'css/preview.css'),
  bundle: true,
  minify: true,
  external: ['*.woff2'],
});
console.log(`Vanilla assets written to ${output}.`);
