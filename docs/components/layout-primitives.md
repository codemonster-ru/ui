# Layout primitives

Container, Stack, Inline, Section, and Grid provide a small responsive layout vocabulary with the
same significant DOM in Vue and Vanilla HTML. They only own layout and surface styling: landmarks,
headings, lists, navigation, and application-shell behavior remain explicit application choices.

Load the token and complete component stylesheets described in the [Button guide](./button.md).
Individual styles are also available through the `container.css`, `stack.css`, `inline.css`,
`section.css`, and `grid.css` npm subpath exports. No JavaScript runtime is required.

## Vue

```vue
<script setup lang="ts">
import { CmContainer, CmGrid, CmInline, CmSection, CmStack } from '@codemonster-ru/ui-vue';
</script>

<template>
  <CmContainer element="main" size="xl">
    <CmStack>
      <CmInline element="nav" aria-label="Project actions">
        <a href="/projects">Projects</a>
        <button type="button">Create project</button>
      </CmInline>
      <CmSection surface>
        <h1>Projects</h1>
        <CmGrid element="ul">
          <li>Atlas</li>
          <li>Nova</li>
        </CmGrid>
      </CmSection>
    </CmStack>
  </CmContainer>
</template>
```

## Vanilla HTML

Use the canonical HTML for [container](../../contracts/container/contract.md), [section](../../contracts/section/contract.md), [grid](../../contracts/grid/contract.md), [inline](../../contracts/inline/contract.md), [stack](../../contracts/stack/contract.md).

## Contracts and semantics

- Container defaults to `div` with the XL breakpoint as maximum inline size (1280px in the default theme). Choose `main` or `section` when
  it matches the document structure. The optional `md`, `lg`, `xl`, and `2xl` sizes follow the
  matching breakpoint tokens. `fluid` removes the maximum inline size and takes precedence over `size`.
- Stack creates vertical flow. It can render `div`, `section`, `ul`, or `ol`.
- Inline creates wrapping horizontal flow with centered cross-axis alignment. It can render `div`,
  `nav`, or `ul`; set `wrap` to false only when overflow is handled by the composed content.
- Section defaults to a native `section` and can render `div`, `article`, or `aside`. `surface` adds
  the shared border, background, radius, and shadow treatment.
- Grid creates an auto-fitting responsive grid. It can render `div`, `section`, `ul`, or `ol`.
- Consumer attributes and classes are forwarded to the root. Vue also accepts the historical `as`
  prop for a semantic HTML tag. When both props are supplied, `as` takes precedence over `element`.
  The historical `VfContainer`, `VfGrid`, `VfInline`, `VfSection`, and `VfStack` names are also
  available from `@codemonster-ru/ui-layouts`.

Layout primitives do not add accessible names or repair document hierarchy. Give `nav` landmarks
an accessible name when more than one is present, keep heading levels meaningful, and use list
elements only when their children are valid list items.

## CSS customization

Set these custom properties on a primitive or an ancestor in Vue or Vanilla.

| Custom property            | Effect                                                      | Default                    |
| -------------------------- | ----------------------------------------------------------- | -------------------------- |
| `--cm-container-max-width` | Maximum inline size of Container with no size modifier      | `var(--cm-breakpoint-xl)`  |
| `--cm-container-padding`   | Container's inline gutter                                   | `var(--cm-space-4)`        |
| `--cm-grid-min-item-width` | Grid item minimum, capped at the available width            | `16rem`                    |
| `--cm-layout-gap`          | Space between items in Grid, Inline, Stack, and Header Area | `var(--cm-space-4)`        |
| `--cm-section-padding`     | Section content inset                                       | `var(--cm-space-4)`        |
| `--cm-section-radius`      | Section surface corner radius                               | `var(--cm-radius-surface)` |
| `--cm-section-shadow`      | Section surface shadow                                      | `var(--cm-shadow-none)`    |

## Application shell boundary

The primitives do not own routing or authorization; keep those in the application. They also do not
own page structure — that is what [layouts](./layouts.md) are for, and `CmAppShell` covers what
`VfAppShell` used to. Responsive shell state, sticky measurement, and theme bootstrap moved into the
kit with the [layout line](../architecture/layout-line-ownership.md) and the
[theme subsystem](../architecture/theme-subsystem.md), which supersede the earlier
[shell ownership decision](../architecture/application-shell-ownership.md).

A primitive is still the wrong place to reach for any of that: `CmStack` and `CmGrid` arrange
content, and needing a landmark or a sticky region means reaching for a layout instead.
