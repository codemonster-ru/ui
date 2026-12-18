import {
  CmNavMenu,
  CmTableOfContents,
  type CmBreadcrumbItem,
  type CmNavMenuItem,
  type CmTableOfContentsItem,
} from '@codemonster-ru/ui-vue';
import { h } from 'vue';
import { resolveShowcaseRoute, showcaseCatalogGroups } from './showcase-catalog.mts';
import groups from './showcase-groups.json' with { type: 'json' };

export const coreShowcaseGroups = groups.filter(({ id }) => id !== 'layouts' && id !== 'icons');

const pageSections: Record<string, readonly CmTableOfContentsItem[]> = {
  core: [coreShowcaseGroups[0], { id: 'typography', title: 'Typography' }, ...coreShowcaseGroups.slice(1)].map(
    ({ id, title }) => ({ id, label: title }),
  ),
  layouts: [
    { id: 'layout-shells', label: 'Application shells' },
    { id: 'layout-primitives', label: 'Layout primitives' },
    { id: 'layout-components', label: 'Layout regions' },
  ],
  colors: [
    { id: 'primitive-scales', label: 'Palette' },
    { id: 'theme-pairings', label: 'Themes' },
    { id: 'contrast-matrix', label: 'Contrast' },
  ],
  icons: [
    { id: 'system-icons-heading', label: 'System' },
    { id: 'brand-icons-heading', label: 'Brands' },
  ],
};

export function showcaseBreadcrumbs(path: string, base: string): CmBreadcrumbItem[] {
  const { kind, label, path: active } = resolveShowcaseRoute(path.replace(/^\./, ''));
  if (kind === 'core') return [{ label: 'Catalog' }, { label }];
  if (kind === 'layouts') return [{ label: 'Catalog', href: `${base}/core/` }, { label }];

  for (const { id, title, items } of showcaseCatalogGroups) {
    const current = items.find(({ href }) => href === active);
    if (!current) continue;

    const currentItem = { label: current.label };
    if (id === 'components' || id === 'layouts') {
      const overview = items.find(({ group }) => !group);
      const section = pageSections[id === 'components' ? 'core' : 'layouts'].find(
        ({ label }) => label === current.group,
      );
      if (!overview || !section) return [];

      const href = `${base}${overview.href}`;
      return [{ label: title, href }, { label: section.label, href: `${href}#${section.id}` }, currentItem];
    }

    return [{ label: 'Catalog', href: `${base}/core/` }, { label: title }, currentItem];
  }

  return [];
}

export function renderShowcaseNavigation(path: string, base: string, staticCatalog: boolean) {
  const route = path
    .replace(/^\./, '')
    .replace(/\/index\.html$/, '')
    .replace(/\/$/, '');
  const active = route ? `${route}/` : '/core/';
  const allBranches: string[] = [];
  const items = showcaseCatalogGroups.map(({ id, title, items }): CmNavMenuItem => {
    const children: CmNavMenuItem[] = [];
    const subgroups = new Map<string, CmNavMenuItem[]>();
    for (const { href, label, group } of items) {
      const link = { label, value: href, href: `${base}${href}` };
      if (!group) {
        children.push(link);
        continue;
      }
      let subgroup = subgroups.get(group);
      if (!subgroup) {
        subgroup = [];
        subgroups.set(group, subgroup);
        const value = `${id}-${group.toLowerCase().replaceAll(' ', '-')}`;
        allBranches.push(value);
        children.push({ label: group, value, children: subgroup });
      }
      subgroup.push(link);
    }
    return { kind: 'group', value: id, label: title, children };
  });

  return h(CmNavMenu, {
    id: 'showcase-navigation',
    class: 'showcase-navigation',
    ariaLabel: 'Catalog',
    variant: 'sidebar',
    compact: false,
    items,
    value: active,
    expandedValues: staticCatalog ? allBranches : undefined,
    'data-showcase-static-catalog': staticCatalog ? '' : undefined,
  });
}

export function renderShowcaseSectionNavigation(
  current: string,
  fragmentBase: string,
  sections?: readonly CmTableOfContentsItem[],
) {
  return h(CmTableOfContents, {
    class: 'showcase-sections',
    ariaLabel: 'On this page',
    items: (sections ?? pageSections[current] ?? []).map((section) => ({
      ...section,
      href: `${fragmentBase}#${encodeURIComponent(section.id)}`,
    })),
  });
}
