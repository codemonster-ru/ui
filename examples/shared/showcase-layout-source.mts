import { h, type FunctionalComponent } from 'vue';
import sources from './showcase-layout-source.json' with { type: 'json' };

export const LayoutRecipe: FunctionalComponent<{ slug: string; adapter: 'vue' | 'vanilla' }> = (
  { slug, adapter },
  { slots },
) => {
  const base = adapter === 'vue' ? '/recipe-source/' : './recipe-source/';
  const sourceLink = (path: string, label: string) =>
    h('li', [h('a', { href: `${base}${path}.txt`, target: '_blank', rel: 'noopener' }, label)]);
  const heading = `recipe-${slug}`;
  return h('section', { 'data-showcase-recipe': slug, class: 'showcase-layout-recipe', 'aria-labelledby': heading }, [
    h('p', { id: heading, class: 'showcase-muted' }, [
      h('strong', 'Application recipe'),
      ' · Includes application CSS, sample data and interactions.',
    ]),
    slots.default?.(),
    h('details', { class: 'showcase-recipe-source' }, [
      h('summary', 'View recipe source'),
      h('ul', [
        ...(adapter === 'vanilla' ? [sourceLink(`${slug}.html`, 'Rendered HTML')] : []),
        ...[...sources.shared, ...sources[adapter]].map((path) => sourceLink(path, path.split('/').at(-1)!)),
      ]),
    ]),
  ]);
};
