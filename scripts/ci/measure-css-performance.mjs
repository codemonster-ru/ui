import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { measureCodeMonsterUiPackage } from './code-monster-ui-package-budgets.mjs';
import {
  executionProfile,
  fileDigest,
  fixtureDigest,
  harnessReceipt,
  inputFile,
  measureCssOutput,
  method,
  readJson,
  repositoryIdentity,
  writeJson,
} from './css-performance-measurement.mjs';
import { readToolchain } from './css-performance-toolchain.mjs';

const harness = resolve(import.meta.dirname, '../..');
const packedScript = 'scripts/ci/check-code-monster-ui-packed-consumer.mjs';
const packedCheck = join(harness, packedScript);
const { values: args } = parseArgs({
  options: {
    repository: { type: 'string', default: harness },
    output: { type: 'string' },
    'packed-report': { type: 'string' },
  },
});
assert.ok(args.output, 'Use --output to specify the CSS measurement JSON path.');
const repository = resolve(args.repository);
const identity = repositoryIdentity(repository);
const rootLockSha256 = fileDigest(join(repository, 'package-lock.json'));

async function measureEsbuildCss() {
  const require = createRequire(join(repository, 'package.json'));
  const { build } = require('esbuild');
  const fixture = {
    contents: [
      '@import "@codemonster-ru/ui-tokens/tokens.css";',
      '@import "@codemonster-ru/ui-css/styles.css";',
      '',
    ].join('\n'),
    sourcefile: 'full-css-entry.css',
    loader: 'css',
    options: { bundle: true, minify: true, platform: 'browser', target: 'esnext', outfile: 'full.css' },
  };
  const { metafile, outputFiles, warnings } = await build({
    ...fixture.options,
    absWorkingDir: repository,
    stdin: {
      contents: fixture.contents,
      loader: fixture.loader,
      resolveDir: repository,
      sourcefile: fixture.sourcefile,
    },
    logLevel: 'silent',
    metafile: true,
    write: false,
  });

  assert.equal(warnings.length, 0, 'The full esbuild CSS profile must build without warnings.');
  assert.equal(outputFiles.length, 1, 'The full esbuild CSS profile must emit one stylesheet.');
  const [output] = outputFiles;
  const css = Buffer.from(output.contents);
  for (const marker of ['--cm-font-size-md:', '.cm-button', '.cm-auth-layout', '.cm-command-palette']) {
    assert.ok(output.text.includes(marker), 'The full esbuild CSS profile must contain ' + marker + '.');
  }
  assert.doesNotMatch(output.text, /@import\b/u, 'The full esbuild CSS profile must inline its public imports.');
  const [{ inputs: contributions }] = Object.values(metafile.outputs);
  return {
    output: measureCssOutput(fixture.options.outfile, css),
    fixture,
    fixtureSha256: fixtureDigest(fixture),
    inputs: Object.keys(metafile.inputs)
      .filter((path) => path !== fixture.sourcefile)
      .sort()
      .map((path) => ({ ...inputFile(repository, path), bytesInOutput: contributions[path]?.bytesInOutput ?? 0 })),
  };
}

function readPackedMeasurement() {
  if (args['packed-report']) return readJson(resolve(args['packed-report']));

  const temporary = mkdtempSync(join(tmpdir(), 'codemonster-ui-css-measurement-'));
  const output = join(temporary, 'packed.json');
  try {
    execFileSync(process.execPath, [packedCheck, '--manager=npm', '--repository=' + repository], {
      cwd: repository,
      env: { ...process.env, CSS_PERFORMANCE_PACKED_REPORT: output, TZ: 'UTC', LC_ALL: 'C' },
      stdio: 'inherit',
    });
    return readJson(output);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

const rootToolchain = readToolchain(repository);
const esbuildProfile = await measureEsbuildCss();
const packed = readPackedMeasurement();
assert.deepEqual(packed.identity, identity, 'The npm packed measurement belongs to a different checkout.');
assert.equal(packed.rootLockSha256, rootLockSha256, 'The npm packed measurement used a different root lockfile.');
assert.equal(packed.harnessSha256, fileDigest(packedCheck), 'The npm packed measurement used a different harness.');
const environment = executionProfile(packed.environment.npm);
assert.deepEqual(packed.environment, environment, 'The npm packed measurement used a different execution profile.');

const distribution = measureCodeMonsterUiPackage(join(repository, 'packages/css'), { includeCssArtifacts: true });
assert.ok(distribution.cssFiles && distribution.cssRaw, 'The ui-css distribution is missing or empty.');

const report = {
  method,
  identity,
  environment,
  rootLockSha256,
  rootToolchain,
  harness: harnessReceipt(harness, [
    'scripts/ci/measure-css-performance.mjs',
    'scripts/ci/css-performance-measurement.mjs',
    'scripts/ci/css-performance-toolchain.mjs',
    'scripts/ci/code-monster-ui-package-budgets.mjs',
    packedScript,
    'scripts/ci/pack-code-monster-ui-workspace.mjs',
    'scripts/ci/code-monster-ui-workspaces.mjs',
    'scripts/ci/code-monster-ui-package-catalog.mjs',
    'scripts/build/historical-component-entries.mjs',
    'scripts/migration/print-vueforge-component-aliases.mjs',
  ]),
  packed: {
    lockSha256: packed.lockSha256,
    manifestSha256: packed.manifestSha256,
    packageIntegrity: packed.packageIntegrity,
    toolchain: packed.toolchain,
  },
  profiles: { 'full-esbuild': esbuildProfile, ...packed.profiles },
  distribution: {
    cssFiles: distribution.cssFiles,
    rawBytes: distribution.cssRaw,
    gzipBytes: distribution.cssGzip,
    files: distribution.cssArtifacts,
  },
};

assert.deepEqual(repositoryIdentity(repository), identity, 'The measured checkout changed during the CSS build.');
writeJson(resolve(args.output), report);
for (const [name, { output }] of Object.entries(report.profiles)) {
  console.log('[css-performance] ' + name + ': ' + output.rawBytes + ' B raw, ' + output.gzipBytes + ' B gzip.');
}
console.log(
  '[css-performance] ui-css distribution: ' +
    report.distribution.rawBytes +
    ' B raw, ' +
    report.distribution.gzipBytes +
    ' B gzip in ' +
    report.distribution.cssFiles +
    ' files.',
);
