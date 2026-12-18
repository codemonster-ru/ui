import { cmBorderTokens, cmRadiusTokens, cmShadowTokens } from './borders.js';
import { cmBreakpointTokens } from './breakpoints.js';
import { cmControlTokens } from './control.js';
import { cmMotionTokens } from './motion.js';
import { cmPrimitiveColorTokens } from './primitive-colors.js';
import { cmSemanticDarkColorTokens, cmSemanticLightColorTokens } from './semantic-colors.js';
import { cmSizingTokens, cmSpacingTokens } from './spacing-sizing.js';
import { cmTypographyTokens } from './typography.js';
import type { CmBorderTokens, CmRadiusTokens, CmShadowTokens } from './borders.js';
import type { CmBreakpointTokens } from './breakpoints.js';
import type { CmControlTokens } from './control.js';
import type { CmMotionTokens } from './motion.js';
import type { CmPrimitiveColorTokens } from './primitive-colors.js';
import type { CmSemanticColorTokens } from './semantic-colors.js';
import type { CmSizingTokens, CmSpacingTokens } from './spacing-sizing.js';
import type { CmTypographyTokens } from './typography.js';

export type CmThemeMode = 'light' | 'dark';
export type CmThemeTokens = CmPrimitiveColorTokens &
  CmSemanticColorTokens &
  CmSpacingTokens &
  CmSizingTokens &
  CmControlTokens &
  CmTypographyTokens &
  CmBorderTokens &
  CmRadiusTokens &
  CmShadowTokens &
  CmMotionTokens &
  CmBreakpointTokens;
export type CmThemeTokenName = keyof CmThemeTokens;

export interface CmThemePreset {
  readonly mode: CmThemeMode;
  readonly name: string;
  readonly tokens: CmThemeTokens;
}

function createThemeTokens(
  semanticColorTokens: CmSemanticColorTokens,
  shadowOverlay: CmShadowTokens['shadowOverlay'] = cmShadowTokens.shadowOverlay,
): CmThemeTokens {
  return Object.freeze({
    ...cmPrimitiveColorTokens,
    ...semanticColorTokens,
    ...cmSpacingTokens,
    ...cmSizingTokens,
    ...cmControlTokens,
    ...cmTypographyTokens,
    ...cmBorderTokens,
    ...cmRadiusTokens,
    ...cmShadowTokens,
    shadowOverlay,
    ...cmMotionTokens,
    ...cmBreakpointTokens,
  });
}

export const cmLightThemePreset: CmThemePreset = Object.freeze({
  mode: 'light',
  name: 'codemonster-light',
  tokens: createThemeTokens(cmSemanticLightColorTokens),
});

export const cmDarkThemePreset: CmThemePreset = Object.freeze({
  mode: 'dark',
  name: 'codemonster-dark',
  tokens: createThemeTokens(cmSemanticDarkColorTokens, '0 12px 30px rgb(0 0 0 / 44%), 0 2px 6px rgb(0 0 0 / 24%)'),
});
