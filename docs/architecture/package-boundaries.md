# CodeMonster UI package boundaries

Status: Accepted  
Date: 2026-08-11  
Roadmap item: `CMUI-004`

## Decision

CodeMonster UI separates a framework-independent shared kernel from thin platform adapters. The
component contract and canonical HTML are the sources of truth; no platform implementation owns
the public semantics of a component.

There is no generic `ui-core` package. A broad core would hide unrelated responsibilities and tend
to accumulate platform abstractions. Shared code is published only when it has one clear runtime or
distribution responsibility.

## Shared kernel ownership

| Package or repository area | Owns                                                                       | Must not own                                                 |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Component contracts        | Props, slots, states, canonical HTML, accessibility, behavior fixtures     | Framework source code or package wiring                      |
| `ui-tokens`                | Token schemas, theme data, CSS-variable generation, breakpoint definitions | Component markup, DOM access, or framework APIs              |
| `ui-css`                   | Foundation CSS, semantic component CSS, selectors, visual states           | Component state management or framework imports              |
| `ui-utilities`             | Generated token-backed utility classes                                     | Semantic component behavior or framework integrations        |
| `ui-icons`                 | Canonical icon data, metadata, raw SVG rendering primitives                | Platform component lifecycles                                |
| `ui-runtime`               | Optional DOM controllers, lifecycle, events, focus, keyboard behavior      | Server rendering, virtual DOM adapters, or component styling |

Component contracts are repository-owned test and documentation inputs initially. They do not
become a public runtime package until at least two concrete consumers need the same executable API.

## Integration ownership

| Integration  | Owns                                                                             |
| ------------ | -------------------------------------------------------------------------------- |
| `ui-vue`     | Vue components, props, events, slots, and SSR rendering                          |
| `ui-layouts` | Vue page layouts, shells, their regions, and responsive behavior                 |
| Vanilla HTML | Template markup and application state, with optional enhancement by `ui-runtime` |

Both integrations implement the same significant DOM, shared classes, native attributes, ARIA
state, and behavior contract. Use the platform's normal bindings to connect application state.

The JavaScript parity tests compare Vue with the canonical HTML fixtures in `contracts/`. Behavior
tests enhance those fixtures with `ui-runtime`.

[CodeMonster UI Razor](https://github.com/codemonster-ru/ui-razor) is an independent Composer
consumer. Its PHP adapter renders the public canonical HTML. Razor builds its asset bundle from
pinned public CSS, Tokens, Runtime, Utilities, and Icons packages for shared styles, behavior,
and icon data. The distribution cohort also pins `@codemonster-ru/floater.js` separately as a
Runtime dependency. Vue and Layouts are verification references in the pinned cohort.
The Razor project owns its PHP SSR, layouts, asset cohort, Gallery, verification, and Composer
release. See the [layout line decision](./layout-line-ownership.md) and
[current platform support](./platform-support.md).

Fix defects in shared public contracts in the owning CodeMonster UI package, including defects
first found by a Razor consumer. Resolve PHP adapter and Razor verification defects in the
Razor project.

## Showcase and independent consumer

An uncustomized component example is a public integration. Its rendered component and its
interaction state must be reproducible with the documented imports, markup or adapter API, props,
slots, and theme. The same requirement applies to a component nested in a composition.

- The published packages own component appearance, semantics, and interaction. Fix a defect in
  the layer that owns the affected contract. Preserve optional imports and SSR behavior.
- Showcase owns its navigation, documentation, example placement, and preview viewports. A
  container can constrain the available width or select a direction, theme, or breakpoint.
  Its private styles and helpers must not change the component's typography, tokens, internal
  layout, focus, accessibility state, or transitions.
- A customized application recipe identifies itself beside the preview. Keep the code needed
  to reproduce it and a separate example of the underlying components in the verification build
  or documentation. State which assets, public configuration, CSS, and application handlers
  contribute to the result. The normal catalog shows one preview per application shell.
  A recipe label alone does not exempt undocumented adjustments.
- The independent test app installs the packed candidate outside the workspaces. It consumes
  public entries and shared declarative contracts. Showcase CSS, JavaScript, rendered markup,
  and source aliases are outside its dependency boundary.

Add or update canonical cases when introducing a component, region, or supported state. Use the
same case in Showcase and the independent app when it represents the same public configuration.
Place unrelated demo formatting outside the component region. Test overrides through the
computed cascade as well as explicit selectors. Inheritance, custom properties, global rules,
portal placement, and layout context can alter a component without targeting its classes.

## Dependency direction

```text
component contracts
        |
        +--> ui-tokens --> ui-css
        |       |
        |       +-------> ui-utilities
        |
        +--> ui-icons
        +--> ui-runtime
        |
        +--> ui-vue ---------> Vue applications
        +--> ui-layouts -----> Vue applications
```

The arrows express design and package dependencies from source to consumer. Adapters may consume
shared packages but shared packages must never import adapters.

Additional rules:

- `ui-layouts` can compose Vue components and declares `ui-vue` as a peer;
- `ui-css` may consume generated token artifacts but does not require a JavaScript runtime in the
  browser;
- `ui-runtime` operates on the canonical HTML contract and does not render application content;
- framework packages remain peer dependencies of their matching adapter;
- internal pure helpers stay local until repeated ownership provides evidence for extraction.

## Rendering and behavior ownership

Static and server-rendered components need no shared JavaScript. Interactive components define a
behavior contract independently from any adapter:

- Vanilla templates render canonical HTML and opt into `ui-runtime` controllers;
- Vue components and layouts implement state with Vue primitives;
- native adapters may reuse framework-independent algorithms, but not DOM controllers that compete
  with the framework lifecycle;
- all implementations run the same meaningful state, keyboard, focus, and ARIA scenarios.

This design shares behavior semantics without forcing one framework's lifecycle onto another.

## Prohibited shortcuts

- Do not treat the existing Vue component as the canonical component specification.
- Do not generate adapter source directly from Vue files.
- Do not require Vue for CSS-only or Annabel consumers.
- Do not add fallback aliases for new `cm` APIs solely to preserve `vf` names.
- Do not extract a shared abstraction before its responsibility and consumers are demonstrated.

## Current VueForge relationship

Existing VueForge packages remain unchanged until their migration work is explicitly scheduled.
They are source material, not the target dependency graph:

- the existing theme package informs `ui-tokens`;
- Core component CSS informs `ui-css`;
- Core Vue components inform `ui-vue` without defining the cross-platform contract;
- the icon catalog informs the framework-independent `ui-icons` representation;
- existing layouts, CodeBlock, and Playground are reviewed only in their roadmap phases.

## Consequences

- Cross-platform work begins by defining contracts and shared artifacts, then adds adapters.
- A platform-specific need remains in its adapter unless it changes the approved shared contract.
- CSS-only HTML and Annabel remain first-class consumers without frontend framework dependencies.
- Package dependency checks can enforce a small, acyclic public architecture.
