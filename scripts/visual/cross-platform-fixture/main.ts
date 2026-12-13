import { initializeBehavior, recordEvent } from './behavior';
import * as UiIcons from '@codemonster-ru/ui-icons';
import * as UiLayouts from '@codemonster-ru/ui-layouts';

import * as UiVue from '@codemonster-ru/ui-vue';
import {
  createApp,
  createStaticVNode,
  defineComponent,
  h,
  nextTick,
  reactive,
  type Component,
  type PropType,
  type VNodeChild,
} from 'vue';

import './public-styles';
import './fixture.css';
import baselineManifest from '../../../contracts/cross-platform-visual-baselines.json';

interface ComponentCase {
  attributes?: Record<string, boolean | number | string | null>;
  id: string;
  props: Record<string, unknown>;
  slots: Record<string, string>;
}

const caseModules = import.meta.glob('../../../contracts/*/cases/*.case.json', {
  eager: true,
  import: 'default',
}) as Record<string, ComponentCase>;
const casesById = new Map(
  Object.entries(caseModules).map(([path, componentCase]) => {
    const componentSlug = path.match(/\/contracts\/([^/]+)\/cases\//u)?.[1];
    if (!componentSlug) throw new Error(`Unable to resolve component slug from ${path}.`);
    return [componentCase.id, { componentCase, componentSlug }];
  }),
);
const components = { ...UiVue, ...UiLayouts } as Record<string, Component>;
const parameters = new URLSearchParams(location.search);
const caseId = parameters.get('case');
const platform = parameters.get('platform');
const theme = parameters.get('theme');
const root = document.querySelector<HTMLElement>('#visual-root');

if (
  !root ||
  !caseId ||
  (platform !== 'vanilla' && parameters.get('catalog') !== 'all' && !baselineManifest.caseIds.includes(caseId)) ||
  !['vue', 'vanilla'].includes(platform ?? '') ||
  !['light', 'dark'].includes(theme ?? '')
) {
  throw new Error('Cross-platform fixture requires a registered case, platform=vue|vanilla, and theme=light|dark.');
}

const resolvedCase = casesById.get(caseId);
if (!resolvedCase) throw new Error(`Cross-platform case ${caseId} is unavailable.`);
const { componentCase, componentSlug } = resolvedCase;
const datePickerLocale = componentSlug === 'date-picker' ? parameters.get('locale') : null;
const componentName = `Cm${componentSlug
  .split('-')
  .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
  .join('')}`;
const component = components[componentName];
if (!component && platform === 'vue') throw new Error(`Vue adapter ${componentName} is unavailable for ${caseId}.`);

function resolveVueProps(): Record<string, unknown> {
  const props = { ...componentCase.props };
  if (parameters.get('comparison') === 'true' && ['command-palette', 'dialog', 'drawer'].includes(componentSlug)) {
    props.disableTeleport = true;
  }
  if (datePickerLocale) props.locale = datePickerLocale;
  if (['input', 'select', 'date-picker', 'tabs', 'textarea'].includes(componentSlug) && Object.hasOwn(props, 'value')) {
    props.modelValue = props.value;
    delete props.value;
  }
  if (['checkbox', 'switch'].includes(componentSlug) && Object.hasOwn(props, 'checked')) {
    props.modelValue = props.checked;
    delete props.checked;
  }
  if (componentSlug === 'radio' && props.checked) props.modelValue = props.value;
  if (componentSlug === 'radio') delete props.checked;
  if (componentSlug === 'icon' && typeof props.icon === 'string') {
    const geometry = (UiIcons as Record<string, unknown>)[props.icon];
    if (!geometry) throw new Error(`Unknown icon geometry ${props.icon}.`);
    props.icon = geometry;
  }
  return { ...props, ...componentCase.attributes };
}

function staticSlot(contents: string, needsElementVNode: boolean): () => VNodeChild {
  const template = document.createElement('template');
  template.innerHTML = contents;
  if (needsElementVNode) {
    const element = template.content.firstElementChild;
    if (!element || template.content.childElementCount !== 1) {
      throw new Error('A composed fixture trigger requires a single element.');
    }
    const attrs = Object.fromEntries([...element.attributes].map(({ name, value }) => [name, value]));
    return () => h(element.localName, { ...attrs, innerHTML: element.innerHTML });
  }
  const nodeCount = template.content.childNodes.length;
  return () => createStaticVNode(contents, Math.max(1, nodeCount));
}

document.documentElement.dataset.cmTheme = theme ?? 'light';
if (parameters.get('dir') === 'rtl') document.documentElement.dir = 'rtl';
if (datePickerLocale) document.documentElement.lang = datePickerLocale;
root.dataset.visualCase = caseId;
const behavior = parameters.get('behavior') === 'true';
if (behavior) initializeBehavior(root, componentSlug);

if (platform === 'vue') {
  const slots = Object.fromEntries(
    Object.entries(componentCase.slots).map(([name, contents]) => [
      name,
      staticSlot(contents, componentSlug === 'tooltip' && name === 'default'),
    ]),
  );
  const props = reactive(resolveVueProps());
  if (behavior) {
    if (caseId === 'field-floating-date-picker') {
      const id = String(props.controlId);
      slots.default = () =>
        h(UiVue.CmDatePicker, {
          id,
          teleportTo: 'body',
          placeholder: 'Choose a date',
          name: 'release_date',
          ariaDescribedby: `${id}-description`,
        });
    }
    const prefix = ['accordion', 'theme-switch', 'setup-layout'].includes(componentSlug) ? '' : componentSlug + '-';
    const names =
      componentSlug === 'setup-layout'
        ? ['next', 'back']
        : [
            'open-change',
            'value-change',
            'select',
            'query-change',
            ...(componentSlug === 'command-palette' ? ['submit'] : []),
            'theme-change',
            'page-change',
            'page-size-change',
            'selection-change',
            'sort-change',
            'visible-columns-change',
            ...(componentSlug === 'group-box' ? ['collapsed-change'] : []),
          ];
    for (const name of names) {
      const listener = 'on' + name.replace(/(^|-)([a-z])/gu, (_, _separator, char: string) => char.toUpperCase());
      props[listener] = () => recordEvent((componentSlug === 'setup-layout' ? 'setup-layout-' : prefix) + name);
    }
    if (componentSlug === 'data-table') {
      props['onUpdate:expandedRowKeys'] = () => recordEvent('data-table-expansion-change');
    }
    for (const key of [
      'modelValue',
      'open',
      'openItems',
      'query',
      'sort',
      'page',
      'pageSize',
      'selectedRowIds',
      'openPath',
      'visibleColumnKeys',
    ]) {
      props['onUpdate:' + key] = (value: unknown) => {
        props[key] = value;
      };
    }
  }
  const render = () => h(component!, props, slots);
  const app = createApp({
    render: () =>
      parameters.get('theme-provider') === 'true'
        ? h(UiVue.CmThemeProvider, { defaultTheme: theme === 'dark' ? 'dark' : 'light' }, { default: render })
        : render(),
  });
  if (caseId === 'nav-menu-routes') {
    app.component(
      'RouterLink',
      defineComponent({
        props: {
          to: { type: [String, Object] as PropType<string | { path: string; hash?: string }>, required: true },
        },
        setup(props, { slots }) {
          return () =>
            h(
              'a',
              { href: typeof props.to === 'string' ? props.to : props.to.path + (props.to.hash ?? '') },
              slots.default?.(),
            );
        },
      }),
    );
  }
  app.mount(root);
  await nextTick();
  root.dataset.visualRenderer = 'vue-mounted';
} else {
  if (!root.firstElementChild) {
    const response = await fetch(`/__visual/vanilla/${encodeURIComponent(caseId)}`);
    if (!response.ok) throw new Error(`Vanilla fixture endpoint returned ${response.status} for ${caseId}.`);
    root.innerHTML = await response.text();
  }
  if (datePickerLocale) root.querySelector('.cm-date-picker')?.setAttribute('data-cm-locale', datePickerLocale);
  const runtimeUrl = '/__visual/vanilla-runtime.js';
  const { createRuntime } = await import(/* @vite-ignore */ runtimeUrl);
  if (parameters.get('enhance') !== 'false') createRuntime().start(root);
  root.dataset.visualRenderer = 'vanilla-enhanced';
}

root.dataset.visualReady = 'true';
