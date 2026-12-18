import * as components from '@codemonster-ru/ui-vue';
import * as layouts from '@codemonster-ru/ui-layouts';
import {
  arrowLeft,
  arrowRight,
  bell,
  checkCircle,
  chevronDown,
  circleHalf,
  ellipsis,
  fileText,
  filter,
  info,
  lock,
  magnifyingGlass,
  moon,
  pencil,
  questionCircle,
  star,
  user,
  warning,
  xCircle,
} from '@codemonster-ru/ui-icons';
import {
  createStaticVNode,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  type Component,
  type FunctionalComponent,
  type PropType,
  type Ref,
  type VNodeChild,
} from 'vue';
import {
  drawerExampleGroups,
  type DemoContent,
  type DemoNode,
  type ShowcaseCase,
  type ShowcaseExample,
} from './showcase-cases.mts';
import {
  handleShowcaseDemoClick,
  isShowcaseValueValid,
  modalExamples,
  mountShowcasePaginationAnnouncement,
  mountShowcaseWidthControls,
  scopeShowcaseAttribute,
  showcaseExamplePrefix,
  skeletonLoadDelay,
} from './showcase-inline.mjs';

import { ShowcaseExampleGroup, showcaseSampleCaptionClass } from './ShowcaseExampleGroup.mts';

const registry = { ...components, ...layouts } as Record<string, unknown>;
const componentTitleClass = 'showcase-component-title cm-text-xl cm-font-semibold cm-leading-tight';
const exampleSectionTitleClass = 'showcase-variant-title cm-text-lg cm-font-semibold cm-leading-tight';
const compactExamples = new Set([
  'avatar',
  'badge',
  'breadcrumbs',
  'checkbox',
  'dropdown',
  'icon',
  'link',
  'popover',
  'progress-spinner',
  'radio',
  'switch',
  'theme-switch',
  'tooltip',
]);
const fullWidthVariants = new Set([
  'container',
  'data-table',
  'form-layout',
  'grid',
  'menu-bar',
  'page-header',
  'section',
  'stack',
  'tabs',
]);
const drawerAliasOpenEvent = 'showcase-drawer-alias-open';
const invalidFieldMessages: Record<string, string> = {
  'checkbox-default--invalid': 'Select an update preference.',
  'checkbox-default--invalid-indeterminate': 'Review your update preferences.',
  'radio-default--invalid': 'Choose an update frequency.',
  'switch-default--invalid': 'Turn on dark mode to continue.',
  'input-invalid': 'Enter a project name.',
  'textarea-invalid': 'Add a third line to the summary.',
  'select-selected': 'Choose a status other than Draft.',
  'date-picker-default--invalid': 'Choose a date.',
};

const iconRegistry: Record<string, unknown> = {
  arrowLeft,
  arrowRight,
  bell,
  checkCircle,
  chevronDown,
  circleHalf,
  ellipsis,
  fileText,
  filter,
  info,
  lock,
  magnifyingGlass,
  moon,
  pencil,
  questionCircle,
  star,
  user,
  warning,
  xCircle,
};

export interface ShowcaseRenderOptions {
  avatar: string;
  staticContent: (html: string, prefix: string) => VNodeChild;
  staticPreview?: boolean;
}

