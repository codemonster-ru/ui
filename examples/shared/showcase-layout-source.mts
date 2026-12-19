import { h, type FunctionalComponent } from 'vue';
import { CmLink, CmSection, CmStack } from '@codemonster-ru/ui-vue';
import sources from './showcase-layout-source.json' with { type: 'json' };

type Adapter = 'vue' | 'vanilla';

function sourceLink(adapter: Adapter, path: string, label = path.split('/').at(-1), labelledBy?: string) {
  const base = adapter === 'vue' ? '/recipe-source/' : './recipe-source/';
  return h(
    CmLink,
    {
      id: labelledBy ? `recipe-source-${path}` : undefined,
      class: 'showcase-recipe-source-link',
      href: `${base}${path}.txt`,
      underline: 'always',
      target: '_blank',
      rel: 'noopener',
      'aria-labelledby': labelledBy ? `recipe-source-${path} ${labelledBy}` : undefined,
    },
    () => label,
  );
}

export const LayoutRecipeSources: FunctionalComponent<{ adapter: Adapter }> = ({ adapter }) =>
  h(CmSection, { surface: true, 'aria-labelledby': 'layout-recipe-source', 'data-showcase-recipe-sources': '' }, () => [
    h('h2', { id: 'layout-recipe-source', class: 'showcase-component-title' }, 'Recipe source'),
    h(CmStack, { element: 'ul', class: 'showcase-recipe-source', role: 'list' }, () =>
      [...sources.shared, ...sources[adapter]].map((path) => h('li', [sourceLink(adapter, path)])),
    ),
  ]);

export const LayoutRecipe: FunctionalComponent<{ slug: string; showRenderedHtml?: boolean }> = (
  { slug, showRenderedHtml },
  { slots },
) => {
  return h(
    CmStack,
    {
      'data-showcase-recipe': slug,
      class: 'showcase-layout-recipe',
    },
    () => [
      slots.default?.(),
      showRenderedHtml ? sourceLink('vanilla', `${slug}.html`, 'Rendered HTML', `component-${slug}`) : null,
    ],
  );
};
