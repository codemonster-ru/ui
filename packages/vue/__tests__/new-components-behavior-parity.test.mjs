import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const browser = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, {
  Element: browser.window.Element,
  HTMLElement: browser.window.HTMLElement,
  HTMLInputElement: browser.window.HTMLInputElement,
  Node: browser.window.Node,
  SVGElement: browser.window.SVGElement,
  document: browser.window.document,
  window: browser.window,
});

const { mount } = await import('@vue/test-utils');
const { h, nextTick } = await import('vue');
const components = await import('../dist/index.js');
const layouts = await import('../../layouts/dist/index.js');
const runtime = await import('../../runtime/dist/index.js');

const contractsDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../../contracts');

/**
 * Each entry says how to reach what a scenario names, on either platform. The scenario stays
 * abstract so the same steps drive the Vue component and the controller running on the canonical
 * markup: testing the two apart can never show that they agree.
 *
 * `events` maps a scenario's event name to what each adapter calls it. The names differ by
 * convention rather than by accident — Vue emits `next`, the DOM dispatches `cm:setup-layout-next` —
 * and the mapping is what lets a scenario count an event without picking a side.
 */
const suites = {
  'admin-layout': {
    component: layouts.CmAdminLayout,
    controller: ['admin-layout', runtime.createCmAdminLayoutController],
    root: '.cm-admin-layout',
    targets: { 'mobile-toggle': '[data-cm-mobile-sidebar-toggle]' },
    snapshot: (root) => ({
      drawer: root.getAttribute('data-cm-mobile-sidebar-open'),
      collapsed: root.getAttribute('data-cm-sidebar-collapsed'),
      expanded: root.querySelector('[data-cm-mobile-sidebar-toggle]')?.getAttribute('aria-expanded'),
    }),
  },
  'app-shell': {
    component: layouts.CmAppShell,
    controller: ['app-shell', runtime.createCmAppShellController],
    root: '.cm-app-shell',
    targets: { 'sidebar-toggle': '[data-cm-sidebar-toggle]' },
    snapshot: (root) => ({
      collapsed: root.getAttribute('data-cm-sidebar-collapsed'),
      expanded: root.querySelector('[data-cm-sidebar-toggle]')?.getAttribute('aria-expanded'),
    }),
  },
  'document-layout': {
    component: layouts.CmDocumentLayout,
    controller: ['shell-metrics', runtime.createCmShellMetricsController],
    root: '.cm-document-layout',
    targets: {},
    // jsdom reports every element as zero-height, which is exactly the case worth pinning: with
    // nothing measurable the controller must leave the declared offsets alone rather than collapse
    // the layout to 0px.
    snapshot: (root) => ({
      header: root.style.getPropertyValue('--cm-sticky-header-offset').trim(),
      top: root.style.getPropertyValue('--cm-sticky-top-offset').trim(),
    }),
  },
  'column-chooser': {
    component: components.CmColumnChooser,
    controller: ['popover', runtime.createCmPopoverController],
    additionalController: ['column-chooser', runtime.createCmColumnChooserController],
    root: '.cm-column-chooser',
    targets: {
      'all-columns': '[data-cm-column-chooser-all]',
      'column-owner': '[data-cm-column-chooser-key="owner"]',
      panel: '.cm-column-chooser__panel',
      trigger: '.cm-column-chooser__trigger',
    },
    events: {
      'column-chooser-visible-columns-change': {
        dom: 'cm:column-chooser-visible-columns-change',
        vue: 'visibleColumnsChange',
      },
    },
    snapshot: (root) => ({
      expanded: root.querySelector('.cm-column-chooser__trigger')?.getAttribute('aria-expanded'),
      hidden: root.querySelector('.cm-column-chooser__panel')?.hidden,
      checked: [...root.querySelectorAll('input[type="checkbox"]')].map((input) => input.checked),
      mixed: root.querySelector('[data-cm-column-chooser-all]')?.indeterminate,
    }),
  },
  'menu-bar': {
    component: components.CmMenuBar,
    controller: ['menu-bar', runtime.createCmMenuBarController],
    root: '.cm-menu-bar',
    targets: {
      'branch-first': '[data-cm-menu-bar-branch]',
      'submenu-first': '.cm-menu-bar__submenu',
      'first-command': '[data-cm-menu-bar-value="new"]',
      'nested-branch': '[data-cm-menu-bar-branch="recent"]',
      'nested-command': '[data-cm-menu-bar-value="report"]',
      help: '[data-cm-menu-bar-value="help"]',
    },
    snapshot: (root) => ({
      expanded: [...root.querySelectorAll('[data-cm-menu-bar-branch]')].map((b) => b.getAttribute('aria-expanded')),
      hidden: [...root.querySelectorAll('.cm-menu-bar__submenu')].map((s) => s.hidden),
      active: root.querySelector('[aria-current="page"]')?.getAttribute('data-cm-menu-bar-value') ?? null,
      tabStops: [...root.querySelectorAll('[role="menuitem"][tabindex="0"]')].map(
        (item) => item.dataset.cmMenuBarBranch ?? item.dataset.cmMenuBarValue,
      ),
    }),
  },
  'nav-menu': {
    component: components.CmNavMenu,
    controller: ['nav-menu', runtime.createCmNavMenuController],
    root: '.cm-nav-menu',
    targets: {
      'branch-first': '[data-cm-nav-menu-branch]',
      'item-second': '[data-cm-nav-menu-value="grid"]',
      'item-third': '[data-cm-nav-menu-value="billing"]',
      'item-last': '[data-cm-nav-menu-value="icons"]',
    },
    snapshot: (root) => ({
      expanded: [...root.querySelectorAll('[data-cm-nav-menu-branch]')].map((b) => b.getAttribute('aria-expanded')),
    }),
  },
  'setup-layout': {
    component: layouts.CmSetupLayout,
    controller: ['setup-layout', runtime.createCmSetupLayoutController],
    root: '.cm-setup-layout',
    targets: {},
    events: { back: { dom: 'cm:setup-layout-back', vue: 'back' }, next: { dom: 'cm:setup-layout-next', vue: 'next' } },
    snapshot: () => ({}),
  },
  'theme-switch': {
    component: components.CmThemeSwitch,
    controller: ['theme-switch', runtime.createCmThemeSwitchController],
    root: '.cm-theme-switch',
    targets: {
      dark: '[value="dark"]',
      light: '[value="light"]',
      system: '[value="system"]',
    },
    events: { 'theme-change': { dom: 'cm:theme-change', vue: 'themeChange' } },
    // `checked` is a DOM property here, not an attribute: Vue binds the property while the canonical
    // markup carries the attribute, so comparing attributes would report a difference that does not
    // exist. The property is what both adapters actually agree on.
    snapshot: (root) => ({
      checked: [...root.querySelectorAll('input[type="radio"]')].map((input) => input.checked),
      values: [...root.querySelectorAll('input[type="radio"]')].map((input) => input.value),
    }),
  },
  stepper: {
    component: components.CmStepper,
    controller: ['stepper', runtime.createCmStepperController],
    root: '.cm-stepper',
    targets: {
      'step-first': '[data-cm-stepper-value="account"]',
      'step-second': '[data-cm-stepper-value="billing"]',
      'step-third': '[data-cm-stepper-value="review"]',
    },
    snapshot: (root) => ({
      current: [...root.querySelectorAll('[data-cm-stepper-value]')].map((s) => s.getAttribute('aria-current')),
    }),
  },
};

