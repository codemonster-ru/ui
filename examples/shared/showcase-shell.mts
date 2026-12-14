import { CmAppShell } from '@codemonster-ru/ui-layouts';
import { CmBadge, CmContainer, CmDivider, CmLink, CmPageHeader, CmStack } from '@codemonster-ru/ui-vue';
import { h, type FunctionalComponent } from 'vue';
import { renderShowcaseNavigation, renderShowcaseSectionNavigation } from './showcase-navigation.mts';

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
            h(CmStack, { class: 'showcase-catalog cm-gap-4' }, () => [
              h(CmPageHeader, { class: 'showcase-page-heading', title: label }),
              h(CmDivider, { 'aria-hidden': 'true' }),
              slots.default?.(),
            ]),
        ),
    },
  ),
];
