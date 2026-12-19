import { chevronDown, chevronRight } from '@codemonster-ru/ui-icons/controls';
import { CmAppShell } from '@codemonster-ru/ui-layouts';
import {
  CmBadge,
  CmBreadcrumbs,
  CmContainer,
  CmDivider,
  CmGrid,
  CmIcon,
  CmLink,
  CmPageHeader,
  CmStack,
  type CmTableOfContentsItem,
} from '@codemonster-ru/ui-vue';
import {
  computed,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  type FunctionalComponent,
  type PropType,
} from 'vue';
import { mountShowcaseNavigation } from './showcase-navigation.js';
import {
  renderShowcaseNavigation,
  renderShowcaseSectionNavigation,
  showcaseBreadcrumbs,
} from './showcase-navigation.mts';

function renderDisclosureToggle(label: string) {
  return h('summary', { class: 'showcase-disclosure-toggle cm-button cm-button--ghost cm-button--sm' }, [
    h(CmIcon, { class: 'showcase-disclosure-open-icon', icon: chevronDown, 'aria-hidden': true }),
    h(CmIcon, { class: 'showcase-disclosure-closed-icon', icon: chevronRight, 'aria-hidden': true }),
    label,
  ]);
}

export const showcaseGroupTitleClass = 'showcase-group-label cm-text-3xl cm-font-semibold cm-leading-tight';

export const ShowcaseGroup: FunctionalComponent<{ id: string; title: string; grid?: boolean; divider?: boolean }> = (
  { id, title, grid, divider = true },
  { slots },
) =>
  h(
    CmStack,
    { element: 'section', id, class: 'showcase-group', 'aria-labelledby': `group-${id}`, tabindex: -1 },
    () => [
      divider ? h(CmDivider, { class: 'showcase-group-divider', 'aria-hidden': true }) : null,
      h('h2', { id: `group-${id}`, class: showcaseGroupTitleClass }, title),
      grid
        ? h(CmGrid, { class: 'showcase-component-list' }, () => slots.default?.())
        : h('div', { class: 'showcase-component-list cm-flex cm-flex-col cm-gap-6' }, slots.default?.()),
    ],
  );

export const ShowcaseShell = defineComponent({
  props: {
    adapter: { type: String as PropType<'Vue' | 'Vanilla'>, required: true },
    current: { type: String, required: true },
    label: { type: String, required: true },
    path: { type: String, required: true },
    base: { type: String, required: true },
    sections: Array as PropType<readonly CmTableOfContentsItem[]>,
  },
  setup(props, { slots }) {
    const shell = ref<InstanceType<typeof CmAppShell>>();
    const breadcrumbs = computed(() => showcaseBreadcrumbs(props.path, props.base));
    let disconnect: (() => void) | undefined;
    onMounted(() => {
      const root = shell.value?.$el;
      if (root instanceof HTMLElement) disconnect = mountShowcaseNavigation(root);
    });
    onBeforeUnmount(() => disconnect?.());

    return () => [
      h(
        CmLink,
        {
          class: 'cm-skip-link showcase-skip',
          href: props.base ? `${props.path}#showcase-main` : '#showcase-main',
          underline: 'always',
        },
        () => 'Skip to content',
      ),
      h(
        CmAppShell,
        {
          ref: shell,
          class: 'showcase-shell',
          layout: 'sidebar-content-aside',
          fillViewport: true,
          stickyHeader: true,
          stickySidebar: true,
          stickyAside: true,
          sidebarLabel: 'Catalog sidebar',
          asideLabel: 'Page outline',
          contentAppearance: 'plain',
          contentPadded: false,
        },
        {
          header: () =>
            h('div', { class: 'showcase-header cm-flex cm-flex-wrap cm-items-center cm-justify-between cm-gap-2' }, [
              h('div', { class: 'showcase-identity cm-flex cm-flex-wrap cm-min-w-0 cm-items-center cm-gap-2' }, [
                h(
                  CmLink,
                  {
                    class: 'showcase-brand cm-items-center cm-gap-2',
                    href: props.base ? './' : '/',
                    underline: 'none',
                  },
                  () => [
                    h('img', {
                      src: props.base ? './codemonster-logo-icon.svg' : '/codemonster-logo-icon.svg',
                      alt: '',
                      width: 20,
                      height: 20,
                    }),
                    h('span', { class: 'cm-font-semibold cm-text-primary' }, 'CodeMonster UI'),
                  ],
                ),
                h(CmBadge, () => props.adapter),
              ]),
              slots.theme?.(),
            ]),
          sidebar: () =>
            h('details', { class: 'showcase-navigation-disclosure', open: true }, [
              renderDisclosureToggle('Browse catalog'),
              renderShowcaseNavigation(props.path, props.base, props.adapter === 'Vanilla'),
            ]),
          aside: () =>
            h('details', { class: 'showcase-sections-disclosure', open: true }, [
              renderDisclosureToggle('On this page'),
              h('p', { class: 'showcase-aside-label cm-text-sm cm-text-muted' }, 'On this page'),
              renderShowcaseSectionNavigation(props.current, props.base ? props.path : '', props.sections),
            ]),
          default: () =>
            h(
              CmContainer,
              {
                id: 'showcase-main',
                class: [
                  'showcase-content cm-py-6',
                  props.current === 'core' && 'showcase-core',
                  props.current === 'layouts' && 'showcase-layouts',
                ],
                tabindex: -1,
              },
              () =>
                h('div', { class: 'showcase-catalog cm-flex cm-flex-col cm-gap-6' }, [
                  h(CmStack, { class: 'cm-gap-4' }, () => [
                    h(
                      CmPageHeader,
                      {
                        class: 'showcase-page-heading',
                        title: props.label,
                      },
                      breadcrumbs.value.length
                        ? {
                            breadcrumbs: () =>
                              h(
                                CmBreadcrumbs,
                                { items: breadcrumbs.value, ariaLabel: 'Catalog breadcrumb' },
                                { separator: () => h(CmIcon, { icon: chevronRight }) },
                              ),
                          }
                        : undefined,
                    ),
                    h(CmDivider, { class: 'showcase-page-divider', 'aria-hidden': true }),
                  ]),
                  slots.default?.(),
                ]),
            ),
        },
      ),
    ];
  },
});
