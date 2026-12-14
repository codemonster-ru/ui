import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { URL } from 'node:url';

import {
  cmDarkThemePreset,
  cmLightThemePreset,
  cmThemeTokenSchema,
  serializeCmThemeTokensToCssVars,
} from '../dist/index.js';

const report = JSON.parse(await readFile(new URL('../parity/vueforge-2-token-parity.json', import.meta.url)));
// The archived report records the original geometry. These values are the intentional changes in
// the current preset. Keep comparing every other reviewed value with the original observations.
const approvedAliases = {
  controlFontSizeMd: 'var(--cm-font-size-md)',
  radiusOverlay: 'calc(var(--cm-radius) + 0.25rem)',
};
const approvedComputedValues = {
  '--cm-control-font-size-md': '0.875rem',
  '--cm-radius-control': '0.5625rem',
  '--cm-radius-control-tight': '0.4375rem',
  '--cm-radius-surface': '0.6875rem',
  '--cm-radius-overlay': '0.9375rem',
};

function resolveCssValue(name, variables, seen = new Set()) {
  assert.equal(name in variables, true, `Computed variable source is missing ${name}.`);
  assert.equal(seen.has(name), false, `CSS variable cycle includes ${name}.`);
  const nextSeen = new Set(seen).add(name);
  const resolved = variables[name].replace(/var\((--cm-[a-z0-9-]+)\)/g, (_, reference) =>
    resolveCssValue(reference, variables, nextSeen),
  );
  const calculation = resolved.match(/^calc\(([-\d.]+)rem ([+-]) ([-\d.]+)rem\)$/);
  if (calculation) {
    const [, left, operator, right] = calculation;
    const value = operator === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
    return `${value}rem`;
  }
  return resolved;
}

test('preserves the VueForge 2 token schema and checks the current aliases', () => {
  const layoutTokens = new Set(['layoutHeaderHeight', 'layoutSubheaderHeight']);
  const referenceTokenCount = (tokens) => tokens.filter((name) => !layoutTokens.has(name)).length;
  assert.equal(report.status, 'pass');
  assert.deepEqual(
    Object.fromEntries(Object.entries(cmThemeTokenSchema).map(([name, tokens]) => [name, referenceTokenCount(tokens)])),
    report.groups,
  );
  assert.equal(referenceTokenCount(Object.keys(cmLightThemePreset.tokens)), report.themePresets.light.tokenCount);
  assert.equal(referenceTokenCount(Object.keys(cmDarkThemePreset.tokens)), report.themePresets.dark.tokenCount);

  for (const [name, value] of Object.entries({ ...report.aliases, ...approvedAliases })) {
    assert.equal(cmLightThemePreset.tokens[name], value, `${name} alias drifted.`);
  }
});

test('resolves the original aliases and intentional geometry changes to their reviewed values', () => {
  const cssVariables = serializeCmThemeTokensToCssVars(cmLightThemePreset.tokens);

  for (const [name, expected] of Object.entries({ ...report.computedCssVariables, ...approvedComputedValues })) {
    assert.equal(resolveCssValue(name, cssVariables), expected, `${name} drifted.`);
  }
});
