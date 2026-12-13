import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function packCodeMonsterUiWorkspace(workspace, destination, env = process.env) {
  const cwd = dirname(workspace.manifestPath);
  const manifest = JSON.parse(readFileSync(workspace.manifestPath, 'utf8'));
  if (!existsSync(join(cwd, 'dist'))) {
    throw new Error(`${workspace.name} has no dist directory. Run npm run build first.`);
  }

  const output = execFileSync(
    'npm',
    ['pack', '--json', '--silent', '--ignore-scripts', '--pack-destination', destination],
    {
      cwd,
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const [metadata] = JSON.parse(output.match(/\[\s*\{[\s\S]*\}\s*\]\s*$/u)?.[0] ?? '[]');
  assert.equal(metadata?.name, workspace.name);
  assert.equal(metadata?.version, manifest.version);
  return { ...metadata, path: join(destination, metadata.filename) };
}
