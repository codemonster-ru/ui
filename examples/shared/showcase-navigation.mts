import { CmButton } from '@codemonster-ru/ui-vue';
import { h } from 'vue';
import pages from './showcase-pages.json' with { type: 'json' };
import groups from './showcase-groups.json' with { type: 'json' };

export const coreShowcaseGroups = groups.filter(({ id }) => id !== 'layouts' && id !== 'icons');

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
              class: 'showcase-navigation__link',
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
