import { CmAppShell } from '@codemonster-ru/ui-layouts';
import { CmBadge, CmContainer, CmDivider, CmGrid, CmLink, CmPageHeader, CmStack } from '@codemonster-ru/ui-vue';
import { h, type FunctionalComponent } from 'vue';
import { renderShowcaseNavigation, renderShowcaseSectionNavigation } from './showcase-navigation.mts';

export const showcaseGroupTitleClass = 'showcase-group-label cm-text-3xl cm-font-semibold cm-leading-tight';

export const ShowcaseGroup: FunctionalComponent<{ id: string; title: string; grid?: boolean }> = (
  { id, title, grid },
  { slots },
) =>
  h(
    CmStack,
    { element: 'section', id, class: 'showcase-group', 'aria-labelledby': `group-${id}`, tabindex: -1 },
    () => [
      h(CmDivider, { class: 'showcase-group-divider', 'aria-hidden': true }),
      h('h2', { id: `group-${id}`, class: showcaseGroupTitleClass }, title),
      grid
        ? h(CmGrid, { class: 'showcase-component-list' }, () => slots.default?.())
        : h('div', { class: 'showcase-component-list cm-flex cm-flex-col cm-gap-6' }, slots.default?.()),
    ],
  );

export const ShowcaseShell: FunctionalComponent<{
  adapter: 'Vue' | 'Vanilla';
  current: string;
  label: string;
  path: string;
  base: string;
}> = ({ adapter, current, label, path, base }, { slots }) => [
  h(
    CmLink,
    {
      class: 'cm-skip-link showcase-skip',
      href: base ? `${path}#showcase-main` : '#showcase-main',
      underline: 'always',
    },
    () => 'Skip to content',
  ),
  h(
    CmAppShell,
    {
      class: 'showcase-shell',
      layout: 'sidebar-content',
      fillViewport: true,
      stickyHeader: false,
      stickySidebar: true,
      contentAppearance: 'plain',
      contentPadded: false,
    },
    {
      header: () =>
        h(
          'div',
          { class: 'showcase-topbar showcase-header cm-flex cm-flex-wrap cm-items-center cm-justify-between cm-gap-2' },
          [
            h('div', { class: 'showcase-identity cm-flex cm-flex-wrap cm-min-w-0 cm-items-center cm-gap-2' }, [
              h(CmLink, { class: 'showcase-brand', href: base ? './' : '/', underline: 'none' }, () =>
                h('span', { class: 'cm-font-semibold cm-text-primary' }, 'CodeMonster UI'),
              ),
              h(CmBadge, () => adapter),
            ]),
            renderShowcaseNavigation(current, path, base),
            slots.theme?.(),
          ],
        ),
      sidebar: () => renderShowcaseSectionNavigation(current, base ? path : ''),
      default: () =>
        h(
          CmContainer,
          {
            id: 'showcase-main',
            class: [
              'showcase-content cm-py-6',
              current === 'core' && 'showcase-core',
              current === 'layouts' && 'showcase-layouts',
            ],
            tabindex: -1,
          },
          () =>
            h('div', { class: 'showcase-catalog cm-flex cm-flex-col cm-gap-6' }, [
              h(CmPageHeader, { class: 'showcase-page-heading', title: label }),
              slots.default?.(),
            ]),
        ),
    },
  ),
];
