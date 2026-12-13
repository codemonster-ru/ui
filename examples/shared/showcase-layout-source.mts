import { h, type FunctionalComponent } from 'vue';
import sources from './showcase-layout-source.json' with { type: 'json' };

type Adapter = 'vue' | 'vanilla';

function sourceLink(adapter: Adapter, path: string, label = path.split('/').at(-1)) {
  const base = adapter === 'vue' ? '/recipe-source/' : './recipe-source/';
  return h('li', [h('a', { href: `${base}${path}.txt`, target: '_blank', rel: 'noopener' }, label)]);
}

const formExamples = new Set([
  'checkbox',
  'date-picker',
  'field',
  'fieldset',
  'input',
  'radio',
  'select',
  'switch',
  'textarea',
]);
const stateExamples: Record<string, { title: string; description: string }> = {
  'confirm-dialog': {
    title: 'Application confirmation',
    description: 'The example records confirm and cancel actions and simulates completing a request.',
  },
  'data-table': {
    title: 'Application table data',
    description: 'The examples provide rows, update the displayed page and manage visible columns.',
  },
  'nav-menu': {
    title: 'Application navigation state',
    description: 'The example selects an item in place and keeps local routes within the catalog.',
  },
  'skeleton-gate': {
    title: 'Simulated loading',
    description: 'The example waits for a short delay before revealing the invoice.',
  },
};
const validation = {
  title: 'Application form validation',
  description: 'The example checks the entered values and manages error and reset states.',
};

export const ShowcaseStateExample: FunctionalComponent<{ slug: string; adapter: Adapter }> = ({ slug, adapter }) => {
  const behavior = formExamples.has(slug) ? validation : stateExamples[slug];
  if (!behavior) return null;
  return h('details', { class: 'showcase-recipe-source', 'data-showcase-application-state': slug }, [
    h('summary', behavior.title),
    h('p', behavior.description),
    h(
      'ul',
      sources.states.map((path) => sourceLink(adapter, path)),
    ),
  ]);
};

export const LayoutRecipe: FunctionalComponent<{ slug: string; adapter: Adapter }> = ({ slug, adapter }, { slots }) => {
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
      h('details', { class: 'showcase-recipe-source' }, [
        h('summary', 'View recipe source'),
        h('ul', [
          ...(adapter === 'vanilla' ? [sourceLink(adapter, `${slug}.html`, 'Rendered HTML')] : []),
          ...[...sources.shared, ...sources[adapter]].map((path) => sourceLink(adapter, path)),
        ]),
      ]),
    ],
  );
};
