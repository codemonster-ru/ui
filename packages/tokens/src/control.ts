export const cmControlTokens = Object.freeze({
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
} as const);

export type CmControlTokenName = keyof typeof cmControlTokens;
export type CmControlTokens = Readonly<Record<CmControlTokenName, string>>;
export type CmControlOverrides = Partial<CmControlTokens>;

export const cmControlTokenNames = Object.freeze(Object.keys(cmControlTokens) as CmControlTokenName[]);
