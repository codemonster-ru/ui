# Layouts

Layouts compose components into a page shell: its regions, their geometry, and the state deciding
whether a region is shown. They ship from [`@codemonster-ru/ui-layouts`](../../packages/layouts/README.md)
rather than `ui-vue`, because a layout is not a component and the two are worth naming apart.

## State lives in attributes

Vue and Vanilla expose layout state on the root as `data-cm-*` attributes. CSS uses those
attributes to render the initial server state and subsequent updates. Vanilla uses marked
controls such as `data-cm-mobile-sidebar-toggle` on the button and `data-cm-mobile-sidebar-close`
on the backdrop. Vue also exposes scoped slots and component ref methods for consumers composing
their own controls.

## AdminLayout

`CmAdminLayout` is an application shell: a collapsible sidebar, a header, page content, and an
optional footer. When the layout container is narrower than 64rem, the sidebar becomes a drawer.
Once enhanced, the drawer opens from the visible top edge of the layout over the header. The
backdrop covers the main column, and its controls leave the keyboard navigation order while the
drawer is open. The background stays at its scroll position while the drawer can scroll. Press
Escape or click the backdrop to close it and return focus to the toggle.
The desktop collapsed preference is preserved.

Use `defaultSidebarCollapsed` or `defaultMobileSidebarOpen` for an initial uncontrolled state.
Use `v-model:sidebar-collapsed` and `v-model:mobile-sidebar-open` when the parent owns state.
If you omit `id`, the component generates an SSR-safe ID for the sidebar and toggle. The
`brand`, `aside`, `header`, and default slots receive `isSidebarCollapsed`, `isSidebarCompact`,
`isMobileSidebarOpen`, and the corresponding collapse, expand, open, close, and toggle methods.
The `mobile-toggle` slot receives `mobileToggleAttrs` for `aria-label`, `aria-controls`, and
`aria-expanded`, along with `toggleMobileSidebar` and the open and close methods.

```vue
<script setup lang="ts">
import { CmAdminLayout } from '@codemonster-ru/ui-layouts';
import { CmNavMenu } from '@codemonster-ru/ui-vue';
import { ref } from 'vue';

const collapsed = ref(false);
const items = [{ value: 'dashboard', label: 'Dashboard', href: '/dashboard' }];
</script>

<template>
  <CmAdminLayout id="workspace" v-model:sidebar-collapsed="collapsed">
    <template #brand>Acme</template>
    <template #aside><CmNavMenu :items="items" value="dashboard" /></template>
    <template #header>Projects</template>
    Dashboard content
  </CmAdminLayout>
</template>
```

## Authentication and error layouts

`CmAuthLayout` renders a `main` with optional `brand`, `title`, `description`, and `footer` slots
around the default slot. Use the default slot for an application-owned form. `CmErrorLayout`
renders a `section` with `code`, `title`, `description`, and `actions` slots. Both accept `as`,
`title`, `description`, `fillViewport`, `centered`, and `surface`. `CmErrorLayout` also accepts
a string or numeric `code`. Slots take precedence over heading and description props.

```vue
<script setup lang="ts">
import { CmAuthLayout, CmErrorLayout } from '@codemonster-ru/ui-layouts';
</script>

<template>
  <CmAuthLayout title="Sign in">
    <template #brand>Acme</template>
    <form action="/sessions" method="post">
      <label for="email">Email</label>
      <input id="email" type="email" name="email" autocomplete="email" required />
      <button type="submit">Continue</button>
    </form>
    <template #footer><a href="/help">Account help</a></template>
  </CmAuthLayout>

  <CmErrorLayout :code="404" title="Page not found">
    <template #actions><a href="/">Go home</a></template>
  </CmErrorLayout>
</template>
```

Use the same headings, landmarks, and styling classes in [Auth page HTML](../../contracts/auth-layout/cases/default.html)
or [Error page HTML](../../contracts/error-layout/cases/default.html). Load `styles.css` or
`page-layouts.css` from `@codemonster-ru/ui-css` with the shared tokens. The layout itself requires
no JavaScript.

To theme Auth Layout in Vue or Vanilla, set the component's CSS custom properties on the
layout or a containing element. The panel defaults to a maximum width of 28rem and an
inset of 2.25rem. Below 30rem, it uses a 1.5rem inset and removes its border, radius, and shadow.

| Region        | Custom properties                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Layout        | `--cm-auth-layout-background`, `--cm-auth-layout-padding-block`                                                                          |
| Panel         | `--cm-auth-layout-panel-width`, `--cm-auth-layout-panel-gap`, `--cm-auth-layout-panel-padding`, `--cm-auth-layout-panel-padding-compact` |
| Panel surface | `--cm-auth-layout-panel-background`, `--cm-auth-layout-panel-border`, `--cm-auth-layout-panel-radius`, `--cm-auth-layout-panel-shadow`   |
| Header        | `--cm-auth-layout-header-gap`                                                                                                            |
| Title         | `--cm-auth-layout-title-font-size`, `--cm-auth-layout-title-line-height`                                                                 |
| Description   | `--cm-auth-layout-description-color`, `--cm-auth-layout-description-line-height`                                                         |
| Footer        | `--cm-auth-layout-footer-color`, `--cm-auth-layout-footer-line-height`                                                                   |

