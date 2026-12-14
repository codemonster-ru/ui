import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cmBorderTokenNames,
  cmBorderTokens,
  cmRadiusTokenNames,
  cmRadiusTokens,
  cmShadowTokenNames,
  cmShadowTokens,
} from '../dist/index.js';

test('owns immutable border and radius foundations', () => {
  assert.deepEqual(Object.keys(cmBorderTokens), [...cmBorderTokenNames]);
  assert.deepEqual(Object.keys(cmRadiusTokens), [...cmRadiusTokenNames]);
  assert.equal(Object.isFrozen(cmBorderTokens), true);
  assert.equal(Object.isFrozen(cmRadiusTokens), true);
  assert.deepEqual(cmBorderTokens, { borderWidth: '1px', borderWidthThick: '2px' });
  assert.deepEqual(cmRadiusTokens, {
    radius: '0.6875rem',
    radiusControl: 'calc(var(--cm-radius) - 0.125rem)',
    radiusControlTight: 'calc(var(--cm-radius) - 0.25rem)',
    radiusSurface: 'var(--cm-radius)',
    radiusOverlay: 'calc(var(--cm-radius) + 0.25rem)',
    radiusRound: '999px',
  });
});

test('owns reusable surface and overlay shadows', () => {
  assert.deepEqual(Object.keys(cmShadowTokens), [...cmShadowTokenNames]);
  assert.equal(Object.isFrozen(cmShadowTokens), true);
  assert.deepEqual(cmShadowTokens, {
    shadowNone: 'none',
    shadowSurface: 'none',
    shadowOverlay: '0 10px 28px rgb(28 28 28 / 16%), 0 2px 6px rgb(28 28 28 / 7%)',
  });

  for (const value of Object.values(cmShadowTokens)) assert.doesNotMatch(value, /--vf-/);
});
