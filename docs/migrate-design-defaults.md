---
title: 'Migrate to the new design defaults'
description: 'Adapt custom themes, control geometry, and shared assets to the new CodeMonster UI defaults'
---

# Migrate to the new design defaults

The Neutral Graphite presets in this source checkout use gray surfaces and accents, graphite primary
actions in light mode, light primary actions in dark mode, and a more compact medium control size on
desktop. Existing color, typography, and geometry roles keep their names. Success, Warning, Danger,
Info, and Help retain their distinct semantic colors.

## Check layout and typography

The pixel values below assume a 16 px root font. A control with long content can need more space than
its minimum.

| Role                                                | Previous default                         | New default                                                                                                                       |
| --------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Medium control minimum                              | 36 px                                    | 32 px by default, 36 px at widths up to 680 CSS px or when a coarse pointer is available                                          |
| Medium Button and field text                        | 16 px                                    | 14 px on desktop. Editable Input and Textarea use at least 16 px at widths up to 680 CSS px or when a coarse pointer is available |
| Body and supporting text roles                      | 16 px body                               | 14 px body and form labels, 12 px captions, field help, and status badges                                                         |
| Surface, control, tight control, and overlay radius | 12, 10, 8, and 14 px                     | 10, 8, 6, and 14 px                                                                                                               |
| Shared keyboard outline                             | 1 px                                     | 2 px with a 2 px offset                                                                                                           |
| Surface and overlay elevation                       | Subtle surface shadow and overlay shadow | Flat ordinary surfaces and a theme-specific overlay shadow                                                                        |

The larger target also applies to a touchscreen on a device whose primary pointer is a mouse or trackpad.

Review control alignment, row and toolbar heights, sticky offsets, and clipping around focusable
elements. Replace fixed dimensions measured against the old defaults with sizing tokens or flexible
layout. Test wrapped labels, narrow screens, and enlarged text. Spacing, icon sizes, and motion
durations retain their existing values.

Apply this class to a theme boundary that still needs the previous medium dimensions and text sizes.
Load these declarations after the shared styles and repeat the class at explicit nested boundaries
where the same metrics should apply.

```css
.comfortable-controls {
  --cm-control-height-md: 2.25rem;
  --cm-control-font-size-md: 1rem;
  --cm-text-body-font-size: 1rem;
  --cm-text-label-font-size: 1rem;
}
```