/**
 * A case file states slot content as markup, which Vue would render as escaped text while the
 * canonical fixture means it as elements. The few cases needing real elements name them here rather
 * than the comparison being loosened to let a string pass.
 */
function slotContent(content) {
  if (content === '<button type="button" data-cm-sidebar-toggle aria-expanded="true">Collapse</button>') {
    return h('button', { 'aria-expanded': 'true', 'data-cm-sidebar-toggle': '', type: 'button' }, 'Collapse');
  }
  return content;
}

function resolveTarget(root, suite, name) {
  if (name === 'root') return root;
  const selector = suite.targets[name];
  assert.ok(selector, `Scenario names an unmapped target: ${name}.`);
  const target = root.querySelector(selector);
  assert.ok(target, `Missing parity target ${name}.`);
  return target;
}

function activate(targetWindow, target, step) {
  if (step.action === 'click') target.click();
  if (step.action === 'focus') target.focus();
  if (step.action === 'press') {
    const handledByBrowser = target.dispatchEvent(
      new targetWindow.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: step.key }),
    );
    // Synthetic keyboard events in jsdom do not run a button's native activation.
    if (handledByBrowser && target instanceof targetWindow.HTMLButtonElement && ['Enter', ' '].includes(step.key)) {
      target.click();
    }
  }
}

function observe(root, suite, step, counts) {
  const target = resolveTarget(root, suite, step.target);
  if (step.expect === 'attribute') return target.getAttribute(step.name);
  if (step.expect === 'visible') return !target.hidden;
  if (step.expect === 'eventCount') return counts.get(step.name) ?? 0;
  if (step.expect === 'styleProperty') return target.style.getPropertyValue(step.name).trim();
  if (step.expect === 'focus') return root.ownerDocument.activeElement === target;
  throw new Error(`Unsupported expectation: ${step.expect}.`);
}