export function showcaseComponentTitle(slug: string) {
  return slug
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

function publicProps(slug: string, source: Record<string, unknown>, prefix: string, avatar: string) {
  const props = { ...source };
  if (['input', 'select', 'date-picker', 'tabs', 'textarea'].includes(slug) && Object.hasOwn(props, 'value')) {
    props.modelValue = props.value;
    delete props.value;
  }
  if (['checkbox', 'switch'].includes(slug) && Object.hasOwn(props, 'checked')) {
    props.modelValue = props.checked;
    delete props.checked;
  }
  if (slug === 'radio') {
    if (props.checked) props.modelValue = props.value;
    delete props.checked;
  }
  if (slug === 'icon' && typeof props.icon === 'string') {
    const geometry = iconRegistry[props.icon];
    if (!geometry) throw new Error(`Unknown showcase icon ${props.icon}`);
    props.icon = geometry;
  }
  if (slug === 'avatar' && props.image === '/avatar.png') props.image = avatar;
  return Object.fromEntries(
    Object.entries(props).map(([key, value]) => {
      const attribute = key.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
      return [key, typeof value === 'string' ? scopeShowcaseAttribute(attribute, value, prefix) : value];
    }),
  );
}

function renderableProps(slug: string, source: Record<string, unknown>, prefix: string, avatar: string) {
  const props = publicProps(slug, source, prefix, avatar);
  if (slug === 'theme-switch') {
    props.name ??= 'cm-theme';
    delete props.modelValue;
  }
  // Keep native dialogs closed until their launcher is used. Inline overlays open beside a visible trigger.
  if (modalExamples.has(slug) || ['dropdown', 'popover', 'tooltip'].includes(slug)) {
    if (typeof props.open === 'boolean' || modalExamples.has(slug)) props.open = false;
    if (props.defaultOpen) props.defaultOpen = false;
    if (props.defaultVisible) props.defaultVisible = false;
  }
  return props;
}

export function selectShowcaseCanonicalCase<T extends { id: string }>(slug: string, cases: T[]) {
  const fixture =
    cases.find(({ id }) => id === `${slug}-default`) ?? [...cases].sort((a, b) => a.id.localeCompare(b.id))[0];
  if (!fixture) throw new Error(`Missing canonical showcase example for ${slug}`);
  return fixture;
}

export function renderLayoutContractFrame(slug: string, id: string, source: { src: string } | { srcdoc: string }) {
  return [
    h('p', { class: 'showcase-muted cm-text-muted' }, 'Component example'),
    h('iframe', {
      class: 'layout-contract-frame cm-block cm-w-full cm-border-0',
      height: 600,
      'data-showcase-contract-frame': id,
      title: `${showcaseComponentTitle(slug)} component example`,
      ...source,
    }),
  ];
}

export const ShowcaseLauncherLabel: FunctionalComponent<{ label: string }> = ({ label }) => {
  const lineBreak = label.lastIndexOf(' ');
  return h(
    'span',
    { 'data-showcase-application-content': 'label' },
    lineBreak < 0
      ? label
      : [label.slice(0, lineBreak + 1), h('br', { class: 'cm-sm-hidden' }), label.slice(lineBreak + 1)],
  );
};
ShowcaseLauncherLabel.props = ['label'];

export function renderShowcaseCanonicalCase(
  slug: string,
  id: string,
  content: VNodeChild,
  requestOpen?: (event: MouseEvent) => void,
) {
  const title = showcaseComponentTitle(slug);
  return h(components.CmStack, { class: 'showcase-contract-fixture cm-min-w-0' }, () => [
    modalExamples.has(slug)
      ? h(components.CmButton, { 'data-showcase-canonical-open': '', size: 'sm', onClick: requestOpen }, () =>
          h(ShowcaseLauncherLabel, { label: `Open ${title}` }),
        )
      : null,
    h('div', { class: 'showcase-canonical-sample cm-min-w-0', 'data-showcase-canonical': id }, [content]),
  ]);
}

export const ShowcaseCanonicalVueCase = defineComponent({
  name: 'ShowcaseCanonicalVueCase',
  props: {
    slug: { type: String, required: true },
    fixture: { type: Object as PropType<ShowcaseCase>, required: true },
    options: { type: Object as PropType<ShowcaseRenderOptions>, required: true },
  },
  setup({ slug, fixture, options }) {
    const component = registry[`Cm${showcaseComponentTitle(slug).replaceAll(' ', '')}`] as Component | undefined;
    if (!component) throw new Error(`Missing canonical showcase component ${slug}`);
    const prefix = showcaseExamplePrefix(`canonical-${fixture.id}`);
    const props = reactive(publicProps(slug, { ...fixture.props, ...fixture.attributes }, prefix, options.avatar));
    if (modalExamples.has(slug)) {
      props.disableTeleport = true;
      props['onUpdate:open'] = (open: boolean) => (props.open = open);
    }
    const slots = Object.fromEntries(
      Object.entries(fixture.slots).map(([name, content]) => [name, prepareContent(content, prefix, options)]),
    );
    return () =>
      renderShowcaseCanonicalCase(slug, fixture.id, h(component, { ...props }, slots), ({ currentTarget }) => {
        (currentTarget as HTMLButtonElement).focus({ preventScroll: true });
        props.open = true;
      });
  },
});

function prepareComponent(
  node: DemoNode,
  prefix: string,
  options: ShowcaseRenderOptions,
  radioValue?: Ref<string | undefined>,
) {
  if (node.component === 'div') {
    const content = prepareContent(node.slots?.default ?? '', prefix, options, radioValue);
    return { props: node.props ?? {}, render: () => h('div', node.props, [content()]) };
  }
  const component = registry[`Cm${showcaseComponentTitle(node.component).replaceAll(' ', '')}`] as
    Component | undefined;
  if (!component) throw new Error(`Missing showcase component ${node.component}`);
  const props = reactive(renderableProps(node.component, node.props ?? {}, prefix, options.avatar));
  // The server can't measure overflow. Emit the scroll buttons so the Vanilla controller can reveal them.
  if (node.component === 'tabs' && options.staticPreview) props.scrollControls ??= true;
  if (options.staticPreview && node.component === 'data-table' && props.paginationMode === 'client') {
    // Emit all rows for Vanilla, which pages the rendered nodes in the browser.
    props.paginationMode = 'manual';
    props.totalRows = (props.rows as unknown[]).length;
  }
  const slots = Object.fromEntries(
    Object.entries(node.slots ?? {}).map(([name, content]) => [
      name,
      prepareContent(content, prefix, options, radioValue),
    ]),
  );
  for (const key of [
    ...(node.component === 'theme-switch' ? [] : ['modelValue']),
    ...(node.component === 'nav-menu' ? ['value'] : []),
    'open',
    'openItems',
    'query',
    'sort',
    'page',
    'pageSize',
    'selectedRowIds',
    'openPath',
    'columnWidths',
    'visibleColumnKeys',
    'sidebarCollapsed',
    'mobileSidebarOpen',
    'collapsed',
    'expandedValues',
  ]) {
    props[`onUpdate:${key}`] = (value: unknown) => {
      props[key] = value;
    };
  }
  const radio = node.component === 'radio' ? radioValue : undefined;
  if (radio) props['onUpdate:modelValue'] = (value: string) => (radio.value = value);
  return {
    props,
    render: (scope?: Record<string, unknown>) => {
      const attributes = node.scopeAttributes ? scope?.[node.scopeAttributes] : undefined;
      return h(
        component,
        { ...props, ...(radio && { modelValue: radio.value }), ...(attributes as Record<string, unknown> | undefined) },
        slots,
      );
    },
  };
}

function prepareContent(
  content: DemoContent,
  prefix: string,
  options: ShowcaseRenderOptions,
  radioValue?: Ref<string | undefined>,
): () => VNodeChild {
  if (typeof content === 'string') return () => options.staticContent(content, prefix);
  if (Array.isArray(content)) {
    const children = content.map((node) => prepareContent(node, prefix, options, radioValue));
    return () => children.map((render) => render());
  }
  return prepareComponent(content, prefix, options, radioValue).render;
}

function usesPortal(content: DemoContent): boolean {
  if (typeof content === 'string') return content.includes('teleport-to=');
  if (Array.isArray(content)) return content.some(usesPortal);
  return Boolean(content.props?.teleportTo) || Object.values(content.slots ?? {}).some(usesPortal);
}

const Example = defineComponent({
  name: 'ShowcaseExample',
  props: {
    example: { type: Object as PropType<ShowcaseExample>, required: true },
    options: { type: Object as PropType<ShowcaseRenderOptions>, required: true },
    heading: { type: String as PropType<'h3' | 'h4'>, default: 'h4' },
    headingId: String,
  },
  setup({ example, options, heading, headingId }) {
    const prefix = showcaseExamplePrefix(example.id);
    const fieldError = invalidFieldMessages[example.id];
    const controlId = example.props.id ?? 'control';
    const node = {
      component: example.slug,
      props: {
        ...example.props,
        ...example.attributes,
        ...(fieldError ? { id: controlId, 'aria-describedby': `${controlId}-error` } : {}),
        ...(fieldError && ['select', 'date-picker'].includes(example.slug)
          ? { name: example.attributes?.name ?? example.props.name ?? 'value' }
          : {}),
      },
      slots: example.slots,
    };
    const paginationDemo =
      example.id === 'data-table-pagination' && !options.staticPreview ? ref<HTMLElement>() : undefined;
    if (paginationDemo) {
      let disconnect: (() => void) | undefined;
      onMounted(() => {
        if (paginationDemo.value) disconnect = mountShowcasePaginationAnnouncement(paginationDemo.value);
      });
      onBeforeUnmount(() => disconnect?.());
    }
    const resizeDemo = example.id === 'data-table-resizable';
    const resizeDemoRoot = resizeDemo && !options.staticPreview ? ref<HTMLElement>() : undefined;
    const resizeControls = ref<HTMLElement>();
    if (resizeDemoRoot) {
      let disconnect: (() => void) | undefined;
      onMounted(async () => {
        await nextTick();
        if (resizeDemoRoot.value) disconnect = mountShowcaseWidthControls(resizeDemoRoot.value);
      });
      onBeforeUnmount(() => disconnect?.());
    }
    const columns = resizeDemo ? (example.props.columns as { key: string; header: string; resizable?: boolean }[]) : [];
    const resizeOptions = columns
      .slice(0, -1)
      .filter((column, index) => column.resizable !== false && columns[index + 1].resizable !== false)
      .map((column, index) => ({ value: String(index), label: `Resize ${column.header} column` }));
    const resizeSelection = ref(resizeOptions[0]?.value);
    const resizeControlId = `${prefix}-width-value`;
    const renderWidthControls = () =>
      h(
        'details',
        {
          hidden: true,
          class: 'cm-mb-2',
          ref: resizeControls,
          'data-showcase-width-controls': '',
        },
        [
          h('summary', { class: 'cm-button cm-button--ghost cm-button--sm' }, [
            h(components.CmIcon, { icon: chevronDown, 'aria-hidden': true }),
            'Column widths',
          ]),
          h('div', { class: 'cm-flex cm-flex-col cm-gap-2 cm-pt-2' }, [
            h(components.CmSelect, {
              id: `${prefix}-width-column`,
              'aria-label': 'Column',
              size: 'sm',
              options: resizeOptions,
              modelValue: resizeSelection.value,
              'onUpdate:modelValue': (value: string) => {
                resizeSelection.value = value;
                resizeControls.value?.dispatchEvent(
                  new CustomEvent('cm:select-value-change', { bubbles: true, detail: { value } }),
                );
              },
            }),
            h(
              components.CmField,
              { controlId: resizeControlId },
              {
                label: () => h('span', { 'data-showcase-width-label': '' }, 'Width (px)'),
                default: () =>
                  h(components.CmInput, {
                    id: resizeControlId,
                    size: 'sm',
                    inputmode: 'numeric',
                    'data-showcase-width-value': '',
                  }),
              },
            ),
            h('span', [
              h(
                components.CmButton,
                {
                  variant: 'secondary',
                  size: 'sm',
                  'data-showcase-width-apply': '',
                },
                () => 'Apply',
              ),
            ]),
          ]),
        ],
      );
    const contactMethod = example.id === 'fieldset-help-error' ? ref<string>() : undefined;
    const { props, render } = prepareComponent(node, prefix, options, contactMethod);
    const fieldSlot = example.id === 'field-help-error' ? example.slots.default : undefined;
    const fieldInput =
      typeof fieldSlot === 'object' && !Array.isArray(fieldSlot)
        ? prepareComponent(fieldSlot, prefix, options)
        : undefined;
    const validationProps = fieldInput?.props ?? props;
    const validationSlug = fieldInput ? 'input' : example.slug;
    const validationError = fieldInput ? String(props.error) : fieldError;
    const mixedCheckbox = example.id === 'checkbox-default--invalid-indeterminate';
    const initialValue = validationProps.modelValue;
    const errorReference = validationProps['aria-describedby'];
    const updateValidation = (invalid: boolean) => {
      validationProps.invalid = invalid;
      validationProps['aria-describedby'] = invalid
        ? errorReference
        : fieldInput
          ? `${props.controlId}-description`
          : undefined;
      if (fieldInput) props.error = invalid ? validationError : null;
    };
    if (validationError) {
      validationProps['onUpdate:modelValue'] = (value: unknown) => {
        validationProps.modelValue = value;
        updateValidation(!isShowcaseValueValid(validationSlug, value));
        if (mixedCheckbox) props.indeterminate = false;
      };
    }
    const resetField = ({ currentTarget }: Event) => {
      validationProps.modelValue = initialValue;
      updateValidation(true);
      if (mixedCheckbox) props.indeterminate = true;
      if (currentTarget instanceof HTMLFormElement)
        currentTarget.ownerDocument.getElementById(String(validationProps.id))?.focus();
    };
    const skeletonGate = example.slug === 'skeleton-gate';
    if (skeletonGate) props.id = `${prefix}-gate`;
    let skeletonTimer: ReturnType<typeof setTimeout> | undefined;
    if (skeletonGate) onBeforeUnmount(() => clearTimeout(skeletonTimer));
    const loadSkeleton = () => {
      if (!props.ready) return;
      props.ready = false;
      skeletonTimer = setTimeout(() => (props.ready = true), skeletonLoadDelay);
    };
    const chooserWithTable = example.id === 'column-chooser-default';
    const setFieldsetInvalid = (invalid: boolean) => {
      props.invalid = invalid;
      props.error = invalid ? example.props.error : null;
    };
    const renderContent =
      contactMethod || example.id === 'fieldset-invalid'
        ? () =>
            h(
              components.CmStack,
              {
                as: 'form',
                onReset: ({ currentTarget }: Event) => {
                  if (contactMethod) contactMethod.value = undefined;
                  setFieldsetInvalid(true);
                  if (currentTarget instanceof HTMLFormElement)
                    currentTarget.querySelector<HTMLInputElement>('input')?.focus();
                },
              },
              () => [
                render(),
                h(components.CmInline, () =>
                  h(components.CmButton, { type: 'reset', variant: 'secondary', size: 'sm' }, () => 'Reset'),
                ),
              ],
            )
        : chooserWithTable
          ? () =>
              h(components.CmStack, () => [
                h('div', { class: 'cm-flex cm-flex-wrap cm-justify-center' }, [render()]),
                h(components.CmDataTable, {
                  id: `${prefix}-projects`,
                  caption: 'Projects',
                  columns: props.columns as components.CmDataTableColumn[],
                  visibleColumnKeys: props.visibleColumnKeys as string[] | undefined,
                  rows: [
                    { id: 'atlas', cells: { name: 'Atlas', owner: 'Ada', size: '4 MB' } },
                    { id: 'beacon', cells: { name: 'Beacon', owner: 'Grace', size: '2 MB' } },
                  ],
                }),
              ])
          : skeletonGate
            ? () =>
                h(components.CmStack, () => [
                  h('div', { class: 'cm-flex cm-flex-wrap cm-justify-center' }, [
                    h(
                      components.CmButton,
                      {
                        variant: 'secondary',
                        'aria-controls': props.id,
                        ...(options.staticPreview ? { 'data-showcase-skeleton-load': '' } : { onClick: loadSkeleton }),
                      },
                      () => 'Load invoice',
                    ),
                  ]),
                  h(
                    components.CmContainer,
                    { size: 'md', 'data-showcase-application-content': 'invoice-viewport' },
                    () => h(components.CmCard, { element: 'article', compact: true }, () => render()),
                  ),
                ])
            : render;
    const compact = compactExamples.has(example.slug) || example.id === 'column-chooser-disabled';
    const renderExample = () =>
      validationError
        ? h(
            components.CmStack,
            {
              as: 'form',
              'data-showcase-validation': validationSlug,
              onReset: resetField,
              onSubmit: (event: Event) => event.preventDefault(),
            },
            () => [
              fieldInput
                ? h(components.CmField, props, fieldInput.render)
                : h(
                    components.CmField,
                    {
                      controlId: String(props.id),
                      error: props.invalid ? fieldError : undefined,
                    },
                    compact
                      ? () => h('div', { class: 'cm-flex cm-flex-wrap cm-justify-center' }, [renderContent()])
                      : renderContent,
                  ),
              compact
                ? h('div', { class: 'cm-flex cm-justify-center' }, [
                    h(components.CmButton, { type: 'reset', variant: 'secondary', size: 'sm' }, () => 'Reset'),
                  ])
                : h(components.CmInline, {}, () => [
                    h(components.CmButton, { type: 'reset', variant: 'secondary', size: 'sm' }, () => 'Reset'),
                  ]),
            ],
          )
        : renderContent();
    const modal = modalExamples.has(example.slug);
    const sampleSize = example.sizeGroup?.size;
    const inlineScroll = example.id === 'inline-nowrap';
    const title = showcaseComponentTitle(example.slug);
    const id = `preview-${example.id}`;
    const openModal = () => {
      props.open = true;
    };
    const demo = () =>
      h(
        'div',
        {
          id: example.buttonStyle || modal ? id : undefined,
          class: [
            'showcase-demo cm-min-w-0',
            example.slug === 'tabs' && example.props.variant !== 'underline' && 'showcase-framed-tabs',
            example.buttonStyle && 'cm-flex cm-items-center cm-justify-center cm-h-control-lg',
            compact && 'cm-flex cm-justify-center',
            compact && sampleSize && 'cm-items-center',
            example.id === 'divider-vertical' && 'cm-flex cm-justify-center cm-h-control-sm',
            example.id === 'nav-menu-compact' && 'showcase-nav-menu-compact cm-grid cm-justify-center',
            example.id === 'tabs-overflow' && 'showcase-tabs-width cm-sm-grid cm-justify-center',
            example.id === 'menu-bar-compact-edge' && 'showcase-menu-bar-width cm-sm-grid cm-justify-center',
            inlineScroll && 'showcase-inline-scroll cm-grid cm-table__scroll',
          ],
          'data-showcase-example': example.id,
          ...(inlineScroll ? { role: 'region', tabindex: 0, 'aria-label': 'Non-wrapping actions' } : {}),
          ref: paginationDemo ?? resizeDemoRoot,
          onClick: (event: MouseEvent) => handleShowcaseDemoClick(event.currentTarget as HTMLElement, event),
          onChange:
            example.id === 'fieldset-invalid' || contactMethod
              ? ({ target }: Event) => {
                  if (!(target instanceof HTMLInputElement)) return;
                  setFieldsetInvalid(!target.checked);
                }
              : undefined,
        },
        [
          usesPortal(node) ? h('div', { id: `${prefix}-portal` }) : null,
          modal
            ? h(
                components.CmButton,
                {
                  'data-showcase-open': '',
                  variant: 'secondary',
                  size: 'sm',
                  'aria-label': `${example.label} (${title})`,
                  onClick: ({ currentTarget }: MouseEvent) => {
                    (currentTarget as HTMLButtonElement).focus({ preventScroll: true });
                    openModal();
                  },
                  [`on:${drawerAliasOpenEvent}`]: example.id === 'drawer-default' ? openModal : undefined,
                },
                () => h(ShowcaseLauncherLabel, { label: example.label }),
              )
            : null,
          resizeDemo ? renderWidthControls() : null,
          example.slug === 'breadcrumbs'
            ? h('div', { class: 'cm-min-w-0' }, renderExample())
            : renderExample(),
        ],
      );
    if (sampleSize) {
      const labelId = heading === 'h3' ? variantHeadingId(example.id) : `example-label-${example.id}`;
      return () =>
        h(
          components.CmStack,
          {
            id,
            class: ['cm-min-w-0', compact && 'showcase-compact-size-sample'],
            role: 'group',
            'aria-labelledby': labelId,
          },
          () => [
            h(
              'span',
              {
                id: labelId,
                class: [
                  showcaseSampleCaptionClass,
                  (compact || example.slug === 'container') && 'cm-flex cm-justify-center',
                ],
                tabindex: heading === 'h3' ? -1 : undefined,
              },
              sampleSize,
            ),
            demo(),
          ],
        );
    }
    return () =>
      example.buttonStyle || modal
        ? demo()
        : h(
            ShowcaseExampleGroup,
            {
              id,
              title: example.label,
              heading,
              headingId: headingId ?? (heading === 'h3' ? variantHeadingId(example.id) : undefined),
              focusHeading: heading === 'h3',
              class: 'showcase-variant',
            },
            demo,
          );
  },
});

function buttonStyleGroups(examples: ShowcaseExample[]) {
  const groups = new Map<
    string,
    { axis: string; iconOnly: boolean; title: string; samples: { label: string; example: ShowcaseExample }[] }
  >();
  for (const example of examples) {
    const style = example.buttonStyle;
    if (!style) continue;
    const [title, label] =
      style.axis === 'size'
        ? ['Sizes', style.size]
        : style.axis === 'variant'
          ? ['Variants', style.variant]
          : ['States', style.state];
    const iconOnly = example.props.iconOnly === true;
    const key = iconOnly ? `icon-only-${style.axis}` : style.axis;
    const group = groups.get(key) ?? {
      axis: style.axis,
      iconOnly,
      title: iconOnly ? `Icon only · ${title}` : title,
      samples: [],
    };
    group.samples.push({ label, example });
    groups.set(key, group);
  }

  return [...groups];
}

function variantHeadingId(id: string) {
  return `example-heading-${id}`;
}

function variantGroups(examples: ShowcaseExample[]) {
  const groups = new Map<string, { label: string; samples: ShowcaseExample[] }>();
  for (const example of examples) {
    if (example.buttonStyle) continue;
    const id = example.sizeGroup ? `${example.sizeGroup.id}-sizes` : example.id;
    const group = groups.get(id) ?? { label: example.sizeGroup?.label ?? example.label, samples: [] };
    group.samples.push(example);
    groups.set(id, group);
  }
  return [...groups];
}

function renderButtonStyles(
  slug: string,
  examples: ShowcaseExample[],
  options: ShowcaseRenderOptions,
  heading: 'h3' | 'h4',
) {
  return buttonStyleGroups(examples).map(([id, { axis, iconOnly, title, samples }]) => {
    const headingId = heading === 'h3' ? variantHeadingId(`${slug}-${id}`) : undefined;
    return h(
      ShowcaseExampleGroup,
      {
        key: id,
        title,
        heading,
        headingId,
        focusHeading: Boolean(headingId),
        class: 'showcase-variant showcase-button-variant',
        'data-button-axis': axis,
        'data-button-mode': iconOnly ? 'icon-only' : 'text',
      },
      () =>
        h(
          'div',
          {
            class: [
              'showcase-button-samples cm-flex cm-flex-wrap cm-items-start cm-justify-center cm-row-gap-6',
              heading === 'h4' && axis === 'variant' ? 'cm-column-gap-1' : 'cm-column-gap-2',
            ],
          },
          samples.map(({ label, example }) =>
            h(
              components.CmStack,
              { key: example.id, class: 'showcase-button-sample', role: 'group', 'aria-label': label },
              () => [
                h('span', { class: [showcaseSampleCaptionClass, 'cm-flex cm-justify-center'] }, label),
                h(Example, { example, options }),
              ],
            ),
          ),
        ),
    );
  });
}

function modalExampleGroups(slug: string, examples: ShowcaseExample[]) {
  const groups = new Map<string, { label: string; examples: ShowcaseExample[] }>();
  for (const example of examples) {
    const isDialogSize =
      slug === 'dialog' && (example.id === 'dialog-default' || example.id.startsWith('dialog-default--size-'));
    const id = isDialogSize ? 'dialog-sizes' : example.id;
    const group = groups.get(id) ?? { label: isDialogSize ? 'Sizes' : example.label, examples: [] };
    group.examples.push(example);
    groups.set(id, group);
  }
  return [...groups];
}

function renderModalExamples(
  slug: string,
  examples: ShowcaseExample[],
  options: ShowcaseRenderOptions,
  heading: 'h3' | 'h4',
) {
  const row = (buttons: VNodeChild[]) =>
    h(
      'div',
      { class: 'showcase-modal-launchers cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4' },
      buttons,
    );
  const launcher = (example: ShowcaseExample) => h(Example, { example, options, key: example.id });
  if (slug !== 'drawer') {
    if (heading === 'h4') return h(ShowcaseExampleGroup, () => row(examples.map(launcher)));
    return modalExampleGroups(slug, examples).map(([id, group]) => {
      const headingId = variantHeadingId(id);
      return h(ShowcaseExampleGroup, { key: id, title: group.label, heading, headingId, focusHeading: true }, () =>
        row(group.examples.map(launcher)),
      );
    });
  }

  const groupedIds = new Set(drawerExampleGroups.flatMap(({ ids }) => ids));
  const otherLaunchers = examples.filter(({ id }) => !groupedIds.has(id)).map(launcher);
  return [
    ...drawerExampleGroups.map(({ label, ids }) => {
      const buttons = examples.filter(({ id }) => ids.includes(id)).map(launcher);
      if (label === 'Sizes') {
        // End also demonstrates the default width. Both launchers open that same drawer.
        const target = 'preview-drawer-default';
        buttons.splice(
          1,
          0,
          h(
            components.CmButton,
            {
              key: 'md',
              variant: 'secondary',
              size: 'sm',
              'aria-label': 'md (Drawer)',
              'data-showcase-open': target,
              onClick: ({ currentTarget }: MouseEvent) => {
                const launcher = currentTarget as HTMLButtonElement;
                const primary = launcher.ownerDocument
                  .getElementById(target)
                  ?.querySelector<HTMLButtonElement>('[data-showcase-open]');
                if (!primary) return;

                launcher.focus({ preventScroll: true });
                primary.dispatchEvent(new Event(drawerAliasOpenEvent));
              },
            },
            () => 'md',
          ),
        );
      }
      const headingId = heading === 'h3' ? variantHeadingId(`${ids[0]}-group`) : undefined;
      return h(
        ShowcaseExampleGroup,
        { key: label, title: label, heading, headingId, focusHeading: Boolean(headingId) },
        () => row(buttons),
      );
    }),
    otherLaunchers.length ? h(ShowcaseExampleGroup, () => row(otherLaunchers)) : null,
  ];
}

export function showcaseExampleSections(slug: string, examples: ShowcaseExample[], livePreview = false) {
  const sections = [{ id: `component-${slug}`, label: 'Examples' }];
  const subsection = (id: string, label: string) => ({ id, label, level: 2 });
  if (livePreview) sections.push(subsection(`${slug}-live-preview`, 'Live preview'));
  if (slug === 'drawer') {
    return [
      ...sections,
      ...drawerExampleGroups.map(({ label, ids }) => subsection(variantHeadingId(`${ids[0]}-group`), label)),
    ];
  }
  if (modalExamples.has(slug)) {
    return [
      ...sections,
      ...modalExampleGroups(slug, examples)
        .filter(([, { label }]) => label)
        .map(([id, { label }]) => subsection(variantHeadingId(id), label)),
    ];
  }
  return [
    ...sections,
    ...buttonStyleGroups(examples).map(([axis, { title }]) => subsection(variantHeadingId(`${slug}-${axis}`), title)),
    ...variantGroups(examples)
      .filter(([, { label }]) => label)
      .map(([id, { label }]) => subsection(variantHeadingId(id), label)),
  ];
}

export function renderShowcasePanel(
  slug: string,
  heading: 'h2' | 'h3',
  examples: ShowcaseExample[],
  options: ShowcaseRenderOptions,
  before?: () => VNodeChild,
  canonical?: () => VNodeChild,
) {
  const label = `component-${slug}`;
  const dedicatedPage = heading === 'h2';
  const panelHeadingInLegend = !dedicatedPage && examples.length === 1 && examples[0].id === 'theme-switch-default';
  const layoutPrimitive = !dedicatedPage && ['container', 'grid', 'inline', 'section', 'stack'].includes(slug);
  const variantHeading = dedicatedPage ? 'h3' : 'h4';
  const variantContainer =
    dedicatedPage || fullWidthVariants.has(slug) || slug.endsWith('-area') ? components.CmStack : components.CmGrid;
  const variantClass = ['showcase-variants cm-min-w-0', dedicatedPage && 'cm-gap-8'];
  const compactSizeRow = slug === 'avatar' || slug === 'progress-spinner';
  const sizeContainer: Component = slug === 'container' ? components.CmStack : components.CmGrid;
  const renderExample = (example: ShowcaseExample) =>
    h(Example, {
      example,
      options,
      heading: panelHeadingInLegend ? 'h3' : variantHeading,
      headingId: panelHeadingInLegend ? label : undefined,
      key: example.id,
    });
  const underlineTabs = dedicatedPage ? examples.find(({ id }) => id === 'tabs-underline') : undefined;
  const renderVariants = () => [
    ...renderButtonStyles(slug, examples, options, variantHeading),
    ...variantGroups(examples.filter((example) => example !== underlineTabs)).map(([id, { label, samples }]) => {
      const [first] = samples;
      if (underlineTabs && first.id === 'tabs-default') {
        return h('div', { key: id, class: 'cm-grid cm-md-grid-cols-2 cm-gap-4' }, [
          renderExample(first),
          renderExample(underlineTabs),
        ]);
      }
      if (!first.sizeGroup) return renderExample(first);
      const headingId = variantHeadingId(id);
      return h(
        ShowcaseExampleGroup,
        {
          key: id,
          title: label,
          heading: variantHeading,
          headingId,
          focusHeading: true,
          class: 'showcase-variant',
          'data-showcase-size-group': first.sizeGroup.id,
          style:
            !compactSizeRow && variantContainer === components.CmGrid && sizeContainer === components.CmGrid
              ? { gridColumn: '1 / -1' }
              : undefined,
        },
        () =>
          compactSizeRow
            ? h(
                'div',
                { class: 'cm-flex cm-flex-wrap cm-items-stretch cm-justify-center cm-gap-4' },
                samples.map(renderExample),
              )
            : h(
                sizeContainer,
                {
                  class: ['cm-row-gap-6', slug !== 'container' && 'cm-items-start'],
                  // Leave room for the frame in three-column comparisons.
                  style:
                    sizeContainer === components.CmGrid
                      ? { '--cm-grid-min-item-width': 'calc(16rem - var(--cm-space-2))' }
                      : undefined,
                },
                () => samples.map(renderExample),
              ),
      );
    }),
  ];
  return h(
    components.CmStack,
    {
      as: 'section',
      class: ['showcase-contracts cm-min-w-0', layoutPrimitive && 'cm-gap-2'],
      id: `demo-${slug}`,
      'aria-labelledby': label,
      'data-showcase-component': slug,
      'data-layout-preview': before ? slug : undefined,
      tabindex: -1,
    },
    () => [
      layoutPrimitive && slug !== 'container' ? h(components.CmDivider, { 'aria-hidden': 'true' }) : null,
      panelHeadingInLegend
        ? null
        : h('header', [
            h(
              heading,
              { id: label, class: componentTitleClass, tabindex: dedicatedPage ? -1 : undefined },
              dedicatedPage ? 'Examples' : showcaseComponentTitle(slug),
            ),
          ]),
      before && dedicatedPage
        ? h('h3', { id: `${slug}-live-preview`, class: exampleSectionTitleClass, tabindex: -1 }, 'Live preview')
        : null,
      before?.(),
      modalExamples.has(slug)
        ? dedicatedPage
          ? h(components.CmStack, { class: variantClass }, () =>
              renderModalExamples(slug, examples, options, variantHeading),
            )
          : renderModalExamples(slug, examples, options, variantHeading)
        : examples.length
          ? h(variantContainer, { class: variantClass }, renderVariants)
          : null,
      canonical?.(),
    ],
  );
}

export function staticShowcaseContent(html: string, prefix: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const element of template.content.querySelectorAll('*')) {
    for (const { namespaceURI, name, value } of [...element.attributes]) {
      if (name === 'autofocus') {
        element.removeAttribute(name);
        element.setAttribute('data-autofocus', '');
      } else {
        const scoped = scopeShowcaseAttribute(name, value, prefix);
        if (scoped !== value) element.setAttributeNS(namespaceURI, name, scoped);
      }
    }
  }
  return createStaticVNode(template.innerHTML, template.content.childNodes.length);
}
