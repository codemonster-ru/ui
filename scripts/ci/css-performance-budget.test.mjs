import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  assertMeasurementIdentity,
  baselineFromMeasurement,
  compareCssPerformance,
  initialAnchor,
  listCssControlChanges,
  policyPath,
  profileNames,
  trustedCssPolicy,
} from './css-performance-budget.mjs';
import {
  fixtureDigest,
  git,
  measureCssDistribution,
  measureCssOutput,
  method,
  readSingleCssOutput,
  repositoryIdentity,
  sha256,
} from './css-performance-measurement.mjs';
import { assertCssBuildPostcss } from './css-performance-toolchain.mjs';

const digest = 'a'.repeat(64);
const rootLock = '{}\n';
const cssFile = { path: 'styles.css', rawBytes: 300, gzipBytes: 150, sha256: digest };
const tool = { version: '1.0.0', path: 'node_modules/tool', integrity: 'sha512-fixture' };
const environment = {
  platform: 'linux',
  arch: 'x64',
  os: 'ubuntu',
  osVersion: '24.04',
  node: '24.19.0',
  nodeSha256: 'bc17c508ffeed0ec622934f9b7fa72f8e78da65350e63c3eceb56fa688aa5e12',
  npm: '11.17.0',
  zlib: '1.3.2.1-motley-3246f1b',
  sharedZlib: false,
  gzipLevel: 6,
};

function measure({ commit = initialAnchor, tree = 'b'.repeat(40), ...gzip } = {}) {
  const fixture = ['import the same CSS'];
  return {
    method,
    identity: { commit, tree, clean: true },
    environment: { ...environment },
    rootLockSha256: sha256(rootLock),
    rootToolchain: { tool: { ...tool } },
    packed: { toolchain: { tool: { ...tool } }, manifestSha256: digest, lockSha256: digest },
    profiles: Object.fromEntries(
      profileNames.map((name) => [
        name,
        {
          fixture,
          fixtureSha256: fixtureDigest(fixture),
          output: {
            path: 'bundle.css',
            rawBytes: 4000,
            gzipBytes: gzip[name] ?? 1009,
            sha256: digest,
            gzipSha256: digest,
          },
          inputs: [{ ...cssFile }],
        },
      ]),
    ),
    distribution: { cssFiles: 1, rawBytes: 300, gzipBytes: 150, files: [{ ...cssFile }] },
  };
}

test('floors each initial 10% allowance and accepts equality at the limit', () => {
  const base = measure();
  const baseline = baselineFromMeasurement(base);
  assert.equal(baseline.profiles['full-esbuild'].allowanceGzipBytes, 100);
  const limit = compareCssPerformance(baseline, base, measure({ 'full-esbuild': 1109 }));
  assert.deepEqual(limit.errors, []);
  assert.equal(limit.profiles['full-esbuild'].limitGzipBytes, 1109);
  assert.equal(limit.profiles['full-esbuild'].remainingGzipBytes, 0);
});

test('PRs consume the approved allowance across updates to the target revision', () => {
  const anchor = measure();
  const baseline = baselineFromMeasurement(anchor);
  const target = measure({ commit: 'c'.repeat(40), 'full-esbuild': 1104 });
  const first = compareCssPerformance(baseline, target, measure({ 'full-esbuild': 1109 }));
  assert.deepEqual(first.errors, []);
  assert.equal(first.profiles['full-esbuild'].againstTarget.gzipBytes, 5);
  assert.equal(first.profiles['full-esbuild'].usedGzipBytes, 100);
  const nextTarget = measure({ commit: 'd'.repeat(40), 'full-esbuild': 1109 });
  const next = compareCssPerformance(baseline, nextTarget, measure({ 'full-esbuild': 1110 }));
  assert.equal(next.profiles['full-esbuild'].againstTarget.gzipBytes, 1);
  assert.equal(next.profiles['full-esbuild'].cumulative.gzipBytes, 101);
  assert.equal(next.profiles['full-esbuild'].remainingGzipBytes, -1);
  assert.match(next.errors[0], /full-esbuild exceeded the gzip limit by 1 B/u);
  assert.throws(
    () => compareCssPerformance(baselineFromMeasurement(nextTarget), nextTarget, nextTarget),
    /accepted CSS baseline commit differs/u,
  );
});

