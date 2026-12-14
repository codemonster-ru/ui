import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { enclosingPackage, portableRelative, readJson } from './css-performance-measurement.mjs';

export const packedViteVersion = '6.4.3';
export const packedViteOverrides = {
  esbuild: '0.25.12',
  fdir: '6.5.0',
  picomatch: '4.0.7',
  postcss: {
    '.': '8.5.32',
    nanoid: '3.3.20',
    picocolors: '1.1.1',
    'source-map-js': '1.2.2',
  },
  rollup: { '.': '4.63.1', '@types/estree': '1.0.9' },
  tinyglobby: { '.': '0.2.17', fdir: '6.5.0', picomatch: '4.0.7' },
};

function resolvePackage(from, name) {
  try {
    return from.resolve(name + '/package.json');
  } catch (error) {
    if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
    return enclosingPackage(from.resolve(name), name);
  }
}

export function assertCssBuildPostcss(repository, verifiedManifest) {
  const fromCssBuild = createRequire(join(repository, 'packages/css/scripts/build.mjs'));
  assert.equal(
    resolvePackage(fromCssBuild, 'postcss'),
    verifiedManifest,
    'The ui-css build must use the same lockfile-verified PostCSS installation as Vite.',
  );
}

export function readToolchain(repository, { packed = false } = {}) {
  const directory = realpathSync(repository);
  const lockfile = readJson(join(repository, 'package-lock.json'));
  const fromRoot = createRequire(join(repository, 'package.json'));
  const receipts = {};

  function check(from, name, key, expectedVersion) {
    const manifestPath = resolvePackage(from, name);
    const manifest = readJson(manifestPath);
    const path = portableRelative(directory, dirname(manifestPath));
    const receipt = lockfile.packages[path];
    assert.equal(manifest.version, expectedVersion ?? receipt?.version, key + ' installed version differs.');
    assert.equal(receipt?.version, manifest.version, key + ' lockfile version differs.');
    assert.match(receipt?.integrity ?? '', /^sha512-[A-Za-z0-9+/]+={0,2}$/u, key + ' needs npm integrity.');
    receipts[key] = { path, version: manifest.version, integrity: receipt.integrity };
    return { manifest, manifestPath, require: createRequire(manifestPath) };
  }

  function checkEsbuild(from, key, version) {
    const esbuild = check(from, 'esbuild', key, version);
    const native = '@esbuild/' + process.platform + '-' + process.arch;
    check(esbuild.require, native, key + '/' + native, esbuild.manifest.version);
  }

  assert.ok(!process.env.ESBUILD_BINARY_PATH, 'CSS measurement must use the locked esbuild executable.');
  if (!packed) {
    checkEsbuild(fromRoot, 'root/esbuild', '0.25.12');
  }
  const vite = check(fromRoot, 'vite', 'vite', packed ? packedViteVersion : undefined);
  checkEsbuild(vite.require, 'vite/esbuild', packed ? packedViteOverrides.esbuild : undefined);
  const postcss = check(vite.require, 'postcss', 'vite/postcss', packed ? packedViteOverrides.postcss['.'] : undefined);
  for (const name of ['nanoid', 'picocolors', 'source-map-js']) {
    check(postcss.require, name, 'vite/postcss/' + name, packed ? packedViteOverrides.postcss[name] : undefined);
  }
  if (!packed) {
    assertCssBuildPostcss(repository, postcss.manifestPath);
  }
  const rollup = check(vite.require, 'rollup', 'vite/rollup', packed ? packedViteOverrides.rollup['.'] : undefined);
  check(
    rollup.require,
    '@types/estree',
    'vite/rollup/@types/estree',
    packed ? packedViteOverrides.rollup['@types/estree'] : undefined,
  );
  const linuxGnu = process.platform === 'linux' ? '-gnu' : '';
  const nativeRollup = '@rollup/rollup-' + process.platform + '-' + process.arch + linuxGnu;
  check(rollup.require, nativeRollup, 'vite/rollup/' + nativeRollup, rollup.manifest.version);
  const lzma = '@napi-rs/lzma-linux-x64-gnu';
  if (process.platform === 'linux' && process.arch === 'x64' && rollup.manifest.optionalDependencies[lzma]) {
    check(rollup.require, lzma, 'vite/rollup/' + lzma, rollup.manifest.optionalDependencies[lzma]);
  }
  const tinyglobby = check(
    vite.require,
    'tinyglobby',
    'vite/tinyglobby',
    packed ? packedViteOverrides.tinyglobby['.'] : undefined,
  );
  for (const name of ['fdir', 'picomatch']) {
    check(
      tinyglobby.require,
      name,
      'vite/tinyglobby/' + name,
      packed ? packedViteOverrides.tinyglobby[name] : undefined,
    );
    check(vite.require, name, 'vite/' + name, packed ? packedViteOverrides[name] : undefined);
  }
  return receipts;
}

export function toolchainFingerprint(receipts) {
  return Object.fromEntries(
    Object.entries(receipts)
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([key, { version, integrity }]) => [key, { version, integrity }]),
  );
}