Error Layout uses a 3rem block inset and a 2.25rem panel inset with `surface` enabled. Its
custom properties work on the layout or a containing element in Vue and Vanilla.

| Region      | Custom properties                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout      | `--cm-error-layout-padding-block`                                                                                                                       |
| Panel       | `--cm-error-layout-panel-padding`, `--cm-error-layout-panel-radius`, `--cm-error-layout-panel-shadow`                                                   |
| Code        | `--cm-error-layout-code-font-size`, `--cm-error-layout-code-font-weight`, `--cm-error-layout-code-line-height`, `--cm-error-layout-code-letter-spacing` |
| Title       | `--cm-error-layout-title-font-size`, `--cm-error-layout-title-line-height`                                                                              |
| Description | `--cm-error-layout-description-color`, `--cm-error-layout-description-line-height`                                                                      |

## Standalone shell regions

Each region renders a semantic HTML element, forwards standard attributes, renders a default
slot, and accepts `as` to change its root when needed for the page's landmark structure.

| Vue component   | Default element and modifiers              | Vanilla HTML                                                    |
| --------------- | ------------------------------------------ | --------------------------------------------------------------- |
| `CmHeaderArea`  | `header` with `sticky` enabled             | [Header area](../../contracts/header-area/cases/default.html)   |
| `CmSidebarArea` | `aside` with default or plain `appearance` | [Sidebar area](../../contracts/sidebar-area/cases/default.html) |
| `CmContentArea` | `main` with `padded` enabled               | [Content area](../../contracts/content-area/cases/default.html) |
| `CmAsideArea`   | `aside` with default or plain `appearance` | [Aside area](../../contracts/aside-area/cases/default.html)     |
| `CmFooterArea`  | `footer`                                   | [Footer area](../../contracts/footer-area/cases/default.html)   |

Use `@codemonster-ru/ui-css/layout-areas.css` for these regions when you do not already load the
full stylesheet. The corresponding historical `Vf*` names also resolve in `ui-layouts`.

Place the regions directly inside a grid with matching `grid-template-areas` names
`header`, `sidebar`, `content`, `aside`, and `footer`. Set `grid-area` on a region if the grid uses
a different name or auto-placement. The sidebar scrolls when constrained by the grid. The aside
lets its contents overflow into the surrounding scroll container. Plain side regions have a
transparent surface and remove their inline divider.

The header uses `--cm-layout-header-height` (4rem by default) including its block padding
and border. Increase that height when the header contains taller or wrapping controls.
Set `--cm-layout-header-padding-block`, `--cm-layout-header-background`, and
`--cm-layout-header-border` to customize it. The sidebar and aside interiors and the padded
content region use `--cm-layout-area-padding-block` and `--cm-layout-area-padding-inline`.
The footer uses only the block padding property. Both properties default to 1rem.

## Responsive utilities

`useBreakpoint('md')` tracks a min-width query. Pass `{ direction: 'max' }` for the complementary
query or pass a numeric width directly. `useBreakpoints()` returns a record of all active widths,
and `useBreakpointValue({ base: 1, md: 2, xl: 3 })` selects the largest active override. Server
renders use the base value until a browser can evaluate the viewport.

`useCssVarBreakpoints()` reads numeric pixel, `em`, and `rem` values from the document root. It
uses a historical `--vf-breakpoint-*` override when provided, then the shared `--cm-breakpoint-*`
variable, then the numeric registry. All utilities are exported from `@codemonster-ru/ui-layouts`.

Vanilla markup: [admin-layout HTML](../../contracts/admin-layout/cases/default.html).

## AdminShell

`CmAdminShell` is a fixed administrative frame with a sticky topbar above a sidebar and workspace.
Set the existing `--cm-layout-header-height` token on the shell when its topbar has a custom height.
Before JavaScript runs, sticky sidebar placement and native focus scrolling use that declared
height. Include the topbar's padding in the value. If the topbar can wrap before enhancement,
declare enough clearance for the tallest expected layout.

After enhancement, the Vue adapter and Vanilla `shell-metrics` controller measure the rendered
topbar and update the clearance as it resizes. Use the same CSS property on the Vanilla
`.cm-admin-shell` element. If you register Vanilla controllers individually, register
`shell-metrics` with `createCmShellMetricsController`.

Use `:fill-viewport="false"` to size the frame to its content. Both `header-actions` and
`headerActions` are accepted as slot names.