function expected(step) {
  return step.expect === 'eventCount' ? step.count : step.value;
}

/**
 * A fixture that supplies a controlled prop leaves the Vue component unable to change on its own,
 * because nothing writes the update back. Closing that loop is what an application does, and without
 * it the comparison would report a divergence the components do not have.
 */
async function syncModels(vue, consumed) {
  const emitted = vue.emitted();
  const props = {};
  for (const [name, payloads] of Object.entries(emitted)) {
    if (!name.startsWith('update:')) continue;
    if ((consumed.get(name) ?? 0) === payloads.length) continue;
    consumed.set(name, payloads.length);
    props[name.slice('update:'.length)] = payloads.at(-1)[0];
  }
  if (Object.keys(props).length > 0) await vue.setProps(props);
}

for (const [slug, suite] of Object.entries(suites)) {
  const behaviorDirectory = resolve(contractsDirectory, slug, 'behavior');
  const scenarioFiles = (await readdir(behaviorDirectory)).filter((file) => file.endsWith('.scenario.json')).sort();

  for (const scenarioFile of scenarioFiles) {
    test(`Vue and enhanced canonical HTML agree for ${slug}/${scenarioFile}`, async () => {
      const scenario = JSON.parse(await readFile(resolve(behaviorDirectory, scenarioFile), 'utf8'));
      const basename = scenario.case.slice(`${slug}-`.length);
      const casePath = resolve(contractsDirectory, slug, 'cases', basename);
      const definition = JSON.parse(await readFile(`${casePath}.case.json`, 'utf8'));
      const fixtureHtml = await readFile(`${casePath}.html`, 'utf8');

      const fixtureDom = new JSDOM(`<!doctype html><html><body>${fixtureHtml}</body></html>`);
      const fixtureRoot = fixtureDom.window.document.querySelector(suite.root);
      assert.ok(fixtureRoot, `Canonical fixture has no ${suite.root}.`);
      const enhancement = new runtime.CmRuntime().register(...suite.controller);
      if (suite.additionalController) enhancement.register(...suite.additionalController);
      enhancement.start(fixtureDom.window.document);

      const slots = Object.fromEntries(
        Object.entries(definition.slots ?? {}).map(([name, content]) => [name, () => slotContent(content)]),
      );
      const vue = mount(suite.component, {
        attachTo: browser.window.document.body,
        props: definition.props,
        slots,
        global:
          definition.id === 'nav-menu-routes'
            ? {
                components: {
                  RouterLink: {
                    props: { to: { type: [String, Object], required: true } },
                    setup(props, { slots }) {
                      return () =>
                        h(
                          'a',
                          { href: typeof props.to === 'string' ? props.to : props.to.path + (props.to.hash ?? '') },
                          slots.default?.(),
                        );
                    },
                  },
                },
              }
            : undefined,
      });

      const fixtureCounts = new Map();
      for (const [name, mapping] of Object.entries(suite.events ?? {})) {
        fixtureCounts.set(name, 0);
        fixtureRoot.addEventListener(mapping.dom, () => fixtureCounts.set(name, fixtureCounts.get(name) + 1));
      }
      const vueCounts = {
        get: (name) => (vue.emitted(suite.events?.[name]?.vue ?? name) ?? []).length,
      };

      assert.deepEqual(suite.snapshot(vue.element), suite.snapshot(fixtureRoot), 'initial state differs');

      const consumed = new Map();
      for (const step of scenario.steps) {
        if (step.browserOnly) continue;
        if (step.action) {
          activate(fixtureDom.window, resolveTarget(fixtureRoot, suite, step.target), step);
          activate(browser.window, resolveTarget(vue.element, suite, step.target), step);
          await nextTick();
          await syncModels(vue, consumed);
          assert.deepEqual(
            suite.snapshot(vue.element),
            suite.snapshot(fixtureRoot),
            `${scenarioFile}: diverged after ${step.action} ${step.target}`,
          );
          continue;
        }

        const vueObservation = observe(vue.element, suite, step, vueCounts);
        const fixtureObservation = observe(fixtureRoot, suite, step, fixtureCounts);
        assert.deepEqual(
          vueObservation,
          fixtureObservation,
          `${scenarioFile}: diverged at ${step.expect} ${step.target}`,
        );
        assert.deepEqual(vueObservation, expected(step), `${scenarioFile}: contract expectation failed`);
      }

      vue.unmount();
      enhancement.stop();
      fixtureDom.window.close();
    });
  }
}