Set `--cm-radius: 0.75rem` and `--cm-radius-overlay: 0.875rem` together to restore the previous
12 px surface, 10 px control, 8 px tight control, and 14 px overlay radii at a 16 px root. Review the
surface and overlay shadow roles separately. [Geometry tokens](./tokens/getting-started.md#design-tokens)

### Update TypeScript constraints

The exported constants carry literal values. `typeof cmSizingTokens.controlHeightMd` changes from
`'2.25rem'` to `'2rem'`, and `typeof cmControlTokens.focusRingWidth` changes from `'1px'` to `'2px'`.
Check inferred constraints built from `controlFontSizeMd`, `textBodyFontSize`,
`radius`, `radiusOverlay`, `shadowSurface`, and `shadowOverlay` as well. For application settings
that accept CSS values, use a public type such as `CmSizingTokens['controlHeightMd']` or
`CmControlTokens['focusRingWidth']`. Use `CmTypographyTokens`, `CmRadiusTokens`, `CmShadowTokens`, or
`CmThemeTokens` for the corresponding maps. [TypeScript overrides](./tokens/getting-started.md#typescript-consumption)

## Update changed component APIs and defaults

The following changes are part of the proposed 3.0.0 package set. Review application code and copied
HTML before upgrading.

- Replace `CmIconButton` with `CmButton` using `iconOnly` and a non-blank accessible `label`.
  The historical `VfIconButton` export and component subpath are also removed. In Vanilla, use the
  shared Button icon-only markup. [Button contract](../contracts/button/contract.md#icon-only-mode)
- Remove `variant="pills"` from MenuBar and the `cm-menu-bar--pills` class from Vanilla markup.
  MenuBar uses the shared default appearance. Other navigation components retain their own variants.
- Tabs now defaults to the framed appearance. Set `variant="underline"` in Vue or add
  `cm-tabs--underline` to the Vanilla root to retain the underline appearance.
- AppShell uses an expanded sidebar and aside width of 18 rem, constrained by the available
  width. Review custom shell dimensions and scroll regions. The collapsed sidebar size is unchanged.

## Keep your accent colors

The gray `--cm-palette-primary-*` defaults feed the link, focus, and selection roles. Applications can
still supply a custom accent palette or override those semantic roles directly. A 2.x palette override
could also change the filled primary action. Assign the action roles explicitly to retain branded
fills. Use native underlined links or `underline="always"` on `CmLink` for links within prose so
readers can recognize them independently of color.

Add `brand-accent` to an explicit light or dark theme boundary to set links, focus, and selection.
These semantic overrides keep the default primary action colors.

```css
.brand-accent[data-cm-theme='light'] {
  --cm-color-text-link: #563d84;
  --cm-color-text-link-hover: #47316f;
  --cm-color-text-link-active: #392659;
  --cm-color-focus-ring: #6849a2;
  --cm-color-border-focus: #6849a2;
  --cm-color-background-surface-selected: #f2ecff;
  --cm-color-background-surface-selected-hover: #eae0fd;
  --cm-color-background-surface-selected-active: #e0d2fb;
  --cm-color-selected-foreground: #422b75;
}

.brand-accent[data-cm-theme='dark'] {
  --cm-color-text-link: #d9c7ff;
  --cm-color-text-link-hover: #e8daff;
  --cm-color-text-link-active: #f1e7ff;
  --cm-color-focus-ring: #c9aaff;
  --cm-color-border-focus: #c9aaff;
  --cm-color-background-surface-selected: #34264f;
  --cm-color-background-surface-selected-hover: #3c2c5b;
  --cm-color-background-surface-selected-active: #453468;
  --cm-color-selected-foreground: #e8daff;
}
```

### Set branded primary actions

Add `brand-actions` to a theme boundary for branded control fills. The foreground is shared by
the normal, hover, and active fills. The subtle appearance has its own foreground and background.

```css
.brand-actions[data-cm-theme='light'] {
  --cm-color-interactive-primary-background: #563d84;
  --cm-color-interactive-primary-hover-background: #47316f;
  --cm-color-interactive-primary-active-background: #392659;
  --cm-color-interactive-primary-foreground: #fff;
  --cm-color-interactive-primary-subtle-background: #f2ecff;
  --cm-color-interactive-primary-subtle-foreground: #422b75;
  --cm-color-interactive-primary-border: #6849a2;
}

.brand-actions[data-cm-theme='dark'] {
  --cm-color-interactive-primary-background: #e1d1ff;
  --cm-color-interactive-primary-hover-background: #d3bdff;
  --cm-color-interactive-primary-active-background: #c8aaff;
  --cm-color-interactive-primary-foreground: #241738;
  --cm-color-interactive-primary-subtle-background: #34264f;
  --cm-color-interactive-primary-subtle-foreground: #e8daff;
  --cm-color-interactive-primary-border: #c9aaff;
}
```

### Keep custom neutral surfaces

AppShell now fills its frame and plain content with the canvas role. Its navigation regions,
header, and footer use the subtle surface role. Card and standard content surfaces use the
ordinary surface, while dialogs, menus, and popovers use the elevated surface. Review overrides
for these roles and the decorative divider separately from interactive control borders. Filled
alerts and badges use the decorative divider while their intent colors remain in their content
and background. Outline badges keep their intent border.

When replacing the `--cm-palette-neutral-*` scale, set `--cm-color-background-surface-active`
explicitly in the light theme and `--cm-color-background-surface-hover` in the dark theme if those
states should follow your custom surfaces. These two roles use fixed semantic values so nested color
mixes render reliably in WebKit. Check secondary and ghost actions, field actions, and striped
tables when changing either role.

Load app overrides after the shared styles. Keep each foreground legible across all of its
backgrounds, including hover and active. Check borders and keyboard focus against the adjacent
surface. Check selected, checked, and disabled controls in both themes because components share
these roles.

For a system-following document, apply the light overrides on the root. Add the dark overrides
under `@media (prefers-color-scheme: dark)` on `:root:not([data-cm-theme='light'])`. Keep the
explicit dark selector for dark mode on a light system. Explicit nested light and dark boundaries
can use the selectors shown above. Set the initial theme attribute in SSR so the correct styles
apply on first paint, including with JavaScript disabled. [Theme selection and persistence](./recipes/theme-switch.md)

## Review resizable tables

Existing resizable DataTables gain a **Column widths** disclosure after enhancement. It adds a Tab
stop and uses the existing width limits and resize events when a user applies a width. Upgrade Runtime
and CSS together so the editor follows the table's loading and focus behavior. Localize the labels
through `actionLabels.widthEditor` on `CmDataTable`, `labels.widthEditor` on `VfDataTable`, or the
`data-cm-data-table-width-editor-*` attributes in Vanilla. [Resizing and labels](./components/data-tables.md#resizing-columns)

`scrollRegionLabel` lets Vue Table and DataTable users focus a named horizontal scroll viewport. In
Vanilla, add `role="region"`, `tabindex="0"`, and `aria-label` to the scroll wrapper when the viewport
needs its own Tab stop. Keep the table caption for the table's name. [Keyboard scrolling](./components/data-tables.md#keyboard-scrolling)

## Use a matching package set

The table describes the proposed npm package set for CodeMonster UI 3.0.0. Published versions are
still on the 2.x line.
To evaluate this checkout now, [build and install its local archives together](./getting-started.md#install-a-local-20-build)
in a test copy of your application. The archive versions come from that checkout's manifests.

| Package                              | Published 2.x | Proposed set | Proposed dependency and peer ranges                                                              |
| ------------------------------------ | ------------- | ------------ | ------------------------------------------------------------------------------------------------ |
| `@codemonster-ru/ui-tokens`          | `2.0.2`       | `3.0.0`      | —                                                                                                |
| `@codemonster-ru/ui-css`             | `2.0.2`       | `3.0.0`      | Tokens `^3.0.0`                                                                                  |
| `@codemonster-ru/ui-utilities`       | `2.0.2`       | `3.0.0`      | Tokens `^3.0.0`                                                                                  |
| `@codemonster-ru/ui-runtime`         | `2.0.2`       | `3.0.0`      | Floater `^1.0.11`                                                                                |
| `@codemonster-ru/ui-vue`             | `2.0.2`       | `3.0.0`      | Tokens and Runtime `^3.0.0`, Floater `^1.0.11`. Peers CSS `^3.0.0`, Icons `^2.0.0`, Vue `^3.5.0` |
| `@codemonster-ru/ui-layouts`         | `2.0.3`       | `3.0.0`      | Tokens and Runtime `^3.0.0`. Peers CSS and UI Vue `^3.0.0`, Vue `^3.5.0`                         |
| `@codemonster-ru/ui-icons`           | `2.0.3`       | `2.0.3`      | —                                                                                                |

### Upgrade npm and copied assets

Once the proposed versions are available, use `npm install --save-exact` with the matching package
versions to update every UI dependency your application uses in one lockfile change. CSS-only
applications use Tokens and CSS. Interactive Vanilla adds Runtime. Vue adds its adapter and the
Icons peer, and installs Runtime through the adapter. Include Layouts and [Utilities](./css/utilities.md)
when your application uses them. Keep `tokens.css` before the shared stylesheets, and preserve the
[complete CSS directory structure](./css/getting-started.md#link-tags-and-copied-assets) when copying
files. Utilities includes the optional `cm-skip-link` class for a [skip link with a focusable destination](../contracts/link/contract.md).

Keep the current lockfile and deployed asset directory before updating. Build the application with
the new lockfile, verify the styles, theme overrides, and interactive controls, then deploy the
matching build and assets together. To roll back, reinstall from the saved lockfile and restore the
previous build and its complete asset directory together.

### Upgrade a Razor application

The Razor project schedules and qualifies its migration after CodeMonster UI 3.x is published. Its
asset cohort pins the upstream contract revision, exact registry package versions, and package
integrity digests. Once the Razor project qualifies and publishes its Composer release for that
cohort, install the exact compatible `codemonster-ru/ui-razor` version. Publish its bundled resources
with the [package asset publisher](https://github.com/codemonster-ru/ui-razor/blob/v2.0.0/README.md#assets)
into a new immutable directory. Link `css/tokens/tokens.css` before `css/css/styles.css`, then link
optional utilities and your theme overrides. Interactive pages use the runtime module from the same
bundle. Verify the generated catalog and asset URLs before switching to the new directory. To roll
back, restore the previous Composer lockfile, templates, and immutable asset directory together.
