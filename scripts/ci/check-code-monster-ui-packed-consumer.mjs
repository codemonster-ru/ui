#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { historicalComponentEntries } from '../build/historical-component-entries.mjs';
import { codeMonsterUiNodeEngine } from './code-monster-ui-package-catalog.mjs';
import { discoverCodeMonsterUiWorkspaces } from './code-monster-ui-workspaces.mjs';
import {
  executionProfile,
  fileDigest,
  fixtureDigest,
  inputFile,
  measureCssOutput,
  readJson,
  readSingleCssOutput,
  repositoryIdentity,
  writeJson,
} from './css-performance-measurement.mjs';
import { packedViteOverrides, packedViteVersion, readToolchain } from './css-performance-toolchain.mjs';
import { packCodeMonsterUiWorkspace } from './pack-code-monster-ui-workspace.mjs';

const repositoryArgument = process.argv.find((argument) => argument.startsWith('--repository='));
const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const repositoryRoot = repositoryArgument ? resolve(repositoryArgument.slice('--repository='.length)) : harnessRoot;
const supportedManagers = new Set(['npm', 'pnpm', 'yarn']);
const managerArgument = process.argv.find((argument) => argument.startsWith('--manager='));
const manager = managerArgument?.slice('--manager='.length) ?? 'npm';
const keepTemporaryDirectory = process.argv.includes('--keep-temp');
const cssReportPath = manager === 'npm' ? process.env.CSS_PERFORMANCE_PACKED_REPORT : undefined;

if (!supportedManagers.has(manager)) {
  throw new Error(`Unsupported package manager "${manager}". Use npm, pnpm, or yarn.`);
}
for (const argument of process.argv.slice(2)) {
  if (argument !== '--keep-temp' && !argument.startsWith('--manager=') && !argument.startsWith('--repository=')) {
    throw new Error(`Unknown argument: ${argument}`);
  }
}

const workspaces = discoverCodeMonsterUiWorkspaces(join(repositoryRoot, 'packages'));
const expectedNames = [
  '@codemonster-ru/ui-tokens',
  '@codemonster-ru/ui-icons',
  '@codemonster-ru/ui-runtime',
  '@codemonster-ru/ui-css',
  '@codemonster-ru/ui-utilities',
  '@codemonster-ru/ui-vue',
  '@codemonster-ru/ui-layouts',
];
assert.deepEqual(
  workspaces.map(({ name }) => name),
  expectedNames,
  'The active Vue release train changed; review the packed consumer explicitly.',
);

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'codemonster-ui-packed-consumer-'));
const tarballDirectory = join(temporaryDirectory, 'tarballs');
const consumerDirectory = join(temporaryDirectory, 'consumer');
const npmCacheDirectory = join(temporaryDirectory, 'npm-cache');
const yarnCacheDirectory = join(temporaryDirectory, 'yarn-cache');

function portablePath(filePath) {
  return filePath.split(sep).join('/');
}

function run(command, arguments_, options = {}) {
  console.log(`[ui-packed-consumer] $ ${command} ${arguments_.join(' ')}`);
  return execFileSync(command, arguments_, {
    cwd: options.cwd ?? consumerDirectory,
    encoding: options.encoding,
    env: {
      ...process.env,
      FORCE_COLOR: '0',
      npm_config_cache: npmCacheDirectory,
      npm_config_color: 'false',
      npm_config_fund: 'false',
      ...options.env,
    },
    stdio: options.stdio ?? 'inherit',
  });
}