test('a modular profile can fail while both full profiles shrink', () => {
  const base = measure();
  const candidate = measure({ 'packed-modular': 1110, 'full-esbuild': 800, 'packed-full': 750 });
  const result = compareCssPerformance(baselineFromMeasurement(base), base, candidate);
  assert.deepEqual(result.errors, ['packed-modular exceeded the gzip limit by 1 B.']);
});

test('rejects missing profiles, empty CSS and ineligible measurement environments', (context) => {
  const base = measure();
  const baseline = baselineFromMeasurement(base);
  const missing = measure();
  delete missing.profiles['packed-full'];
  assert.throws(() => compareCssPerformance(baseline, base, missing), /output profiles differ/u);
  const empty = measure();
  empty.profiles['packed-full'].output.rawBytes = 0;
  assert.throws(() => compareCssPerformance(baseline, base, empty), /positive byte count/u);
  const otherZlib = measure();
  otherZlib.environment.zlib = '1.2.12';
  assert.throws(() => compareCssPerformance(baseline, base, otherZlib), /canonical zlib/u);

  const directory = mkdtempSync(join(tmpdir(), 'codemonster-ui-css-output-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  assert.throws(() => readSingleCssOutput(directory, 'fixture'), /exactly one stylesheet/u);
  writeFileSync(join(directory, 'empty.css'), '\n ');
  assert.throws(() => readSingleCssOutput(directory, 'fixture'), /nonempty CSS/u);
  writeFileSync(join(directory, 'other.css'), '.test{}');
  assert.throws(() => readSingleCssOutput(directory, 'fixture'), /exactly one stylesheet/u);
});

test('requires comparable tool and fixture receipts and tolerates unrelated lockfile changes', () => {
  const base = measure();
  const baseline = baselineFromMeasurement(base);
  const candidate = measure();
  candidate.rootLockSha256 = 'f'.repeat(64);
  candidate.packed.lockSha256 = 'f'.repeat(64);
  assert.deepEqual(compareCssPerformance(baseline, base, candidate).errors, []);

  candidate.packed.toolchain.tool.integrity = 'sha512-other';
  assert.throws(() => compareCssPerformance(baseline, base, candidate), /candidate CSS measurement method or inputs/u);
  candidate.packed.toolchain.tool.integrity = tool.integrity;
  candidate.profiles['packed-full'].fixture = ['changed import'];
  candidate.profiles['packed-full'].fixtureSha256 = fixtureDigest(candidate.profiles['packed-full'].fixture);
  assert.throws(() => compareCssPerformance(baseline, base, candidate), /candidate CSS measurement method or inputs/u);
  candidate.method = 'another method';
  assert.throws(() => compareCssPerformance(baseline, base, candidate), /Unexpected CSS measurement method/u);
});

test('rejects a workspace-local PostCSS installation even when its manifest version matches', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'codemonster-ui-css-toolchain-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const rootManifest = join(directory, 'node_modules/postcss/package.json');
  const workspaceManifest = join(directory, 'packages/css/node_modules/postcss/package.json');
  for (const manifest of [rootManifest, workspaceManifest]) {
    mkdirSync(dirname(manifest), { recursive: true });
    writeFileSync(manifest, JSON.stringify({ name: 'postcss', version: '8.5.32' }));
  }
  const verified = realpathSync(rootManifest);
  assert.throws(() => assertCssBuildPostcss(directory, verified), {
    actual: realpathSync(workspaceManifest),
    expected: verified,
    message: /same lockfile-verified PostCSS installation/u,
  });
});

test('reports file changes and independent raw and gzip distribution deltas', () => {
  const base = measure();
  const candidate = measure();
  candidate.distribution = {
    cssFiles: 1,
    rawBytes: 400,
    gzipBytes: 149,
    files: [{ ...cssFile, path: 'replacement.css', rawBytes: 400, gzipBytes: 149 }],
  };
  const { distribution } = compareCssPerformance(baselineFromMeasurement(base), base, candidate);
  assert.deepEqual(distribution.againstTarget, { rawBytes: 100, gzipBytes: -1 });
  assert.deepEqual(distribution.addedFiles, ['replacement.css']);
  assert.deepEqual(distribution.removedFiles, ['styles.css']);
  assert.equal(distribution.largestChanges.rawBytes[0].path, 'replacement.css');
  assert.equal(distribution.largestChanges.gzipBytes[0].path, 'styles.css');
});

test('measures proposal distribution details without changing the legacy package budget check', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'codemonster-ui-css-distribution-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const first = join(directory, 'dist/components/a.css');
  const second = join(directory, 'dist/foundation.css');
  mkdirSync(dirname(first), { recursive: true });
  writeFileSync(first, '.a{}');
  writeFileSync(second, '.foundation{}');

  const measurement = measureCssDistribution(directory);
  assert.equal(measurement.cssFiles, 2);
  assert.equal(measurement.rawBytes, 17);
  assert.deepEqual(
    measurement.files.map(({ path }) => path),
    ['components/a.css', 'foundation.css'],
  );
  assert.equal(
    measurement.gzipBytes,
    measurement.files.reduce((sum, file) => sum + file.gzipBytes, 0),
  );
  assert.ok(measurement.files.every(({ sha256 }) => /^[0-9a-f]{64}$/u.test(sha256)));
});

