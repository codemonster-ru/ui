---
title: 'CodeMonster UI tokens'
description: 'Install, theme, override, and serialize framework-independent design tokens'
order: 1
---

# CodeMonster UI tokens

`@codemonster-ru/ui-tokens` provides the framework-independent CodeMonster UI token schema,
light and dark presets, generated CSS custom properties, and a pure TypeScript serializer. It has
no Vue or browser runtime dependency, so the same package can support Vue, server-rendered Vanilla,
and CSS-only applications.

The standard presets use graphite primary actions in light mode and light neutral primary actions
in dark mode. A separate accent palette supplies links, focus, and selection.

## Installation

For the 2.0 checkout, [pack the workspace and install its local archive](../getting-started.md#install-a-local-20-build).
Applications that use only tokens need the Tokens workspace. Applications that also use shared
components need the matching CSS package.

## CSS consumption

Import the complete stylesheet once, before CodeMonster UI component styles:

```css
@import '@codemonster-ru/ui-tokens/tokens.css';
```

It defines the light preset on `:root` and `[data-cm-theme='light']`. Set the theme attribute on the
document root or on a nested theme boundary:

```html
<html data-cm-theme="dark">
  <!-- application -->
</html>
```

```html
<section data-cm-theme="light">
  <!-- light content inside a dark document -->
</section>
```

The generated dark block contains only values that differ from light. Both exported TypeScript
presets contain the complete token schema.

### Override tokens

Load application overrides after the shared styles. Set primitive overrides at the theme boundary
that declares the semantic roles they feed. Set semantic properties directly to style a local
composition. The `--cm-palette-primary-*` properties feed accent roles, and the
`--cm-color-interactive-primary-*` roles style filled and subtle primary controls. See the
[migration guide](../migrate-design-defaults.md#keep-your-accent-colors) for separate accent and
action examples in both themes.

Set `--cm-color-focus-ring` to customize the shared keyboard outline. The default outline is
2 px thick with a 2 px offset. Scrollable controls can draw it inside their edge. Check the color
against the adjacent surface in each theme.

## Design tokens

Use the shared roles in application compositions so surfaces, controls, and states behave
consistently in both themes. The CSS variables and the typed registry use the same token graph.

| Role           | Tokens to start with                                                                                                                                    | Where to use them                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Surfaces       | `--cm-color-background-canvas`, `--cm-color-background-surface`, `--cm-color-background-surface-subtle`                                                 | Page canvas, content surfaces, quiet inset regions.                                                        |
| Text           | `--cm-color-text-primary`, `--cm-color-text-secondary`, `--cm-color-text-link`                                                                          | Body and heading text, supporting text, functional links.                                                  |
| Interaction    | `--cm-color-border-interactive`, `--cm-color-focus-ring`, `--cm-color-background-surface-selected`, `--cm-color-selected-foreground`                    | Control boundary, keyboard focus, and the selected surface and text pair.                                  |
| Primary action | `--cm-color-interactive-primary-background`, `--cm-color-interactive-primary-foreground`                                                                | Pair the background and text. Use the matching hover and active background roles for interaction.          |
| Feedback       | `--cm-color-status-danger-subtle-background`, `--cm-color-status-danger-subtle-foreground` and the corresponding Success, Warning, Info, and Help roles | Match the foreground to its solid or subtle surface. Use text or an accessible name to express the status. |
| Disabled       | `--cm-color-text-disabled`, `--cm-color-border-disabled`                                                                                                | Pair the visual state with the component's native or documented disabled behavior.                         |

Typography uses `--cm-font-family-base` and `--cm-font-family-heading` for text and
`--cm-font-family-mono` for code. Scope titles to the page's real heading levels and use
the size, line-height, and weight variables in the `--cm-text-body-*`,
`--cm-text-label-*`, and `--cm-text-caption-*` groups for their corresponding roles.
The body text role uses `0.9375rem`, a medium Button label uses `0.875rem`, and a regular medium
Input uses `1rem`. The root font size follows the browser setting.
The [optional Inter stylesheet](../css/getting-started.md#public-entries) loads the font files.

Use the spacing scale for gaps and padding, for example `--cm-space-2` (0.5rem),
`--cm-space-4` (1rem), and `--cm-space-6` (1.5rem). Use component size props or classes
when aligning mixed controls. The shared small, medium, and large height tokens are
`1.75rem`, `2rem`, and `2.5rem`. The CSS preset sets medium to `2.25rem` at viewport widths
up to 680 CSS px or when any available pointer is coarse. This includes a touchscreen on a device
with a mouse or trackpad. Let text wrap and controls grow as needed.

At a 16 px root, the surface, control, tight control, and overlay radii are 10, 8, 6, and 14 px.
Use `--cm-radius-surface`, `--cm-radius-control`, `--cm-radius-control-tight`, and
`--cm-radius-overlay` for those shapes. Use `--cm-radius-round` for pills or circles.

Ordinary surfaces use fill and border. The default `--cm-shadow-surface` is `none` and
`--cm-shadow-overlay` supplies theme-specific elevation. Use borders and surfaces so overlays are
distinguishable when shadows are suppressed.

Shared motion uses 220 ms for fast transitions, 320 ms for normal transitions, and
`--cm-motion-ease-standard` for easing. Keep state changes usable when motion is skipped.
The CSS foundation covers reduced motion and forced colors for library components.
Check custom styles in both modes as well as both themes.

### Breakpoint entry

Import only the breakpoint properties when the full theme is unnecessary:

```css
@import '@codemonster-ru/ui-tokens/breakpoints.css';
```

The thresholds are `xs` 480 px, `sm` 640 px, `md` 768 px, `lg` 1,024 px,
`xl` 1,280 px, and `2xl` 1,536 px. Use the corresponding literal widths in media
conditions. Custom properties such as `--cm-breakpoint-md` are values for declarations or
layout helpers. Use the JavaScript registry for build tools that generate media queries.
Start with flexible layouts that wrap at narrow widths, then add columns as room permits.

## TypeScript consumption

Use the presets as immutable source data. Serialize a partial override when using the shipped
stylesheets.

```ts
import { serializeCmThemeTokensToCssVars, type CmSemanticColorOverrides } from '@codemonster-ru/ui-tokens';

const lightAccent: CmSemanticColorOverrides = {
  colorTextLink: '#563d84',
  colorTextLinkHover: '#47316f',
  colorTextLinkActive: '#392659',
};

const lightAccentVariables = serializeCmThemeTokensToCssVars(lightAccent);
```

The immutable map includes `--cm-color-text-link`. Apply it at the application's light theme boundary.
To generate a complete theme, start with `cmLightThemePreset.tokens` or `cmDarkThemePreset.tokens`
and spread the overrides into a new object. The serializer works on data alone. The application or
adapter applies the map to an element.

Use `cmThemeTokenSchema` and `cmThemeTokenNames` when tooling needs the canonical group registry or
declaration order. Use `cmBreakpoints` or `resolveCmBreakpoint()` when a build tool needs numeric
breakpoint values.

## Server rendering

Render the chosen `data-cm-theme` on the document root before first paint. An explicit `light` or
`dark` choice overrides the system. Set `system` or omit the attribute for CSS to follow
`prefers-color-scheme`, with light as the fallback, even with JavaScript disabled. For a nested
preview, use an explicit `light` or `dark` boundary. The document root resolves the system setting.
See the [theme recipe](../recipes/theme-switch.md) for persisting a choice across requests.

## Public entries

| Entry                                       | Purpose                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| `@codemonster-ru/ui-tokens`                 | Token data, types, schema, presets, breakpoint helpers, and serialization |
| `@codemonster-ru/ui-tokens/tokens.css`      | Complete light/dark custom-property graph plus breakpoints                |
| `@codemonster-ru/ui-tokens/breakpoints.css` | Standalone breakpoint custom properties                                   |
