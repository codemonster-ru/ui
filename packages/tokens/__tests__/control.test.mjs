import assert from 'node:assert/strict';
import test from 'node:test';

import { cmControlTokenNames, cmControlTokens } from '../dist/index.js';

test('defines the shared control geometry under the cm namespace', () => {
  assert.deepEqual(Object.keys(cmControlTokens), [...cmControlTokenNames]);
  assert.equal(Object.isFrozen(cmControlTokens), true);
  assert.equal(Object.isFrozen(cmControlTokenNames), true);
  assert.deepEqual(cmControlTokens, {
    focusRingWidth: '2px',
    controlFontSizeSm: 'var(--cm-text-label-font-size)',
    controlFontSizeMd: 'var(--cm-font-size-md)',
    controlFontSizeLg: 'var(--cm-font-size-2xl)',
    controlLineHeight: 'var(--cm-text-label-line-height)',
    buttonPaddingSm: 'var(--cm-field-padding-sm)',
    buttonPaddingMd: 'var(--cm-field-padding-md)',
    buttonPaddingLg: 'var(--cm-field-padding-lg)',
    buttonGap: '0.5rem',
    fieldPaddingBlockSm: '0.25rem',
    fieldPaddingBlockMd: '0.3125rem',
    fieldPaddingBlockLg: '0.5rem',
    fieldPaddingInlineSm: '0.5rem',
    fieldPaddingInlineMd: '0.75rem',
    fieldPaddingInlineLg: '0.875rem',
    fieldPaddingSm: 'var(--cm-field-padding-block-sm) var(--cm-field-padding-inline-sm)',
    fieldPaddingMd: 'var(--cm-field-padding-block-md) var(--cm-field-padding-inline-md)',
    fieldPaddingLg: 'var(--cm-field-padding-block-lg) var(--cm-field-padding-inline-lg)',
    fieldIconSizeSm: '0.9375rem',
    fieldIconSizeMd: '1rem',
    fieldIconSizeLg: '1.0625rem',
  });
});

test('keeps every control alias inside the portable cm token graph', () => {
  for (const value of Object.values(cmControlTokens)) {
    assert.doesNotMatch(value, /--(?:vf|vueforge)-/);
  }
});
