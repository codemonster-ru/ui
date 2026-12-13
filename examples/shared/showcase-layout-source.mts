import { h, type FunctionalComponent } from 'vue';
import sources from './showcase-layout-source.json' with { type: 'json' };

type Adapter = 'vue' | 'vanilla';

function sourceLink(adapter: Adapter, path: string, label = path.split('/').at(-1), labelledBy?: string) {
  const base = adapter === 'vue' ? '/recipe-source/' : './recipe-source/';
  return h(
    'a',
    {
      id: labelledBy ? `recipe-source-${path}` : undefined,
      class: 'showcase-recipe-source-link',
      href: `${base}${path}.txt`,
      target: '_blank',
      rel: 'noopener',
      'aria-labelledby': labelledBy ? `recipe-source-${path} ${labelledBy}` : undefined,
    },
    label,
  );
}

export const LayoutRecipeSources: FunctionalComponent<{ adapter: Adapter }> = ({ adapter }) =>
  h('section', { 'aria-labelledby': 'layout-recipe-source', 'data-showcase-recipe-sources': '' }, [
    h('h2', { id: 'layout-recipe-source', class: 'showcase-component-title' }, 'Recipe source'),
    h(
      'ul',
      { class: 'showcase-recipe-source', role: 'list' },
      [...sources.shared, ...sources[adapter]].map((path) => h('li', [sourceLink(adapter, path)])),
    ),
  ]);

export const LayoutRecipe: FunctionalComponent<{ slug: string; showRenderedHtml?: boolean }> = (
  { slug, showRenderedHtml },
  { slots },
) => {
  const heading = `recipe-${slug}`;
  return h(
    'section',
    {
      'data-showcase-recipe': slug,
      class: 'showcase-layout-recipe',
      'aria-labelledby': `component-${slug} ${heading}`,
    },
    [
      h('p', { id: heading, class: 'showcase-muted' }, [
        h('strong', 'Application recipe'),
        ' · Includes application CSS, sample data and interactions.',
      ]),
      slots.default?.(),
      showRenderedHtml ? sourceLink('vanilla', `${slug}.html`, 'Rendered HTML', `component-${slug}`) : null,
    ],
  );
};