```vue
<template>
  <CmAdminShell style="--cm-layout-header-height: 120px">
    <template #header>
      <div style="min-block-size: calc(120px - 2 * var(--cm-space-2))">Acme workspace</div>
    </template>
    <template #sidebar><a href="#reports">Reports</a></template>
    <h1 id="reports">Reports</h1>
    Workspace
  </CmAdminShell>
</template>
```

## AppShell

`CmAppShell` is the widest frame: header, subheader, sidebar, content, aside, and footer. `layout`
selects which regions exist — `content`, `sidebar-content`, or `sidebar-content-aside`.
When both side regions are present, give the two complementary landmarks distinct accessible
names with `sidebar-label` and `aside-label`. In Vanilla, set `aria-label` on each corresponding
`<aside>`. The labels are optional and only apply to rendered regions.

Use `sticky-header`, `sticky-sidebar`, and `sticky-aside` to opt into sticky placement.
`sticky-header` pins the header, subheader, and content subheader in order. The browser measures
the rendered header and subheader. The server render uses the declared `--cm-layout-header-height`
and `--cm-layout-subheader-height` tokens. On desktop, sticky side regions fill the visible height of
the body below any sticky bars. With a sticky header and a footer, the column surface extends to
the footer while short side content stays below the header. Side content scrolls inside its own
region when it exceeds the available space.

The default and `sidebar` slots receive `isSidebarCollapsed`, `collapseSidebar`, `expandSidebar`,
and `toggleSidebarCollapsed`. Vue and Vanilla also accept a button marked `data-cm-sidebar-toggle`.
Both implementations keep its `aria-expanded` in step with the root's `data-cm-sidebar-collapsed`.
On desktop the sidebar narrows to a rail, and on small screens it remains reachable above the content.

```vue
<script setup lang="ts">
import { CmAppShell } from '@codemonster-ru/ui-layouts';
import { ref } from 'vue';

const collapsed = ref(false);
</script>

<template>
  <CmAppShell layout="sidebar-content" sticky-header v-model:sidebar-collapsed="collapsed">
    <template #header>Acme</template>
    <template #sidebar>
      <button type="button" data-cm-sidebar-toggle :aria-expanded="!collapsed">Collapse</button>
    </template>
    Dashboard content
  </CmAppShell>
</template>
```

Vanilla markup: [app-shell HTML](../../contracts/app-shell/cases/default.html).

Register both controllers, since the root names both: `app-shell` collapses the sidebar and
`shell-metrics` measures the sticky regions.

## DocumentLayout

`CmDocumentLayout` is the reading counterpart: header, subheader, chapter sidebar, body, a
contextual aside, and footer. It has no state of its own, so it names only `shell-metrics`.
`layout` defaults to `content`. Use `sidebar-content` for chapter navigation at `lg` and wider, or
`sidebar-content-aside` to also show a contextual aside at `xl` and wider. Both side slots are optional,
and the main column uses any space they leave free.

The `subheader` slot appears below the header, and `content-subheader` appears above the body. Set
`sticky-header` to pin the three bars in order while scrolling. Use `sticky-sidebar` and
`sticky-aside` to let the side regions stick and scroll independently. Set `edge-notches` to decorate
the edges of the header and footer, and `fill-viewport` to extend a short document to the viewport height.

```vue
<script setup lang="ts">
import { CmDocumentLayout } from '@codemonster-ru/ui-layouts';
</script>

<template>
  <CmDocumentLayout layout="sidebar-content-aside" sticky-header sticky-sidebar>
    <template #header>Guide</template>
    <template #sidebar>Chapters</template>
    <template #aside>On this page</template>
    Body
  </CmDocumentLayout>
</template>
```

Vanilla markup uses the same [DocumentLayout HTML contract](../../contracts/document-layout/cases/default.html).
Place side content inside the `__sidebar-inner` and `__aside-inner` elements so the columns span the
article while their contents can scroll. Remove a region's `--header-static`, `--sidebar-static`, or
`--aside-static` modifier to make it sticky. Set `--cm-document-layout-viewport-height` when an enclosing
scroll area needs a smaller height for its sticky regions.

## SetupLayout

`CmSetupLayout` is a centred panel for one step of a setup or onboarding flow, with a heading, body
and actions. Enter advances and Escape goes back.

The `next` and `back` events in Vue provide the original keyboard event. A key's default action is
cancelled only when Vue has a listener for that navigation event. The aside defaults to `left`.

The Enter rule is worth knowing, because a wizard that steals the key is worse than one that never
offered the shortcut. Enter advances from a single-line text field or from ordinary content, and is
left alone in a textarea, a select, a contenteditable region, and on a button or link that is
already about to act on it. That rule lives in the shared core, so both implementations agree on where the
shortcut applies.

```vue
<template>
  <CmSetupLayout title="Create your workspace" description="This takes a minute." @next="submit" @back="cancel">
    <CmField id="name" label="Workspace name"><CmInput id="name" /></CmField>
    <template #actions><CmButton @click="submit">Continue</CmButton></template>
  </CmSetupLayout>
</template>
```
