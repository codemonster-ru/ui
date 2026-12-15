import { defineComponent, h, type PropType } from 'vue';
import { showcaseComponentCases, showcasePanelExamples, type ShowcaseCase } from '../../shared/showcase-cases.mts';
import {
  ShowcaseCanonicalVueCase,
  renderLayoutContractFrame,
  renderShowcasePanel,
  selectShowcaseCanonicalCase,
  staticShowcaseContent,
} from '../../shared/showcase-render.mts';

const manifests = import.meta.glob<Parameters<typeof showcaseComponentCases>[2] & { description?: string }>(
  '../../../contracts/*/manifest.json',
  { eager: true, import: 'default' },
);
const fixtures = import.meta.glob<ShowcaseCase>('../../../contracts/*/cases/*.case.json', {
  eager: true,
  import: 'default',
});
const byComponent = new Map<string, ShowcaseCase[]>();
for (const [path, fixture] of Object.entries(fixtures)) {
  const slug = path.split('/').at(-3)!;
  const cases = byComponent.get(slug) ?? [];
  cases.push(fixture);
  byComponent.set(slug, cases);
}
const options = {
  avatar: new URL('../../../contracts/avatar/fixture.png', import.meta.url).href,
  staticContent: staticShowcaseContent,
};

const canonicalFixture = (slug: string) => selectShowcaseCanonicalCase(slug, byComponent.get(slug) ?? []);
export const includeContractFixtures = import.meta.env.MODE === 'consumer-parity';

export function renderCanonicalVueSample(slug: string) {
  return h(ShowcaseCanonicalVueCase, { slug, fixture: canonicalFixture(slug), options });
}

export function renderContractFixture(slug: string) {
  return includeContractFixtures ? renderCanonicalVueSample(slug) : null;
}

export function componentShowcaseDescription(slug: string) {
  return manifests[`../../../contracts/${slug}/manifest.json`]?.description;
}

export function componentShowcaseExamples(slug: string) {
  return showcasePanelExamples(slug, (component) =>
    showcaseComponentCases(
      component,
      byComponent.get(component) ?? [],
      manifests[`../../../contracts/${component}/manifest.json`],
    ),
  );
}

export default defineComponent({
  name: 'ContractExamples',
  props: {
    slug: { type: String, required: true },
    heading: { type: String as PropType<'h2' | 'h3'>, default: 'h3' },
  },
  setup({ slug, heading }, { slots }) {
    const examples = componentShowcaseExamples(slug);
    return () =>
      renderShowcasePanel(
        slug,
        heading,
        examples,
        options,
        slots.default,
        includeContractFixtures
          ? () => [
              slots.default
                ? renderLayoutContractFrame(slug, canonicalFixture(slug).id, {
                    src: `/layout-contract.html?layout=${slug}`,
                  })
                : renderCanonicalVueSample(slug),
              slug === 'data-table' ? renderCanonicalVueSample('column-chooser') : null,
            ]
          : undefined,
      );
  },
});