function managerVersion() {
  return run(manager, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function install(version) {
  if (manager === 'npm') {
    run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund']);
    return;
  }
  if (manager === 'pnpm') {
    run('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile', '--strict-peer-dependencies']);
    return;
  }
  if (Number.parseInt(version, 10) <= 1) {
    run('yarn', [
      'install',
      '--ignore-scripts',
      '--non-interactive',
      '--no-progress',
      '--cache-folder',
      yarnCacheDirectory,
    ]);
    return;
  }
  writeFileSync(join(consumerDirectory, '.yarnrc.yml'), 'enableScripts: false\n');
  run('yarn', ['install']);
}

function writeConsumer(tarballs) {
  const resolutions = Object.fromEntries(
    [...tarballs].map(([name, tarballPath]) => [
      name,
      `file:${portablePath(relative(consumerDirectory, tarballPath))}`,
    ]),
  );
  const manifest = {
    name: 'codemonster-ui-packed-consumer',
    private: true,
    version: '0.0.0',
    type: 'module',
    engines: { node: codeMonsterUiNodeEngine },
    scripts: {
      build: 'vite build',
      typecheck: 'tsc --noEmit',
      ssr: 'node src/ssr.mjs',
    },
    dependencies: {
      ...resolutions,
      '@vue/server-renderer': '3.5.35',
      vue: '3.5.35',
    },
    devDependencies: {
      '@types/node': '^24.0.0',
      typescript: '5.9.3',
      vite: packedViteVersion,
    },
  };
  if (manager === 'pnpm') {
    manifest.pnpm = { overrides: resolutions };
  } else if (manager === 'yarn') {
    manifest.resolutions = resolutions;
  } else if (cssReportPath) {
    manifest.overrides = { vite: packedViteOverrides };
  }

  writeFileSync(join(consumerDirectory, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    join(consumerDirectory, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          lib: ['ES2022', 'DOM'],
          module: 'ESNext',
          moduleResolution: 'Bundler',
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          target: 'ES2022',
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(consumerDirectory, 'index.html'),
    '<main id="app"></main><script type="module" src="/src/main.ts"></script>\n',
  );
  writeFileSync(
    join(consumerDirectory, 'src/main.ts'),
    [
      "import { createApp, h } from 'vue';",
      "import { CmButton, CmIcon } from '@codemonster-ru/ui-vue';",
      "import { VueIconify } from '@codemonster-ru/ui-vue/historical';",
      "import { CmAuthLayout, VfStack, useBreakpointValue } from '@codemonster-ru/ui-layouts';",
      "import { arrowLeft } from '@codemonster-ru/ui-icons';",
      "import { iconCatalog } from '@codemonster-ru/ui-icons/catalog';",
      "import { CmRuntime } from '@codemonster-ru/ui-runtime';",
      "import { cmLightThemePreset } from '@codemonster-ru/ui-tokens';",
      "import '@codemonster-ru/ui-tokens/tokens.css';",
      "import '@codemonster-ru/ui-css/styles.css';",
      "import '@codemonster-ru/ui-utilities/utilities.css';",
      '',
      'document.documentElement.dataset.cmTheme = cmLightThemePreset.mode;',
      'new CmRuntime().start(document);',
      'createApp({',
      '  setup() {',
      "    const title = useBreakpointValue({ base: 'Workspace', md: 'Account' });",
      "    return () => h(CmAuthLayout, { title: title.value }, () => h(VfStack, { as: 'article' }, () =>",
      "      h(CmButton, { variant: 'primary' }, () => [h(CmIcon, { icon: arrowLeft }), h(VueIconify, { icon: 'moon' }), iconCatalog.arrowLeft.title])));",
      '  },',
      "}).mount('#app');",
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'src/ssr.mjs'),
    [
      "import { deepStrictEqual, rejects, strictEqual } from 'node:assert/strict';",
      "import { renderToString } from '@vue/server-renderer';",
      "import { createSSRApp, h } from 'vue';",
      "import { CmButton, CmIcon } from '@codemonster-ru/ui-vue';",
      "import { VueIconify } from '@codemonster-ru/ui-vue/historical';",
      "import { CmAuthLayout, VfStack, useBreakpointValue } from '@codemonster-ru/ui-layouts';",
      "import { arrowLeft } from '@codemonster-ru/ui-icons';",
      "import { iconCatalog } from '@codemonster-ru/ui-icons/catalog';",
      "import { CmRuntime } from '@codemonster-ru/ui-runtime';",
      "import { cmLightThemePreset } from '@codemonster-ru/ui-tokens';",
      '',
      "const html = await renderToString(createSSRApp({ render: () => h(CmButton, null, () => 'SSR') }));",
      "assert(html.includes('cm-button') && html.includes('SSR'), 'Vue SSR output is incomplete.');",
      'const layout = await renderToString(createSSRApp({',
      '  setup() {',
      "    const title = useBreakpointValue({ base: 'Workspace', md: 'Account' });",
      "    return () => h(CmAuthLayout, { title: title.value }, () => h(VfStack, { as: 'article' }, () => 'Packed layout'));",
      '  },',
      '}));',
      "assert(layout.includes('cm-auth-layout') && layout.includes('<article') && layout.includes('Workspace'), 'Layout SSR exports are incomplete.');",
      "const icon = await renderToString(h(VueIconify, { icon: 'arrow-left', size: 16 }));",
      "assert(icon.includes('<svg') && icon.includes('--cm-icon-size:16px'), 'Historical icon export is incomplete.');",
      "assert(iconCatalog.arrowLeft.title === 'Arrow Left', 'Portable catalogue labels are incomplete.');",
      "assert(typeof new CmRuntime().start === 'function', 'Runtime import is not side-effect free.');",
      "assert(cmLightThemePreset.mode === 'light', 'Token runtime export is invalid.');",
      '',
      'const namespaces = {',
      "  vue: await import('@codemonster-ru/ui-vue'),",
      "  historical: await import('@codemonster-ru/ui-vue/historical'),",
      "  layouts: await import('@codemonster-ru/ui-layouts'),",
      '};',
      'const entries = [',
      ...['vue', 'layouts'].flatMap((adapter) =>
        historicalComponentEntries('@codemonster-ru/ui-' + adapter).map(
          ({ slug, moduleName, names, defaultName }) =>
            '  ' +
            JSON.stringify([
              '@codemonster-ru/ui-' + adapter + '/historical/' + slug,
              moduleName === 'historical' ? 'historical' : adapter,
              names.split(', '),
              defaultName ?? null,
            ]) +
            ',',
        ),
      ),
      '];',
      'for (const [path, namespace, names, defaultName] of entries) {',
      '  const entry = await import(path);',
      "  deepStrictEqual(Object.keys(entry).sort(), (defaultName ? [...names, 'default'] : names).sort(), path);",
      '  for (const name of names) strictEqual(entry[name], namespaces[namespace][name], path);',
      '  if (defaultName) strictEqual(entry.default, namespaces[namespace][defaultName], path);',
      '}',
      "await rejects(import('@codemonster-ru/ui-vue/historical/shared-styles'), { code: 'ERR_MODULE_NOT_FOUND' });",
      "console.log('[ui-packed-consumer] Node SSR and runtime imports passed.');",
      '',
      'function assert(condition, message) {',
      '  if (!condition) throw new Error(message);',
      '}',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'src/ssr.cjs'),
    [
      "const assert = require('node:assert/strict');",
      "const { renderToString } = require('@vue/server-renderer');",
      "const { h } = require('vue');",
      "const { CmButton } = require('@codemonster-ru/ui-vue');",
      "const { VueIconify, default: VueForgeCore } = require('@codemonster-ru/ui-vue/historical');",
      "const { CmAuthLayout } = require('@codemonster-ru/ui-layouts');",
      "const { VfButton } = require('@codemonster-ru/ui-vue/historical/button');",
      '',
      'async function verify() {',
      "  const html = await renderToString(h(CmAuthLayout, { title: 'From CommonJS' }, () =>",
      "    h(CmButton, null, () => h(VueIconify, { icon: 'moon' }))));",
      '  assert.match(html, /From CommonJS[\\s\\S]*cm-button[\\s\\S]*<svg/u);',
      "  assert.equal(CmButton, (await import('@codemonster-ru/ui-vue')).CmButton);",
      '  assert.equal(VfButton, CmButton);',
      "  assert.equal(VueIconify, (await import('@codemonster-ru/ui-vue/historical')).VueIconify);",
      "  assert.equal(VueForgeCore, (await import('@codemonster-ru/ui-vue/historical')).default);",
      "  assert.equal(CmAuthLayout, (await import('@codemonster-ru/ui-layouts')).CmAuthLayout);",
      "  console.log('[ui-packed-consumer] CommonJS SSR and shared export identity passed.');",
      '}',
      'void verify();',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'src/require.cts'),
    [
      "import { createSSRApp } from 'vue';",
      "import vueAdapter = require('@codemonster-ru/ui-vue');",
      "import historicalAdapter = require('@codemonster-ru/ui-vue/historical');",
      "import layoutsAdapter = require('@codemonster-ru/ui-layouts');",
      "import historicalButton = require('@codemonster-ru/ui-vue/historical/button');",
      '',
      "const options: historicalAdapter.VfVueForgeOptions = { defaultTheme: 'light' };",
      'createSSRApp({}).use(historicalAdapter.createVueForgeCore(), options);',
      '// @ts-expect-error Configure the plugin with app.use.',
      'historicalAdapter.createVueForgeCore(options);',
      '// @ts-expect-error The legacy engine is outside the current theme contract.',
      'const invalidTheme: historicalAdapter.VfVueForgeOptions = { theme: { preset: {} } };',
      '// @ts-expect-error Layout props remain typed through NodeNext.',
      'const invalidLayout: layoutsAdapter.CmAuthLayoutProps = { title: 42 };',
      'void [vueAdapter.CmButton, layoutsAdapter.CmAuthLayout, historicalButton.VfButton, invalidTheme, invalidLayout];',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'styled.html'),
    '<main id="app"></main><script type="module" src="/src/styled.ts"></script>\n',
  );
  writeFileSync(
    join(consumerDirectory, 'vite-styled.config.mjs'),
    "export default { build: { outDir: 'dist-styled', rollupOptions: { input: 'styled.html' } } };\n",
  );
  writeFileSync(
    join(consumerDirectory, 'src/styled.ts'),
    [
      "import { createApp, h } from 'vue';",
      "import { VfButton } from '@codemonster-ru/ui-vue/historical/button';",
      "import { VfDataTable } from '@codemonster-ru/ui-vue/historical/data-table';",
      "import Container, { VfContainer } from '@codemonster-ru/ui-layouts/historical/container';",
      "import type { VfNavMenuProps } from '@codemonster-ru/ui-vue/historical/nav-menu';",
      "import type { VfAdminLayoutProps } from '@codemonster-ru/ui-layouts/historical/admin-layout';",
      'const menu: Pick<VfNavMenuProps, "items"> = { items: [] };',
      'const layout: Pick<VfAdminLayoutProps, "sidebarCollapsed"> = { sidebarCollapsed: false };',
      'void [menu, layout];',
      "if (Container !== VfContainer) throw new Error('The historical Container default must match its named export.');",
      'createApp({ render: () => h(Container, null, () => [',
      "  h(VfButton, null, () => 'Styled without a manual import'),",
      "  h(VfDataTable, { columns: [{ key: 'name', header: 'Name' }], rows: [{ name: 'Ada' }] },",
      "    { 'expanded-row': () => 'Additional detail' }),",
      "]) }).mount('#app');",
      '',
    ].join('\n'),
  );

  const migrationAliases = run(
    process.execPath,
    [join(harnessRoot, 'scripts/migration/print-vueforge-component-aliases.mjs')],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  writeFileSync(join(consumerDirectory, 'vueforge-aliases.mjs'), migrationAliases);
  writeFileSync(
    join(consumerDirectory, 'vite-aliases.config.mjs'),
    "import alias from './vueforge-aliases.mjs';\n" +
      "export default { resolve: { alias }, build: { outDir: 'dist-aliases', rollupOptions: { input: 'aliases.html' } } };\n",
  );
  writeFileSync(
    join(consumerDirectory, 'aliases.html'),
    '<main id="app"></main><script type="module" src="/src/aliases.mjs"></script>\n',
  );
  writeFileSync(
    join(consumerDirectory, 'src/aliases.mjs'),
    [
      "import { createApp, h } from 'vue';",
      "import { VfButton } from '@codemonster-ru/vueforge-core/button';",
      "import { VfDataTable } from '@codemonster-ru/vueforge-core/data-table';",
      "import VfContainer from '@codemonster-ru/vueforge-layouts/container';",
      'export const render = () => h(VfContainer, null, () => [',
      "  h(VfButton, null, () => 'From an original VueForge import'),",
      "  h(VfDataTable, { columns: [{ key: 'name' }], rows: [{ name: 'Ada' }] }),",
      ']);',
      "if (!import.meta.env.SSR) createApp({ render }).mount('#app');",
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'src/aliases-ssr.mjs'),
    [
      "import { match } from 'node:assert/strict';",
      "import { renderToString } from '@vue/server-renderer';",
      "import { render } from '../dist-aliases-ssr/aliases.js';",
      'const html = await renderToString(render());',
      'for (const name of ["container", "button", "data-table"]) match(html, new RegExp("cm-" + name));',
      'match(html, /From an original VueForge import/u);',
      "console.log('[ui-packed-consumer] Original component imports passed Vite SSR.');",
      '',
    ].join('\n'),
  );
}

function writeMeasuredViteConfigs() {
  writeFileSync(
    join(consumerDirectory, 'vite-css-graph.mjs'),
    [
      "import { writeFileSync } from 'node:fs';",
      "import { relative, sep } from 'node:path';",
      'export default (outDir) => ({',
      "  name: 'record-packed-css-graph',",
      '  generateBundle() {',
      '    const paths = this.getWatchFiles()',
      "      .filter((path) => path.endsWith('.css'))",
      "      .map((path) => relative(process.cwd(), path).split(sep).join('/'))",
      '      .sort();',
      "    writeFileSync(outDir + '-css-inputs.json', JSON.stringify(paths));",
      '  },',
      '});',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'vite-measured.config.mjs'),
    [
      "import recordGraph from './vite-css-graph.mjs';",
      "export default { plugins: [recordGraph('dist')],",
      "  build: { target: 'modules', minify: 'esbuild', cssMinify: 'esbuild' } };",
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(consumerDirectory, 'vite-styled-measured.config.mjs'),
    [
      "import config from './vite-styled.config.mjs';",
      "import recordGraph from './vite-css-graph.mjs';",
      "export default { plugins: [recordGraph('dist-styled')],",
      "  build: { ...config.build, target: 'modules', minify: 'esbuild', cssMinify: 'esbuild' } };",
      '',
    ].join('\n'),
  );
}

function measurePackedCss(outDir, asset, sourceFiles) {
  const path = outDir + '/assets/' + asset;
  const fixture = [...sourceFiles, 'vite-css-graph.mjs'].map((file) => inputFile(consumerDirectory, file));
  const paths = readJson(join(consumerDirectory, outDir + '-css-inputs.json'));
  assert.ok(paths.length > 0, 'The Vite CSS input graph is empty for ' + outDir + '.');
  const contents = readFileSync(join(consumerDirectory, path));
  return {
    output: measureCssOutput(path, contents),
    fixture,
    fixtureSha256: fixtureDigest(fixture),
    inputs: paths.map((file) => inputFile(consumerDirectory, file)),
  };
}

try {
  mkdirSync(tarballDirectory);
  mkdirSync(consumerDirectory);
  mkdirSync(join(consumerDirectory, 'src'));
  const tarballs = new Map();
  const packageIntegrity = {};

  for (const workspace of workspaces) {
    const packed = packCodeMonsterUiWorkspace(workspace, tarballDirectory, {
      ...process.env,
      npm_config_cache: npmCacheDirectory,
    });
    console.log(`[ui-packed-consumer] Packed ${packed.filename}.`);
    tarballs.set(workspace.name, packed.path);
    packageIntegrity[workspace.name] = packed.integrity;
  }

  writeConsumer(tarballs);
  const version = managerVersion();
  console.log(`[ui-packed-consumer] Using ${manager} ${version}.`);
  install(version);
  const cssToolchain = cssReportPath ? readToolchain(consumerDirectory, { packed: true }) : null;
  if (cssReportPath) writeMeasuredViteConfigs();
  run(join(consumerDirectory, 'node_modules/.bin/tsc'), ['--noEmit']);
  run(join(consumerDirectory, 'node_modules/.bin/tsc'), [
    '--module',
    'NodeNext',
    '--strict',
    '--noEmit',
    'src/main.ts',
    'src/require.cts',
  ]);
  const vite = join(consumerDirectory, 'node_modules/.bin/vite');
  if (cssReportPath) {
    const options = { env: { NODE_ENV: 'production', TZ: 'UTC' } };
    run(vite, ['build', '--mode', 'production', '--config', 'vite-measured.config.mjs'], options);
    run(vite, ['build', '--mode', 'production', '--config', 'vite-styled-measured.config.mjs'], options);
  } else {
    run(vite, ['build']);
    run(vite, ['build', '--config', 'vite-styled.config.mjs']);
  }
  run(join(consumerDirectory, 'node_modules/.bin/vite'), ['build', '--config', 'vite-aliases.config.mjs']);
  run(join(consumerDirectory, 'node_modules/.bin/vite'), [
    'build',
    '--config',
    'vite-aliases.config.mjs',
    '--ssr',
    'src/aliases.mjs',
    '--outDir',
    'dist-aliases-ssr',
  ]);
  run(process.execPath, ['src/ssr.mjs']);
  run(process.execPath, ['src/ssr.cjs']);
  run(process.execPath, ['src/aliases-ssr.mjs']);

  const full = readSingleCssOutput(join(consumerDirectory, 'dist/assets'), 'Vite full consumer');
  const outputCss = full.contents.toString('utf8');
  assert.match(outputCss, /\.cm-button/u);
  assert.match(outputCss, /\.cm-stack/u);
  assert.match(outputCss, /\.cm-auth-layout/u);
  assert.match(outputCss, /\.cm-grid-cols-2/u);
  const styled = readSingleCssOutput(join(consumerDirectory, 'dist-styled/assets'), 'Historical browser imports');
  const historicalCss = styled.contents.toString('utf8');
  for (const selector of ['button', 'data-table', 'container', 'icon-button', 'icon', 'skeleton']) {
    assert.match(historicalCss, new RegExp('\\.cm-' + selector + '(?=[\\s{.,:>])', 'u'));
  }
  assert.equal([...historicalCss.matchAll(/--cm-font-size-md:/gu)].length, 1, 'Shared tokens must be bundled once.');
  assert.deepEqual(
    [...historicalCss.matchAll(/--cm-control-height-md:\s*([^;}\s]+)/gu)].map((match) => match[1]),
    ['2.25rem', '2.25rem'],
    'The bundled tokens must declare one base and one responsive medium control height.',
  );
  assert.match(
    historicalCss,
    /@media\s*\(max-width:\s*680px\),\s*\(any-pointer:\s*coarse\)\s*\{\s*:root\s*,\s*\[data-cm-theme=(?:light|'light'|"light")\]\s*\{\s*--cm-control-height-md:\s*2\.25rem;?\s*\}/u,
    'Narrow screens and devices with any coarse pointer must retain the approved medium control height.',
  );
  assert.doesNotMatch(historicalCss, /\.cm-command-palette/u);
  const aliasAssets = readdirSync(join(consumerDirectory, 'dist-aliases/assets'));
  const aliasCss = aliasAssets.filter((fileName) => fileName.endsWith('.css'));
  assert.equal(aliasCss.length, 1, 'Original component imports should also load one shared stylesheet.');
  const legacyImportCss = readFileSync(join(consumerDirectory, 'dist-aliases/assets', aliasCss[0]), 'utf8');
  assert.equal(legacyImportCss, historicalCss, 'Original and current component imports should emit identical styles.');
  for (const name of expectedNames) {
    const installedManifest = JSON.parse(readFileSync(join(consumerDirectory, 'node_modules', name, 'package.json')));
    assert.equal(installedManifest.name, name);
    for (const dependencies of [installedManifest.dependencies, installedManifest.optionalDependencies]) {
      for (const range of Object.values(dependencies ?? {})) {
        assert.ok(!String(range).startsWith('file:'), `${name} leaked a file dependency.`);
      }
    }
  }

  if (cssReportPath) {
    assert.match(outputCss, /--cm-font-size-md:/u);
    assert.match(outputCss, /\.cm-command-palette/u);
    writeJson(cssReportPath, {
      identity: repositoryIdentity(repositoryRoot),
      environment: executionProfile(version),
      harnessSha256: fileDigest(fileURLToPath(import.meta.url)),
      rootLockSha256: fileDigest(join(repositoryRoot, 'package-lock.json')),
      lockSha256: fileDigest(join(consumerDirectory, 'package-lock.json')),
      manifestSha256: fileDigest(join(consumerDirectory, 'package.json')),
      packageIntegrity,
      toolchain: cssToolchain,
      profiles: {
        'packed-full': measurePackedCss('dist', full.fileName, [
          'index.html',
          'src/main.ts',
          'vite-measured.config.mjs',
        ]),
        'packed-modular': measurePackedCss('dist-styled', styled.fileName, [
          'styled.html',
          'src/styled.ts',
          'vite-styled.config.mjs',
          'vite-styled-measured.config.mjs',
        ]),
      },
    });
  }
  console.log(`[ui-packed-consumer] OK: ${manager} consumed ${workspaces.length} CodeMonster UI tarballs.`);
} finally {
  if (keepTemporaryDirectory) {
    console.log(`[ui-packed-consumer] Kept temporary directory: ${temporaryDirectory}`);
  } else {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}
