import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

export const method = 'codemonster-ui-css-v1';
export const gzipLevel = 6;
export const gitSha = /^[0-9a-f]{40}$/u;
export const sha256Digest = /^[0-9a-f]{64}$/u;

export function git(repository, ...arguments_) {
  return execFileSync('git', ['-C', repository, ...arguments_], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function gitFile(repository, commit, path) {
  return execFileSync('git', ['-C', repository, 'show', commit + ':' + path], {
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function repositoryIdentity(repository) {
  return {
    commit: git(repository, 'rev-parse', 'HEAD'),
    tree: git(repository, 'rev-parse', 'HEAD^{tree}'),
    clean: git(repository, 'status', '--porcelain=v1', '--untracked-files=all') === '',
  };
}

export function portableRelative(directory, path) {
  return relative(directory, path).split(sep).join('/');
}

export function sha256(contents) {
  return createHash('sha256').update(contents).digest('hex');
}

export function fileDigest(path) {
  return sha256(readFileSync(path));
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function inputFile(directory, path) {
  const contents = readFileSync(join(directory, path));
  return { path, bytes: contents.length, sha256: sha256(contents) };
}

export function measureCssOutput(path, contents) {
  assert.ok(contents.toString('utf8').trim(), path + ' must contain CSS.');
  const gzip = gzipSync(contents, { level: gzipLevel });
  return {
    path,
    rawBytes: contents.length,
    gzipBytes: gzip.length,
    sha256: sha256(contents),
    gzipSha256: sha256(gzip),
  };
}

export function measureCssDistribution(packageDirectory) {
  const distDirectory = join(packageDirectory, 'dist');
  const paths = [];
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && extname(path) === '.css') paths.push(path);
    }
  }
  visit(distDirectory);

  const files = paths.sort().map((path) => {
    const measured = measureCssOutput(portableRelative(distDirectory, path), readFileSync(path));
    return {
      path: measured.path,
      rawBytes: measured.rawBytes,
      gzipBytes: measured.gzipBytes,
      sha256: measured.sha256,
    };
  });
  return {
    cssFiles: files.length,
    rawBytes: files.reduce((total, file) => total + file.rawBytes, 0),
    gzipBytes: files.reduce((total, file) => total + file.gzipBytes, 0),
    files,
  };
}

export function readSingleCssOutput(directory, description) {
  const paths = readdirSync(directory).filter((fileName) => fileName.endsWith('.css'));
  assert.equal(paths.length, 1, description + ' must emit exactly one stylesheet.');
  const path = join(directory, paths[0]);
  const contents = readFileSync(path);
  assert.ok(contents.toString('utf8').trim(), description + ' must emit nonempty CSS.');
  return { contents, fileName: paths[0] };
}

export function executionProfile(npm) {
  const osRelease = '/etc/os-release';
  const distro =
    process.platform === 'linux' && existsSync(osRelease)
      ? Object.fromEntries(
          [...readFileSync(osRelease, 'utf8').matchAll(/^(ID|VERSION_ID)="?([^"\n]+)"?$/gmu)].map(([, key, value]) => [
            key,
            value,
          ]),
        )
      : {};
  return {
    platform: process.platform,
    arch: process.arch,
    os: distro.ID ?? process.platform,
    osVersion: distro.VERSION_ID ?? null,
    node: process.versions.node,
    nodeSha256: fileDigest(process.execPath),
    npm,
    zlib: process.versions.zlib,
    sharedZlib: process.config.variables.node_shared_zlib,
    gzipLevel,
  };
}

export function harnessReceipt(repository, paths) {
  return Object.fromEntries(paths.map((path) => [path, fileDigest(join(repository, path))]));
}

export function fixtureDigest(files) {
  return sha256(JSON.stringify(files));
}

export function enclosingPackage(start, name) {
  for (let directory = dirname(start); dirname(directory) !== directory; directory = dirname(directory)) {
    const path = join(directory, 'package.json');
    if (existsSync(path) && readJson(path).name === name) {
      return path;
    }
  }
  throw new Error('No installed package manifest for ' + name + '.');
}
