import groups from './showcase-groups.json' with { type: 'json' };

type ShowcasePageKind = 'core' | 'layouts' | 'colors' | 'icons' | 'typography' | 'component' | 'recipe';

interface ShowcaseRoute {
  kind: ShowcasePageKind;
  label: string;
  path: string;
  slug?: string;
}

interface ShowcaseCatalogItem {
  label: string;
  href: string;
  group?: string;
}

const overview: ShowcaseRoute = { kind: 'core', label: 'Core', path: '/core/' };
const layoutOverview: ShowcaseRoute = { kind: 'layouts', label: 'Layouts', path: '/layouts/' };
const foundations: ShowcaseRoute[] = [
  { kind: 'colors', label: 'Colors', path: '/colors/' },
  { kind: 'typography', label: 'Typography', path: '/foundations/typography/' },
  { kind: 'icons', label: 'Icons', path: '/icons/' },
];
const recipes: ShowcaseRoute[] = [
  { kind: 'recipe', label: 'Code Block', path: '/recipes/code-block/', slug: 'code-block' },
  { kind: 'recipe', label: 'Playground', path: '/recipes/playground/', slug: 'playground' },
];

function componentRoute(slug: string, family: 'components' | 'layouts'): ShowcaseRoute & { slug: string } {
  const label = slug.replace(/(^|-)([a-z])/g, (_match, separator: string, letter: string) => {
    return (separator ? ' ' : '') + letter.toUpperCase();
  });
  return { kind: 'component', label, path: `/${family}/${slug}/`, slug };
}

const components = groups
  .filter(({ id }) => id !== 'layouts' && id !== 'icons')
  .flatMap(({ id, title, components: slugs }) => {
    // The catalog overview presents Column Chooser in the Data Table examples.
    const entries =
      id === 'surfaces'
        ? [...slugs, 'column-chooser']
        : id === 'modals'
          ? slugs.flatMap((slug) => (slug === 'dialog' ? [slug, 'confirm-dialog'] : [slug]))
          : slugs;
    return entries.map((slug) => ({ route: componentRoute(slug, 'components'), group: title }));
  });
const layouts = (groups.find(({ id }) => id === 'layouts')?.components ?? []).map((slug) =>
  componentRoute(slug, 'layouts'),
);
const layoutPrimitives = new Set(['container', 'grid', 'inline', 'section', 'stack']);

function layoutGroup(slug: string) {
  if (layoutPrimitives.has(slug)) return 'Layout primitives';
  if (slug.endsWith('-area')) return 'Layout regions';
  return 'Application shells';
}

function link({ label, path }: ShowcaseRoute): ShowcaseCatalogItem {
  return { label, href: path };
}

export const showcaseCatalogGroups: { id: string; title: string; items: ShowcaseCatalogItem[] }[] = [
  { id: 'foundations', title: 'Foundations', items: foundations.map(link) },
  {
    id: 'components',
    title: 'Components',
    items: [
      { label: 'Component overview', href: overview.path },
      ...components.map(({ route, group }) => ({ ...link(route), group })),
    ],
  },
  {
    id: 'layouts',
    title: 'Layouts',
    items: [
      { label: 'Layout overview', href: layoutOverview.path },
      ...layouts.map((route) => ({ ...link(route), group: layoutGroup(route.slug) })),
    ],
  },
  { id: 'recipes', title: 'Recipes', items: recipes.map(link) },
];

const routes = [
  overview,
  layoutOverview,
  ...foundations,
  ...components.map(({ route }) => route),
  ...layouts,
  ...recipes,
];

export const showcasePagePaths = routes.map(({ path }) => path.slice(1, -1));

export const showcaseSectionRedirects = [
  { section: 'components', route: overview },
  { section: 'foundations', route: foundations[0] },
  { section: 'recipes', route: recipes[0] },
  { section: 'components/icon-button', route: componentRoute('button', 'components') },
];

export function renderShowcaseSectionRedirect({ label, path }: ShowcaseRoute, section: string) {
  const href = `${'../'.repeat(section.split('/').length)}${path.slice(1)}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="refresh" content="0; URL=${href}" />
  <link rel="canonical" href="${href}" />
  <title>${label} · CodeMonster UI</title>
</head>
<body>
  <main><a href="${href}">Continue to ${label}</a></main>
</body>
</html>
`;
}

export function resolveShowcaseRoute(pathname: string): ShowcaseRoute {
  const page = pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  return routes.find(({ path }) => path.slice(0, -1) === page) ?? overview;
}
