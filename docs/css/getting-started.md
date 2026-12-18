---
title: 'CodeMonster UI CSS'
description: 'Install and consume framework-independent CodeMonster UI styles'
order: 1
---

# CodeMonster UI CSS

`@codemonster-ru/ui-css` provides framework-independent document foundations, accessibility
preferences, and shared visual primitives. It contains no JavaScript runtime and no Vue, React, or
Angular dependency. The same CSS can be used by Vue applications, server-rendered Vanilla HTML,
static HTML, and other platforms.

## Installation

For the 2.0 checkout, [pack and install the matching CSS and Tokens archives](../getting-started.md#install-a-local-20-build).
The CSS package declares the compatible token range.

## Complete stylesheet

Load tokens first and the complete shared stylesheet second:

```css
@import '@codemonster-ru/ui-tokens/tokens.css';
@import '@codemonster-ru/ui-css/fonts.css';
@import '@codemonster-ru/ui-css/styles.css';
```

`styles.css` composes the document foundation and every published shared primitive and component
style. Import it once. Do not combine it with `foundation.css` because the complete entry already
includes the foundation.

The optional `fonts.css` entry supplies Inter. Omit it when the application already
provides Inter or uses the system fallback.

## Typography

The foundation uses `--cm-font-family-base` and `--cm-line-height-normal` at the document root.
Use `--cm-font-family-heading` for headings and `--cm-font-family-mono` where fixed character widths
help, such as source code. Use semantic heading levels for the page outline and choose their
visual scale separately.

The `--cm-text-body-*`, `--cm-text-label-*`, and `--cm-text-caption-*` token groups provide
font size, line height, and weight for common roles. Override the font families after the token
stylesheet to adapt the type system to an application. [Token overrides](../tokens/getting-started.md#override-tokens)

## Foundation-only stylesheet

Use the narrower entry when the application needs the reset, document defaults, focus rings, and
accessibility preferences but owns its component styling:

```css
@import '@codemonster-ru/ui-tokens/tokens.css';
@import '@codemonster-ru/ui-css/foundation.css';
```

Both entries use browser-readable relative imports. They do not require a Sass, PostCSS,
custom-media, CSS-in-JS, or framework build step.

## Themes

Put `data-cm-theme` on the document root when the initial mode is known. Use `light` or `dark`
to force a theme, or `system` to follow the operating system. With no attribute, the document
also follows the system, falling back to light:

```html
<html data-cm-theme="dark">
  <body>
    Application
  </body>
</html>
```

Theme boundaries can also be nested:

```html
<main data-cm-theme="dark">
  <section class="cm-surface" data-cm-theme="light">Light preview</section>
</main>
```

Load application token overrides after the shared styles. See
[token and theme consumption](../tokens/getting-started.md) for the complete override and
serialization contract.

## Shared primitives

Primitives are optional visual classes, not components. Consumers remain responsible for semantic
HTML, labels, state attributes, and behavior.

```html
<button class="cm-control cm-control--sm" type="button">Save</button>

<section class="cm-surface cm-surface--elevated">Surface content</section>
```

Available control sizes are default, `cm-control--sm`, and `cm-control--lg`. Surface modifiers are
`cm-surface--subtle`, `cm-surface--elevated`, and `cm-surface--overlay`. The `cm-focus-ring` class
adds the shared ring to a custom focusable element. Prefer native interactive elements whenever
they fit. Use `cm-focus-within-ring` to highlight a container while it or its content has focus.

Do not add `aria-disabled` only for styling. A custom aria-disabled control still needs platform
behavior that prevents its action while preserving the keyboard and accessibility contract.

## Link tags and copied assets

Package CSS can be served without a JavaScript bundler. Preserve the relative file layout when
copying `dist`, then load the public entries in order:

```html
<link rel="stylesheet" href="/assets/codemonster-ui/tokens/tokens.css" />
<link rel="stylesheet" href="/assets/codemonster-ui/css/styles.css" />
```

`tokens.css` imports its sibling `breakpoints.css`; `styles.css` imports its sibling foundation and
part files. Copying only the two top-level files breaks those relative imports. Static asset
publication must copy and integrity-check the complete package `dist` directories.

## SSR and Vanilla

CSS import order is identical for SPA, SSR, and no-JavaScript pages. Choose the initial
`data-cm-theme` value before rendering to avoid a mode change after first paint. Static and native
components need no client runtime; interactive Vanilla components add the optional CodeMonster UI DOM
runtime only when their behavior contract requires it.

## Public entries

| Entry                                   | Contents                                                              |
| --------------------------------------- | --------------------------------------------------------------------- |
| `@codemonster-ru/ui-css/styles.css`     | Foundation plus all shared primitives and component styles            |
| `@codemonster-ru/ui-css/foundation.css` | Reset, document, focus, reduced-motion, and forced-colors foundations |
| `@codemonster-ru/ui-css/fonts.css`      | The optional bundled Inter font                                       |