test('the explicit gzip level produces the default output with the active compressor', () => {
  const css = Buffer.from('.test{display:grid}'.repeat(150));
  const measured = measureCssOutput('test.css', css);
  assert.equal(measured.gzipBytes, gzipSync(css).length);
  assert.equal(measured.gzipSha256, sha256(gzipSync(css)));
});

test('reads allowances only from the exact committed target and binds reports to tree and lock', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'codemonster-ui-css-policy-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  git(directory, 'init', '--quiet');
  const commit = () => {
    git(directory, 'add', '.');
    git(
      directory,
      '-c',
      'user.name=CSS test',
      '-c',
      'user.email=css@example.invalid',
      '-c',
      'core.hooksPath=' + join(directory, 'no-hooks'),
      'commit',
      '--quiet',
      '-m',
      'fixture',
    );
    return repositoryIdentity(directory);
  };
  writeFileSync(join(directory, 'package-lock.json'), rootLock);
  const missingPolicy = commit();
  assert.throws(() => trustedCssPolicy(directory, missingPolicy.commit), /missing the approved CSS policy/u);

  const path = join(directory, policyPath);
  mkdirSync(dirname(path), { recursive: true });
  const approved = baselineFromMeasurement(measure());
  approved.profiles['full-esbuild'].allowanceGzipBytes = 101;
  writeFileSync(path, JSON.stringify(approved));
  const accepted = commit();
  const changed = structuredClone(approved);
  changed.profiles['packed-modular'].allowanceGzipBytes = 2000;
  writeFileSync(path, JSON.stringify(changed));
  const buildControl = 'scripts/build/historical-component-entries.mjs';
  mkdirSync(dirname(join(directory, buildControl)), { recursive: true });
  writeFileSync(join(directory, buildControl), '// changed\n');
  const candidate = commit();

  assert.throws(
    () => trustedCssPolicy(directory, missingPolicy.commit),
    /missing the approved CSS policy/u,
    'A candidate-added policy is not trusted before it is present in the target revision.',
  );
  const { baseline, source } = trustedCssPolicy(directory, accepted.commit);
  assert.deepEqual(baseline, approved);
  assert.equal(source, accepted.commit + ':' + policyPath);
  assert.deepEqual(listCssControlChanges(directory, accepted.commit, candidate.commit), [buildControl, policyPath]);
  const result = compareCssPerformance(baseline, measure(), measure({ 'full-esbuild': 1110, 'packed-modular': 1110 }));
  assert.deepEqual(result.errors, ['packed-modular exceeded the gzip limit by 1 B.']);
  assert.equal(result.profiles['full-esbuild'].remainingGzipBytes, 0);

  const receipt = measure(candidate);
  assert.doesNotThrow(() => assertMeasurementIdentity(directory, receipt, candidate.commit));
  assert.throws(() => assertMeasurementIdentity(directory, receipt, accepted.commit), /measurement is stale/u);
  assert.throws(
    () => assertMeasurementIdentity(directory, measure({ ...candidate, tree: 'b'.repeat(40) }), candidate.commit),
    /different tree/u,
  );
  receipt.rootLockSha256 = digest;
  assert.throws(() => assertMeasurementIdentity(directory, receipt, candidate.commit), /different root package lock/u);
});
