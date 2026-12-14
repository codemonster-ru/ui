import assert from 'node:assert/strict';
import {
  fixtureDigest,
  git,
  gitFile,
  gitSha,
  gzipLevel,
  method,
  sha256,
  sha256Digest,
} from './css-performance-measurement.mjs';
import { toolchainFingerprint } from './css-performance-toolchain.mjs';

export const policyPath = 'scripts/ci/css-performance-baseline.json';
export const initialAnchor = 'f60ae5f2d1e1c61bc16dccaddf6d423619543170';
export const profileNames = ['full-esbuild', 'packed-full', 'packed-modular'];

const controls = [
  '.github/workflows/ci.yml',
  'package.json',
  policyPath,
  'scripts/build/historical-component-entries.mjs',
  'scripts/ci/check-code-monster-ui-css-packed-consumer.mjs',
  'scripts/ci/check-code-monster-ui-package-budgets.mjs',
  'scripts/ci/check-code-monster-ui-packed-consumer.mjs',
  'scripts/ci/check-consumer-tree-shaking.mjs',
  'scripts/ci/check-css-performance-budget.mjs',
  'scripts/ci/code-monster-ui-package-budgets.mjs',
  'scripts/ci/code-monster-ui-package-catalog.mjs',
  'scripts/ci/code-monster-ui-package-metadata.mjs',
  'scripts/ci/code-monster-ui-workspaces.mjs',
  'scripts/ci/css-performance-budget.mjs',
  'scripts/ci/css-performance-budget.test.mjs',
  'scripts/ci/css-performance-measurement.mjs',
  'scripts/ci/css-performance-toolchain.mjs',
  'scripts/ci/measure-css-performance.mjs',
  'scripts/ci/pack-code-monster-ui-workspace.mjs',
  'scripts/ci/run-packed-consumer-managers.mjs',
  'scripts/migration/print-vueforge-component-aliases.mjs',
];
// SHA-256 of bin/node from the official Node.js v24.19.0 Linux x64 release archive.
const canonicalEnvironment = {
  platform: 'linux',
  arch: 'x64',
  os: 'ubuntu',
  osVersion: '24.04',
  node: '24.19.0',
  nodeSha256: 'bc17c508ffeed0ec622934f9b7fa72f8e78da65350e63c3eceb56fa688aa5e12',
  npm: '11.17.0',
  zlib: '1.3.2.1-motley-3246f1b',
  sharedZlib: false,
  gzipLevel,
};

export function assertCanonicalEnvironment(environment) {
  for (const [key, value] of Object.entries(canonicalEnvironment)) {
    assert.equal(environment[key], value, 'CSS measurement requires canonical ' + key + '.');
  }
}

function positiveBytes(value, field) {
  assert.ok(Number.isSafeInteger(value) && value > 0, field + ' must be a positive byte count.');
}

function assertOutput(output, name) {
  positiveBytes(output?.rawBytes, name + ' raw size');
  positiveBytes(output?.gzipBytes, name + ' gzip size');
  assert.match(output.sha256, sha256Digest, name + ' requires the CSS SHA-256.');
  assert.match(output.gzipSha256, sha256Digest, name + ' requires the gzip SHA-256.');
  assert.match(output.path, /\.css$/u, name + ' requires the CSS output path.');
}

function exactProfiles(profiles) {
  assert.deepEqual(Object.keys(profiles ?? {}).sort(), [...profileNames].sort(), 'The CSS output profiles differ.');
  for (const name of profileNames) {
    assertOutput(profiles[name].output, name);
    assert.match(profiles[name].fixtureSha256, sha256Digest, name + ' requires the fixture SHA-256.');
  }
}

function comparableParts(measurement) {
  return {
    method: measurement.method,
    environment: measurement.environment,
    toolchain: {
      root: toolchainFingerprint(measurement.rootToolchain),
      packed: toolchainFingerprint(measurement.packed.toolchain),
    },
    fixtures: Object.fromEntries(profileNames.map((name) => [name, measurement.profiles[name].fixtureSha256])),
  };
}

function storedComparableParts(baseline) {
  return {
    method: baseline.method,
    environment: baseline.environment,
    toolchain: baseline.toolchain,
    fixtures: Object.fromEntries(profileNames.map((name) => [name, baseline.profiles[name].fixtureSha256])),
  };
}

