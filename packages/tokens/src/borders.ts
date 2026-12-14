export const cmBorderTokens = Object.freeze({
  borderWidth: '1px',
  borderWidthThick: '2px',
} as const);

export type CmBorderTokenName = keyof typeof cmBorderTokens;
export type CmBorderTokens = Readonly<Record<CmBorderTokenName, string>>;
export type CmBorderOverrides = Partial<CmBorderTokens>;

export const cmBorderTokenNames = Object.freeze(Object.keys(cmBorderTokens) as CmBorderTokenName[]);

export const cmRadiusTokens = Object.freeze({
  radius: '0.6875rem',
  radiusControl: 'calc(var(--cm-radius) - 0.125rem)',
  radiusControlTight: 'calc(var(--cm-radius) - 0.25rem)',
  radiusSurface: 'var(--cm-radius)',
  radiusOverlay: 'calc(var(--cm-radius) + 0.25rem)',
  radiusRound: '999px',
} as const);

export type CmRadiusTokenName = keyof typeof cmRadiusTokens;
export type CmRadiusTokens = Readonly<Record<CmRadiusTokenName, string>>;
export type CmRadiusOverrides = Partial<CmRadiusTokens>;

export const cmRadiusTokenNames = Object.freeze(Object.keys(cmRadiusTokens) as CmRadiusTokenName[]);

export const cmShadowTokens = Object.freeze({
  shadowNone: 'none',
  shadowSurface: 'none',
  shadowOverlay: '0 10px 28px rgb(28 28 28 / 16%), 0 2px 6px rgb(28 28 28 / 7%)',
} as const);

export type CmShadowTokenName = keyof typeof cmShadowTokens;
export type CmShadowTokens = Readonly<Record<CmShadowTokenName, string>>;
export type CmShadowOverrides = Partial<CmShadowTokens>;

export const cmShadowTokenNames = Object.freeze(Object.keys(cmShadowTokens) as CmShadowTokenName[]);
