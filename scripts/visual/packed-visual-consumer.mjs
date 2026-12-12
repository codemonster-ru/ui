import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { build as bundle } from 'esbuild';
import { build as buildBrowserFixture } from 'vite';
import { discoverCodeMonsterUiWorkspaces } from '../ci/code-monster-ui-workspaces.mjs';
import { packCodeMonsterUiWorkspace } from '../ci/pack-code-monster-ui-workspace.mjs';
import { collectDeclaredControllers, factoryNameFor } from '../contracts/controller-coverage.mjs';

const run = promisify(execFileCallback);
const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.woff2', 'font/woff2'],
]);

export async function serveVisualOutput(directory, html = () => null) {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const generated = await html(url);
      if (generated !== null) {
        response.writeHead(200, { 'Content-Type': contentTypes.get('.html') });
        response.end(generated);
        return;
      }
      const pathname = decodeURIComponent(url.pathname);
      const path = resolve(directory, `.${pathname}${pathname.endsWith('/') ? 'index.html' : ''}`);
      if (!path.startsWith(directory + sep)) {
        response.writeHead(404).end();
        return;
      }
      const body = await readFile(path);
      response.writeHead(200, { 'Content-Type': contentTypes.get(extname(path)) ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((onListen) => server.listen(0, '127.0.0.1', onListen));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((onClose) => server.close(onClose)),
  };
}

export async function preparePackedVisualConsumer(repository, temporary, cases) {
  const consumer = join(await realpath(temporary), 'consumer');
  const tarballs = join(temporary, 'tarballs');
  const visual = join(consumer, 'scripts/visual/cross-platform-fixture');
  await mkdir(tarballs, { recursive: true });
  await mkdir(visual, { recursive: true });
  const artifacts = discoverCodeMonsterUiWorkspaces(join(repository, 'packages')).map((workspace) => ({
    ...packCodeMonsterUiWorkspace(workspace, tarballs),
    workspace: dirname(workspace.manifestPath),
  }));
  const { packages } = JSON.parse(await readFile(join(repository, 'package-lock.json'), 'utf8'));
  await writeFile(
    join(consumer, 'package.json'),
    JSON.stringify(
      {
        name: 'codemonster-ui-parity-consumer',
        private: true,
        type: 'module',
        dependencies: {
          ...Object.fromEntries(
            artifacts.map(({ name, path }) => [name, `file:${relative(consumer, path).split(sep).join('/')}`]),
          ),
          vue: packages['node_modules/vue'].version,
        },
      },
      null,
      2,
    ) + '\n',
  );
  const install = await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: consumer });
  process.stdout.write(install.stdout);

  const lockPath = join(consumer, 'package-lock.json');
  const lock = JSON.parse(await readFile(lockPath, 'utf8'));
  const shippedNames = new Set(artifacts.map(({ name }) => name));
  for (const key of Object.keys(lock.packages)) {
    const name = key.split('node_modules/').at(-1);
    if (shippedNames.has(name)) assert.equal(key, `node_modules/${name}`, `Unexpected nested UI install: ${key}`);
  }
  for (const artifact of artifacts) {
    const packageDirectory = join(consumer, 'node_modules', artifact.name);
    const lockEntry = lock.packages[`node_modules/${artifact.name}`];
    assert.equal(
      await realpath(packageDirectory),
      packageDirectory,
      `${artifact.name} must be installed, never linked`,
    );
    assert.equal(lockEntry.integrity, artifact.integrity, `${artifact.name} must resolve from its local npm pack`);
    assert.equal(lockEntry.version, artifact.version);
    const browserFiles = artifact.files.filter(({ path }) => path.startsWith('dist/'));
    // Showcase builds resolve the workspace output. Verify that those same browser inputs
    // were delivered through npm pack before comparing them with the isolated installation.
    for (const { path } of browserFiles) {
      const [workspaceFile, installedFile] = await Promise.all([
        readFile(join(artifact.workspace, path)),
        readFile(join(packageDirectory, path)),
      ]);
      assert(
        workspaceFile.equals(installedFile),
        `${artifact.name}/${path}: installed bytes differ from Showcase build input`,
      );
    }
    artifact.verifiedDistFiles = browserFiles.length;
    artifact.sha256 = createHash('sha256')
      .update(await readFile(artifact.path))
      .digest('hex');
  }

  for (const file of [
    'main.ts',
    'behavior.ts',
    'fixture.css',
    'index.html',
    'public-styles.ts',
    'confirm.html',
    'confirm.ts',
    'historical.html',
    'historical.ts',
  ]) {
    await cp(join(repository, 'scripts/visual/cross-platform-fixture', file), join(visual, file));
  }
  // The regular fixture imports only contracts and package entries. Rewrite neither its imports nor
  // the case data. The isolated copy shares the same relative layout, with its own node_modules.
  const copiedContracts = join(consumer, 'contracts');
  await mkdir(copiedContracts);
  await cp(
    join(repository, 'contracts/cross-platform-visual-baselines.json'),
    join(copiedContracts, 'cross-platform-visual-baselines.json'),
  );
  for (const { inputPath } of cases) {
    const absolutePath = resolve(inputPath);
    const contract = relative(join(repository, 'contracts'), absolutePath);
    assert(!contract.startsWith('..') && !isAbsolute(contract), `Unexpected fixture path: ${absolutePath}`);
    const target = join(copiedContracts, contract);
    await mkdir(dirname(target), { recursive: true });
    await cp(absolutePath, target);
  }

  const declared = [...collectDeclaredControllers(cases.map(({ canonicalHtml }) => canonicalHtml))].sort();
  const runtimeEntry = join(consumer, 'runtime.mjs');
  await writeFile(
    runtimeEntry,
    [
      `import { CmRuntime, ${declared.map(factoryNameFor).join(', ')} } from '@codemonster-ru/ui-runtime';`,
      'export function createRuntime() {',
      '  return new CmRuntime()',
      ...declared.map((name) => `    .register('${name}', ${factoryNameFor(name)})`),
      '  ;',
      '}',
    ].join('\n'),
  );

  const outDir = join(consumer, 'dist');
  const files = new Map(cases.map(({ id, canonicalHtml }) => [id, canonicalHtml]));
  await buildBrowserFixture({
    configFile: false,
    root: visual,
    build: {
      outDir,
      emptyOutDir: true,
      target: 'esnext',
      rollupOptions: { input: ['index', 'confirm', 'historical'].map((entry) => join(visual, entry + '.html')) },
    },
    logLevel: 'error',
    plugins: [
      {
        name: 'packed-visual-consumer-boundary',
        generateBundle() {
          for (const id of this.getModuleIds()) {
            if (isAbsolute(id) && !id.startsWith(consumer + sep)) {
              throw new Error(`Packed visual consumer imported a file outside its installation: ${id}`);
            }
          }
        },
      },
    ],
  });
  await mkdir(join(outDir, '__visual'));
  await bundle({
    entryPoints: [runtimeEntry],
    outfile: join(outDir, '__visual/vanilla-runtime.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
  });
  await cp(join(repository, 'contracts/avatar/fixture.png'), join(outDir, 'avatar.png'));
  for (const name of ['tokens', 'css']) {
    await cp(join(consumer, 'node_modules', '@codemonster-ru', `ui-${name}`, 'dist'), join(outDir, 'linked', name), {
      recursive: true,
    });
  }
  const cssManifest = JSON.parse(
    await readFile(join(consumer, 'node_modules', '@codemonster-ru/ui-css/package.json'), 'utf8'),
  );
  const buttonCss = cssManifest.exports['./button.css'];
  assert(buttonCss.startsWith('./dist/'), 'Single-component CSS must use the installed public Button export');
  const componentLink = `/linked/css/${buttonCss.slice('./dist/'.length)}`;
  const iconManifest = join(consumer, 'icon-catalog.mjs');
  await writeFile(iconManifest, "export { iconNames } from '@codemonster-ru/ui-icons/catalog';\n");
  const { iconNames } = await import(pathToFileURL(iconManifest));
  await writeFile(join(outDir, 'linked/icons.json'), JSON.stringify([...iconNames].sort()));
  const template = await readFile(join(outDir, 'index.html'), 'utf8');
  const service = await serveVisualOutput(outDir, (url) => {
    if (url.pathname === '/linked.html' || url.pathname === '/component.html') {
      const mode = url.pathname === '/linked.html' ? 'linked' : 'component';
      const css = mode === 'linked' ? ['/linked/css/fonts.css', '/linked/css/styles.css'] : [componentLink];
      return `<!doctype html><html lang="en" data-cm-theme="light"><head><meta charset="utf-8">
        <title>Public stylesheets via link</title>
        <link rel="stylesheet" href="/linked/tokens/tokens.css">
        ${css.map((path) => `<link rel="stylesheet" href="${path}">`).join('')}</head>
        <body><main id="${mode}" data-fixture-ready>${files.get('button-default')}${files.get('container-default')}</main></body></html>`;
    }
    if (url.pathname !== '/' || url.searchParams.get('platform') !== 'vanilla') return null;
    const canonicalHtml = files.get(url.searchParams.get('case'));
    if (!canonicalHtml) return null;
    return template
      .replace(
        '<html lang="en">',
        `<html lang="en" dir="${url.searchParams.get('dir') === 'rtl' ? 'rtl' : 'ltr'}" data-cm-theme="${url.searchParams.get('theme') === 'dark' ? 'dark' : 'light'}">`,
      )
      .replace('</main>', () => `${canonicalHtml}</main>`);
  });
  return {
    ...service,
    installation: consumer,
    artifacts: artifacts.map(({ name, version, filename, integrity, sha256, verifiedDistFiles }) => ({
      name,
      version,
      filename,
      integrity,
      sha256,
      verifiedDistFiles,
    })),
    lock,
  };
}