function assertDistribution(distribution) {
  positiveBytes(distribution?.rawBytes, 'ui-css distribution raw size');
  positiveBytes(distribution?.gzipBytes, 'ui-css distribution gzip size');
  positiveBytes(distribution?.cssFiles, 'ui-css distribution file count');
}

function assertMeasurement(measurement) {
  assert.equal(measurement.method, method, 'Unexpected CSS measurement method.');
  assertCanonicalEnvironment(measurement.environment);
  assert.match(measurement.identity.commit, gitSha);
  assert.match(measurement.identity.tree, gitSha);
  assert.equal(measurement.identity.clean, true, 'CSS enforcement requires a clean measurement tree.');
  assert.match(measurement.rootLockSha256, sha256Digest);
  assert.match(measurement.packed.lockSha256, sha256Digest);
  assert.match(measurement.packed.manifestSha256, sha256Digest);
  exactProfiles(measurement.profiles);
  for (const name of profileNames) {
    const profile = measurement.profiles[name];
    assert.equal(fixtureDigest(profile.fixture), profile.fixtureSha256, name + ' fixture receipt differs.');
    assert.ok(profile.inputs.length > 0, name + ' has an empty CSS input graph.');
  }
  assertDistribution(measurement.distribution);
  assert.equal(
    measurement.distribution.files.length,
    measurement.distribution.cssFiles,
    'The ui-css file list is incomplete.',
  );
}

export function baselineFromMeasurement(measurement) {
  assertMeasurement(measurement);
  const { distribution, environment, identity, packed, profiles, rootLockSha256 } = measurement;
  return {
    method: measurement.method,
    anchor: { commit: identity.commit, tree: identity.tree },
    environment,
    rootLockSha256,
    packedLockSha256: packed.lockSha256,
    packedManifestSha256: packed.manifestSha256,
    toolchain: comparableParts(measurement).toolchain,
    profiles: Object.fromEntries(
      profileNames.map((name) => {
        const { output, fixtureSha256 } = profiles[name];
        return [name, { output, fixtureSha256, allowanceGzipBytes: Math.floor(output.gzipBytes / 10) }];
      }),
    ),
    distribution: {
      cssFiles: distribution.cssFiles,
      rawBytes: distribution.rawBytes,
      gzipBytes: distribution.gzipBytes,
      filesSha256: fixtureDigest(distribution.files),
    },
  };
}

export function trustedCssPolicy(repository, baseSha, baseMeasurement, candidateSha) {
  assert.match(baseSha, gitSha, 'CSS policy requires a full target commit SHA.');
  if (git(repository, 'ls-tree', baseSha, '--', policyPath)) {
    const baseline = JSON.parse(git(repository, 'show', baseSha + ':' + policyPath));
    return { baseline, source: baseSha + ':' + policyPath };
  }

  assert.equal(baseSha, initialAnchor, 'The exact target commit is missing the approved CSS policy.');
  assert.match(candidateSha, gitSha, 'CSS policy adoption requires a full candidate commit SHA.');
  const baseline = JSON.parse(git(repository, 'show', candidateSha + ':' + policyPath));
  assert.deepEqual(
    baseline,
    baselineFromMeasurement(baseMeasurement),
    'Initial CSS policy must match the reproducible measurement of the approved anchor.',
  );
  assert.equal(baseline.anchor.commit, initialAnchor, 'Initial CSS policy requires the approved anchor.');
  return { baseline, source: 'initial adoption from ' + initialAnchor };
}

export function listCssControlChanges(repository, base, candidate) {
  return git(repository, 'diff', '--name-only', base, candidate, '--', ...controls)
    .split('\n')
    .filter(Boolean);
}

export function assertMeasurementIdentity(repository, measurement, commit) {
  assert.match(commit, gitSha, 'CSS measurement requires a full commit SHA.');
  assert.equal(measurement.identity.commit, commit, 'The CSS measurement is stale for commit ' + commit + '.');
  assert.equal(
    measurement.identity.tree,
    git(repository, 'rev-parse', '--verify', commit + '^{tree}'),
    'The CSS measurement used a different tree for ' + commit + '.',
  );
  assert.equal(
    measurement.rootLockSha256,
    sha256(gitFile(repository, commit, 'package-lock.json')),
    'The CSS measurement used a different root package lock for ' + commit + '.',
  );
}

