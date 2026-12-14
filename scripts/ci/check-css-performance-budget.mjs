import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import {
  assertMeasurementIdentity,
  compareCssPerformance,
  initialAnchor,
  listCssControlChanges,
  policyPath,
  trustedCssPolicy,
} from './css-performance-budget.mjs';
import { git, gitSha, readJson, writeJson } from './css-performance-measurement.mjs';

const { values: args } = parseArgs({
  options: {
    repository: { type: 'string', default: resolve(import.meta.dirname, '../..') },
    base: { type: 'string' },
    head: { type: 'string' },
    commit: { type: 'string' },
    'base-report': { type: 'string' },
    'candidate-report': { type: 'string' },
    output: { type: 'string' },
  },
});
assert.ok(
  args.base && args.commit && args['base-report'] && args['candidate-report'] && args.output,
  'Specify --base, --commit, --base-report, --candidate-report, and --output.',
);
const repository = resolve(args.repository);
const base = readJson(args['base-report']);
const proposed = readJson(args['candidate-report']);
assertMeasurementIdentity(repository, base, args.base);
assertMeasurementIdentity(repository, proposed, args.commit);
assert.equal(git(repository, 'rev-parse', 'HEAD'), args.commit, 'The checkout changed before CSS enforcement.');

if (args.head) {
  assert.match(args.head, gitSha, 'CSS enforcement requires the full pull request head SHA.');
  const parents = git(repository, 'show', '--no-patch', '--format=%P', args.commit).split(' ');
  assert.deepEqual(parents, [args.base, args.head], 'CSS enforcement requires the exact pull request merge commit.');
}

const { baseline, source } = trustedCssPolicy(repository, args.base, base, args.commit);
assert.equal(
  baseline.anchor.tree,
  git(repository, 'rev-parse', '--verify', baseline.anchor.commit + '^{tree}'),
  'The accepted CSS baseline tree differs.',
);
const controlChanges = listCssControlChanges(repository, args.base, args.commit);
let candidate = proposed;
if (args.base !== initialAnchor && controlChanges.some((path) => path !== policyPath)) {
  const checkerRepository = resolve(import.meta.dirname, '../..');
  assert.equal(
    git(checkerRepository, 'rev-parse', 'HEAD'),
    args.base,
    'Changes to CSS controls require replay with the checker from the exact trusted target.',
  );
  const trustedReport = join(dirname(resolve(args.output)), 'trusted-candidate.json');
  execFileSync(
    process.execPath,
    [join(import.meta.dirname, 'measure-css-performance.mjs'), '--repository', repository, '--output', trustedReport],
    { stdio: 'inherit' },
  );
  candidate = readJson(trustedReport);
  assertMeasurementIdentity(repository, candidate, args.commit);
}
assert.deepEqual(
  candidate.harness,
  base.harness,
  'CSS enforcement requires the same measured harness for both revisions.',
);
const comparison = compareCssPerformance(baseline, base, candidate);
writeJson(args.output, {
  method: baseline.method,
  policy: source,
  anchor: baseline.anchor,
  target: base.identity,
  candidate: candidate.identity,
  head: args.head ?? args.commit,
  controlChanges,
  ...comparison,
});

for (const [name, size] of Object.entries(comparison.profiles)) {
  console.log(
    '[css-performance-budget] ' +
      name +
      ': ' +
      size.output.rawBytes +
      ' B raw / ' +
      size.output.gzipBytes +
      ' B gzip, ' +
      size.againstTarget.gzipBytes +
      ' B vs target, ' +
      size.cumulative.gzipBytes +
      ' B vs baseline, ' +
      size.remainingGzipBytes +
      ' B remaining.',
  );
}
for (const error of comparison.errors) console.error('[css-performance-budget] ' + error);
if (comparison.errors.length > 0) process.exitCode = 1;
