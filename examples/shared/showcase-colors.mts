import { cmPrimitiveColorTokens, serializeCmThemeTokensToCssVars } from '@codemonster-ru/ui-tokens';

export const families = new Map<string, { variable: string; step: string; value: string }[]>();
for (const [variable, value] of Object.entries(serializeCmThemeTokensToCssVars(cmPrimitiveColorTokens))) {
  const parts = variable.slice('--cm-palette-'.length).split('-');
  const step = parts.pop() ?? '';
  const family = parts.join('-');
  const entries = families.get(family) ?? [];
  entries.push({ variable, step, value: String(value) });
  families.set(family, entries);
}

export const surfaceSamples = [
  { label: 'Surface', classes: 'cm-bg-surface cm-text-primary' },
  { label: 'Subtle', classes: 'cm-bg-surface-subtle cm-text-muted' },
  { label: 'Inverse', classes: 'cm-bg-inverse cm-text-inverse' },
] as const;

export const selectedSamples = [
  { label: 'Selected', background: 'background-surface-selected' },
  { label: 'Hover', background: 'background-surface-selected-hover' },
  { label: 'Active', background: 'background-surface-selected-active' },
] as const;

export const contrastRows = [
  ['Text / surface', 'text-primary', 'background-surface'],
  ['Muted / canvas', 'text-muted', 'background-canvas'],
  ['Border / surface', 'border-interactive', 'background-surface'],
  ['Focus / surface', 'focus-ring', 'background-surface'],
  ['Primary button', 'interactive-primary-foreground', 'interactive-primary-background'],
  ['Primary button hover', 'interactive-primary-foreground', 'interactive-primary-hover-background'],
  ['Primary button active', 'interactive-primary-foreground', 'interactive-primary-active-background'],
  ['Accent link', 'text-link', 'background-canvas'],
  ['Accent link hover', 'text-link-hover', 'background-canvas'],
  ['Accent link active', 'text-link-active', 'background-canvas'],
  ['Selected active', 'selected-foreground', 'background-surface-selected-active'],
] as const;
