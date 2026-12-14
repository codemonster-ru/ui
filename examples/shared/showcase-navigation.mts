import { CmButton } from '@codemonster-ru/ui-vue';
import { h } from 'vue';
import pages from './showcase-pages.json' with { type: 'json' };
import groups from './showcase-groups.json' with { type: 'json' };

export const coreShowcaseGroups = groups.filter(({ id }) => id !== 'layouts' && id !== 'icons');
const otherSections = {
  layouts: [
    { id: 'layout-shells', title: 'Application shells' },
    { id: 'layout-primitives', title: 'Layout primitives' },
    { id: 'layout-components', title: 'Layout regions' },
  ],
  colors: [
    { id: 'primitive-scales', title: 'Palette' },
    { id: 'theme-pairings', title: 'Themes' },
    { id: 'contrast-matrix', title: 'Contrast' },
  ],
  icons: [
    { id: 'system-icons-heading', title: 'System' },
    { id: 'brand-icons-heading', title: 'Brands' },
  ],
};

export function renderShowcaseNavigation(current: string, path: string, base: string) {
  const route = path.startsWith('./') ? path.slice(1) : path;
  return h('nav', { class: 'showcase-navigation', id: 'showcase-navigation', 'aria-label': 'Site navigation' }, [
    h(
      'ul',
      { class: 'showcase-navigation__primary cm-flex cm-flex-wrap cm-gap-1 cm-m-0 cm-p-0' },
      pages.map(({ id, label }) => {
        const href = `/${id}/`;
        const state =
          route === href || route === href.slice(0, -1) || (id === 'core' && route === '/') ? 'page' : 'location';
        return h('li', { class: 'cm-block' }, [
          h(
            CmButton,
            {
              class: ['showcase-navigation__link', id === current && 'cm-font-semibold'],
              href: `${base}${href}`,
              size: 'md',
              variant: id === current ? 'secondary' : 'ghost',
              'aria-current': id === current ? state : undefined,
            },
            () => label,
          ),
        ]);
      }),
    ),
  ]);
}

export function renderShowcaseSectionNavigation(current: string, fragmentBase: string) {
  const sections =
    current === 'layouts' || current === 'colors' || current === 'icons'
      ? otherSections[current]
      : [coreShowcaseGroups[0], { id: 'typography', title: 'Typography' }, ...coreShowcaseGroups.slice(1)];
  return h(
    'nav',
    { class: 'showcase-sections cm-grid cm-grid-cols-1 cm-gap-2', 'aria-labelledby': 'showcase-sections-label' },
    [
      h(
        'p',
        { id: 'showcase-sections-label', class: 'cm-m-0 cm-text-xs cm-font-semibold cm-text-muted' },
        'On this page',
      ),
      h(
        'ul',
        { class: 'showcase-sections__list cm-flex cm-flex-wrap cm-lg-flex-col cm-gap-1 cm-m-0 cm-p-0' },
        sections.map(({ id, title }) =>
          h('li', { class: 'cm-block cm-min-w-0' }, [
            h(
              CmButton,
              {
                class: 'showcase-sections__link cm-justify-start',
                href: `${fragmentBase}#${id}`,
                size: 'md',
                variant: 'ghost',
                block: true,
              },
              () => title,
            ),
          ]),
        ),
      ),
    ],
  );
}