function sizeDelta(measurement, reference) {
  return {
    rawBytes: measurement.rawBytes - reference.rawBytes,
    gzipBytes: measurement.gzipBytes - reference.gzipBytes,
  };
}

function fileChanges(before, after) {
  const oldFiles = new Map(before.map((file) => [file.path, file]));
  const newFiles = new Map(after.map((file) => [file.path, file]));
  return {
    added: after.filter(({ path }) => !oldFiles.has(path)),
    removed: before.filter(({ path }) => !newFiles.has(path)),
    changed: after.flatMap((file) => {
      const old = oldFiles.get(file.path);
      return old && JSON.stringify(old) !== JSON.stringify(file) ? [{ before: old, after: file }] : [];
    }),
  };
}

function largestDistributionChanges(changes) {
  const zero = { rawBytes: 0, gzipBytes: 0 };
  const deltas = [
    ...changes.added.map((file) => ({ path: file.path, ...sizeDelta(file, zero) })),
    ...changes.removed.map((file) => ({ path: file.path, ...sizeDelta(zero, file) })),
    ...changes.changed.map(({ before, after }) => ({ path: after.path, ...sizeDelta(after, before) })),
  ];
  return Object.fromEntries(
    ['rawBytes', 'gzipBytes'].map((field) => [
      field,
      deltas
        .filter((delta) => delta[field] !== 0)
        .sort((left, right) => Math.abs(right[field]) - Math.abs(left[field]))
        .slice(0, 10),
    ]),
  );
}

export function compareCssPerformance(baseline, base, candidate) {
  assert.equal(baseline.method, method, 'The baseline CSS measurement method differs.');
  assert.equal(baseline.anchor.commit, initialAnchor, 'The accepted CSS baseline commit differs.');
  assert.match(baseline.anchor.tree, gitSha);
  exactProfiles(baseline.profiles);
  for (const name of profileNames) {
    const { allowanceGzipBytes } = baseline.profiles[name];
    assert.ok(
      Number.isSafeInteger(allowanceGzipBytes) && allowanceGzipBytes >= 0,
      'The approved ' + name + ' allowance must be a nonnegative byte count.',
    );
  }
  assertDistribution(baseline.distribution);
  assertMeasurement(base);
  assertMeasurement(candidate);
  const compareWith = storedComparableParts(baseline);
  assert.deepEqual(comparableParts(base), compareWith, 'The target CSS measurement method or inputs are incompatible.');
  assert.deepEqual(
    comparableParts(candidate),
    compareWith,
    'The candidate CSS measurement method or inputs are incompatible.',
  );

  const errors = [];
  const profiles = Object.fromEntries(
    profileNames.map((name) => {
      const { output: anchor, allowanceGzipBytes } = baseline.profiles[name];
      const target = base.profiles[name];
      const measured = candidate.profiles[name];
      const cumulative = sizeDelta(measured.output, anchor);
      const limitGzipBytes = anchor.gzipBytes + allowanceGzipBytes;
      if (measured.output.gzipBytes > limitGzipBytes) {
        errors.push(name + ' exceeded the gzip limit by ' + (measured.output.gzipBytes - limitGzipBytes) + ' B.');
      }
      return [
        name,
        {
          output: measured.output,
          againstTarget: sizeDelta(measured.output, target.output),
          cumulative,
          allowanceGzipBytes,
          limitGzipBytes,
          usedGzipBytes: Math.max(0, cumulative.gzipBytes),
          remainingGzipBytes: limitGzipBytes - measured.output.gzipBytes,
          inputChanges: fileChanges(target.inputs, measured.inputs),
        },
      ];
    }),
  );

  const distributionChanges = fileChanges(base.distribution.files, candidate.distribution.files);
  return {
    profiles,
    distribution: {
      cssFiles: candidate.distribution.cssFiles,
      rawBytes: candidate.distribution.rawBytes,
      gzipBytes: candidate.distribution.gzipBytes,
      againstTarget: sizeDelta(candidate.distribution, base.distribution),
      cumulative: sizeDelta(candidate.distribution, baseline.distribution),
      addedFiles: distributionChanges.added.map(({ path }) => path),
      removedFiles: distributionChanges.removed.map(({ path }) => path),
      largestChanges: largestDistributionChanges(distributionChanges),
    },
    errors,
  };
}
