import { cmTypographyTokens } from '@codemonster-ru/ui-tokens';
import { CmGrid, CmLink } from '@codemonster-ru/ui-vue';
import { h, type VNode, type VNodeChild } from 'vue';
import { ShowcaseGroup } from './showcase-shell.mts';
import { ShowcaseExampleGroup, showcaseSampleCaptionClass } from './ShowcaseExampleGroup.mts';

const text = 'Aa Zz 012345';
const sizeScale = ['3xl', '2xl', 'xl', 'lg', 'md', 'sm', 'xs'];
const families = ['base', 'heading', 'mono'];
const weights = [
  ['regular', cmTypographyTokens.fontWeightRegular],
  ['medium', cmTypographyTokens.fontWeightMedium],
  ['semibold', cmTypographyTokens.fontWeightSemibold],
  ['bold', cmTypographyTokens.fontWeightBold],
];
const leading = [
  ['tight', cmTypographyTokens.lineHeightTight],
  ['normal', cmTypographyTokens.lineHeightNormal],
  ['relaxed', cmTypographyTokens.lineHeightRelaxed],
];

const titles = {
  sizes: 'Headings and sizes',
  families: 'Font families',
  weights: 'Font weights',
  leading: 'Line heights',
  roles: 'Text roles',
  native: 'Native HTML',
};

function typographyHeadingId(title: string) {
  return `typography-${title.toLowerCase().replaceAll(' ', '-')}`;
}

export const typographyShowcaseSections = [
  { id: 'typography', label: 'Typography samples' },
  ...Object.values(titles).map((label) => ({ id: typographyHeadingId(label), label, level: 2 })),
];

function renderSection(title: string, samples: VNode[], dedicated: boolean) {
  return h(
    ShowcaseExampleGroup,
    {
      class: 'showcase-variant cm-row-gap-4',
      title,
      headingId: dedicated ? typographyHeadingId(title) : undefined,
      focusHeading: dedicated,
    },
    () => samples,
  );
}

function sample(label: string, className: string, content: VNodeChild = text, heading?: string) {
  return h('div', { class: 'showcase-typography-row cm-flex cm-flex-col cm-items-center cm-min-w-0 cm-gap-2' }, [
    h('code', { class: showcaseSampleCaptionClass }, label),
    h(heading ?? 'p', { class: className, 'aria-hidden': heading ? true : undefined }, [content]),
  ]);
}

function renderSamples(path: string, dedicated: boolean) {
  const section = (title: string, samples: VNode[]) => renderSection(title, samples, dedicated);
  return h(CmGrid, { class: 'showcase-typography cm-items-start' }, () => [
    section(
      titles.sizes,
      sizeScale.map((size, index) => {
        const heading = index < 6 ? `h${index + 1}` : undefined;
        return sample(
          heading ? `${heading} · ${size}` : size,
          `cm-text-${size} ${heading ? 'cm-font-heading cm-font-bold cm-leading-tight' : 'cm-font-base cm-font-regular cm-leading-normal'}`,
          'Release notes',
          heading,
        );
      }),
    ),
    section(
      titles.families,
      families.map((family) => sample(family, `cm-font-${family}`)),
    ),
    section(
      titles.weights,
      weights.map(([weight, value]) => sample(`${weight} · ${value}`, `cm-font-${weight}`)),
    ),
    section(
      titles.leading,
      leading.map(([height, value]) =>
        sample(`${height} · ${value}`, `cm-leading-${height}`, ['Publish updates.', h('br'), 'Review changes.']),
      ),
    ),
    section(titles.roles, [
      sample('body', 'cm-text-md cm-font-regular cm-leading-normal'),
      sample('label', 'cm-text-md cm-font-medium cm-leading-tight'),
      sample('caption', 'cm-text-xs cm-font-medium cm-leading-normal'),
    ]),
    section(titles.native, [
      h('div', { class: 'showcase-typography-native cm-flex cm-flex-col cm-items-center cm-min-w-0 cm-gap-4' }, [
        h('p', [
          'A paragraph with a ',
          h(CmLink, { href: `${path}#typography`, underline: 'always' }, () => 'link'),
          ', ',
          h('strong', 'bold text'),
          ', and ',
          h('code', 'inline code'),
          '.',
        ]),
        h('p', 'An update is available. Open the changelog.'),
        h('ul', [h('li', 'Unordered item')]),
        h('ol', [h('li', 'Ordered item')]),
        h('blockquote', 'Blockquote'),
      ]),
    ]),
  ]);
}

export function renderShowcaseTypography(path = '', dedicated = false) {
  return h(
    ShowcaseGroup,
    { id: 'typography', title: dedicated ? 'Typography samples' : 'Typography', divider: !dedicated },
    () => renderSamples(path, dedicated),
  );
}
