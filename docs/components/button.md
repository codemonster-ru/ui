# Button

`Button` renders one immediate action as a native button or one explicit navigation action as an
anchor. Vue and Vanilla templates produce the same significant DOM and consume the shared
component style contracts.

## CSS

Vue applications load the npm token and component styles:

```ts
import '@codemonster-ru/ui-tokens/tokens.css';
import '@codemonster-ru/ui-css/styles.css';
```

Vanilla applications load the shared styles in this order:

```html
<link rel="stylesheet" href="/vendor/codemonster-ui/css/tokens/tokens.css" />
<link rel="stylesheet" href="/vendor/codemonster-ui/css/css/styles.css" />
```

Keep the imported files beside each entry. `AssetPublisher` publishes the complete integrity-checked
graph.

## Props

| Prop       | Values                                                                                   | Default   | Behavior                                             |
| ---------- | ---------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------- |
| `variant`  | `primary`, `secondary`, `success`, `info`, `warn`, `help`, `danger`, `contrast`, `ghost` | `primary` | Visual action emphasis.                              |
| `size`     | `sm`, `md`, `lg`                                                                         | `md`      | Shared control height and spacing.                   |
| `type`     | `button`, `submit`, `reset`                                                              | `button`  | Native button type; ignored in link mode.            |
| `href`     | non-empty string or `null`                                                               | `null`    | A non-empty value selects native anchor mode.        |
| `iconOnly` | boolean                                                                                  | `false`   | Renders a square icon action.                        |
| `label`    | non-blank string                                                                         | omitted   | Supplies the accessible name required by `iconOnly`. |
| `block`    | boolean                                                                                  | `false`   | Fills the available inline width in standard mode.   |
| `disabled` | boolean                                                                                  | `false`   | Prevents button or link activation.                  |
| `loading`  | boolean                                                                                  | `false`   | Shows busy state and prevents activation.            |

Unknown safe attributes reach the semantic root. Consumer classes are appended after the stable
contract classes and deduplicated. Component-owned `type`, `href`, disabled, busy, and link ARIA
state cannot be overridden through the attribute bag.

## Slots

In standard mode, the required default slot supplies the visible label and accessible name. Optional `leading` and
`trailing` slots render inside fixed icon regions. Loading suppresses `leading`, shows an
`aria-hidden` spinner in its place, and keeps the label unchanged. Consumers must apply
`aria-hidden="true"` to decorative authored icons.

In icon-only mode, place the icon in the default slot and provide its accessible name through
`label`. The component hides the decorative icon from assistive technology.

## Vue

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { CmButton } from '@codemonster-ru/ui-vue';

const saving = ref(false);
</script>

<template>
  <CmButton type="submit" variant="primary" :loading="saving" data-testid="save">
    <template #leading><SaveIcon aria-hidden="true" /></template>
    Save
  </CmButton>

  <CmButton href="/docs" variant="ghost">Documentation</CmButton>

  <CmButton icon-only label="Search" variant="ghost">
    <SearchIcon />
  </CmButton>
</template>
```

Vue forwards native listeners to enabled roots. Disabled native buttons rely on browser behavior;
disabled links omit `href`, expose `role="link"` and `aria-disabled="true"`, and suppress the
consumer click handler.

## Vanilla HTML

Use the canonical HTML for [button](../../contracts/button/contract.md). Add `cm-button--block`
to fill the available width in standard mode. The
[icon-only fixture](../../contracts/button/cases/icon-only.html) shows the square form and its
required `aria-label`.

## Migrate from CmIconButton

Replace the old `CmIconButton` import and tags with `CmButton` and set `icon-only`. Pass the
existing `label` and keep the icon in the default slot. Set `variant="ghost"` explicitly if
the previous component relied on its default appearance. Use `@codemonster-ru/ui-css/button.css`
for a standalone stylesheet import.

To migrate from the historical `VfIconButton`, put the icon in the default slot and pass the
accessible name through `label`. Use the old `aria-label` or `title` value as the new label
when it describes the action.

## Forms and accessibility

- The default `type="button"` avoids accidental form submission; use `submit` explicitly.
- `name`, `value`, `form`, and other valid native attributes are forwarded in button mode.
- Loading uses native `disabled` plus `aria-busy="true"` and does not create a live region.
- Disabled links have no navigable `href` and are removed from normal link keyboard activation.
- Provide a non-empty visible label or a valid native accessible naming attribute in standard mode.
  In icon-only mode, provide a non-blank `label`.
- Focus indication and forced-color behavior come from the shared stylesheets.
