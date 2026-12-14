# CodeMonster UI project engineering

Apply the generated Engineering workflow and its UI profile together with the existing [contribution guide](../CONTRIBUTING.md), [architecture](../ARCHITECTURE.md), and [security policy](../SECURITY.md). Use the [canonical component contracts](../contracts/README.md) and the project sources below to identify mandatory checks and evidence for the affected surface.

## Project sources and preservation checks

| Existing guarantee | Project source | Preservation check |
| --- | --- | --- |
| Visual consistency, design tokens, theme and CSS ownership | [Tokens](../packages/tokens/README.md), [CSS package](../packages/css/README.md), [theme subsystem](architecture/theme-subsystem.md), [browser and CSS support](architecture/browser-and-css-support.md) | Verify design-token and selector contracts. For affected visuals, inspect rendered states at relevant viewports, in light and dark themes, and in LTR and RTL. |
| Public component APIs and cross-package compatibility | [Component API conventions](architecture/component-api-conventions.md), [package boundaries](architecture/package-boundaries.md), [package topology and releases](architecture/package-topology-and-releases.md), [canonical contracts](../contracts/README.md) | Verify the existing exports, package dependency direction, significant DOM and expected consumer behavior. Follow the established public contract change process when authorized. |
| Vue and Vanilla parity, SSR-first rendering and progressive enhancement | [Platform support](architecture/platform-support.md), [rendering strategy](architecture/rendering-strategy.md), [component state model](architecture/component-states.md) | Compare affected adapters and states. Verify the native no-JavaScript baseline, framework hydration without warnings, stable IDs and preserved initial state where applicable. Cross-framework hydration remains unsupported. |
| Keyboard navigation, focus, semantics and ARIA | [Accessibility requirements](architecture/accessibility-requirements.md) | Verify keyboard and focus behavior and relevant semantic relationships. Record actual browser and native assistive technology coverage separately. |
| Runnable examples, showcase and documentation | [Showcase guide](../examples/ui-showcase/README.md), [contribution verification](../CONTRIBUTING.md#make-and-verify-a-change) | Check the relevant examples and both showcase integrations where applicable. Include documentation changes with an authorized public contract change. |
| Browser behavior, approved visual evidence and native acceptance | [CI visual job](../.github/workflows/ci.yml), [reference visual quality](verification/reference-visual-quality.md), [native acceptance and current release limits](release/QUALITY_GATES.md) | Capture exact candidate, adapter, browser, viewport, theme, direction and component states. Preserve existing thresholds and accepted references. Keep historical readiness statuses tied to their own evidence. |
| Clean consumers and release integrity | [CI workflow](../.github/workflows/ci.yml), [release checklist](release-checklist.md), [tagged release workflow](../.github/workflows/release-from-tag.yml) | Keep package contract, package budget, packaging, clean install, packed consumer, tree-shaking and audit checks. Preserve npm release order, Trusted Publishing and provenance requirements. |

## Evidence and gate rules

Keep the existing CI and release gates in force. Diagnose a mismatch against the exact candidate and accepted control before proposing any snapshot or reference update. An intentional, justified visual change needs before-and-after evidence and the applicable independent approval. Do not lower visual regression thresholds, disable failing tests or bypass required checks to accept a candidate.

OpenAI-inspired Design System Evolution covers the core npm library and its Vue and Vanilla
showcases. The owner's visual acceptance for CodeMonster UI 3.0.0 covers those two showcases.
Razor Gallery acceptance, adapter qualification, and Composer publication follow the Razor release
cycle. Plan Razor adoption or migration for a published UI cohort as its own consumer task.
Preserve external consumer results with their exact package cohort and route findings to the owning
project using the [package boundaries](architecture/package-boundaries.md#integration-ownership).

Visual acceptance requires inspecting the actual rendering against the supplied design and component criteria. Screenshot parity, automated tests and a green CI result are supporting evidence. Native assistive technology acceptance requires observed native reader interaction, speech, focus and state on the required environment. Record any unexercised environment as NOT TESTED and preserve any existing release blocker until its controlling gate is satisfied. See [final readiness](release/FINAL_READINESS.md) and the [manual assistive technology acceptance](verification/codemonster-ui-2.0-rc.2.md#manual-assistive-technology-acceptance) for the applicable product records.

The configuration pilot uses an isolated checkout and disposable fixtures for UI design, implementation and verification exercises. Keep product sources, approved fixtures, snapshots, thresholds, checks and release definitions outside the configuration diff. The pilot permits a configuration pull request for owner review. Merge, tagged publication and changes to product release status require separate authorization.
