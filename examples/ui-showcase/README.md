# CodeMonster UI showcase

The Vue and Vanilla showcases are local development tools for inspecting components, states, and
layouts on both adapters.

From the repository root, run `npm ci` once. For development, `npm run dev` opens Vue at
[127.0.0.1:5177](http://127.0.0.1:5177) and updates the browser when showcase files or UI sources
change. `npm run dev:vanilla` opens Vanilla at [127.0.0.1:5178](http://127.0.0.1:5178) and
regenerates the development site on changes to its inputs.

To inspect the production builds, run `npm run build:showcase` followed by `npm run preview` for
Vue, or `npm run build:vanilla` followed by `npm run preview:vanilla` for Vanilla. These preview
servers serve existing output on ports 4173 and 4174. To override a port, pass it after `--`,
for example `npm run preview -- --port 4200`.

The Vue workspace also exposes `dev`, `build`, and `preview` in the VS Code NPM Scripts panel.
Its `build` assumes the npm packages are already built; the root `build:showcase` handles both steps.

Both showcases open on **Core** and use the same navigation.

- **Core** (`/` and `/core/`) groups related component variants together. Scroll down for interactive examples of
  sizes, colors, and states.
- **Layouts** (`/layouts/`), **Colors** (`/colors/`), and **Icons** (`/icons/`) are direct header
  links. The links scroll horizontally when they need more room.

Each page keeps its examples visible as you scroll. See the [developer guides](../../docs/index.md)
for API details and integration instructions.
The header switches between light and dark. Use **Theme** in Core to return to the system
preference. Choose a preview width on **Layouts** to inspect narrow, tablet, and desktop compositions.

Both production builds emit directory indexes for known routes. Serve `examples/ui-showcase/dist`
at the origin root or `examples/vanilla/dist` at the origin root or a subdirectory. Serve the
`index.html` for each known directory and keep automatic directory listings disabled.

Each component has one section. `examples/shared/showcase-cases.mts` combines paired contract cases
with additional combinations and removes repeated configurations. Both showcases consume that
ordered matrix. Vue mounts the published components. The Vanilla build renders their HTML at
build time and connects the published JavaScript controllers in the browser.

Add an example when it shows a distinct appearance, state, animation, or interaction. Keep API-only
coverage in component tests and contracts. Use library components
inside composed examples and keep styling on the showcase shell. Dialogs, drawers, and palettes
open from their own buttons so their native backdrop, keyboard behavior, and focus can be inspected.
The existing resizable workspace previews still provide a separate viewport for package media queries.

Both showcases show Confirm Dialog compositions in **Modals and Commands**.

## Public examples and application recipes

The catalog renders the published components, controllers, tokens, fonts, and CSS. Put sample
widths and scroll containers on surrounding elements. Components own their popup layers.
Use the component's props, attributes, documented CSS custom properties, and events for its
appearance and behavior. The Colors swatches apply the displayed tokens to ordinary HTML.
Navigation and icon search and copy are features of the showcase application. Overlay
launchers and layout switches place a native `span` in the public label slot, with
`white-space: normal` and `overflow-wrap: anywhere` to wrap application copy. The loading
invoice caps its native viewport at `22rem` and uses public font tokens on its native heading.
These elements carry `data-showcase-application-content` in the example source.

The Core source shows how the examples handle form validation, menu selection, loading, table
data and confirmation. See the [shared examples](../shared/showcase-cases.mts), [Vue confirmation
example](src/ConfirmDialogExamples.vue), and [Vanilla interactions](../vanilla/showcase.js).

`npm run check:showcase-consumer-parity` builds temporary copies with exact contract fixtures
for comparison against independently installed packages. The verification copies include a base
example for each application shell and links to its recipe source, including Vanilla HTML.

Layouts shows one resizable **Application recipe** preview per shell for visual review. These
previews include application data, CSS, and interactions. The Vue source uses explicit public
imports in `layout-example.ts` and `LayoutExample.vue`. The Vanilla recipe uses the rendered HTML, the same application CSS,
and the DOM controllers registered by `runtime.mjs`. For a standalone Vanilla application,
install the public packages and load their token, font, and component styles in the order
shown in the HTML. Bundle `runtime.mjs` as browser ESM at `runtime.js` so the relative import
in `layout-example.js` can resolve it. Mount the public controllers, load the recipe CSS,
and adapt the example's inputs, events, and data to the application. The parent frame's width picker, resizing, and theme synchronization
are preview controls.
