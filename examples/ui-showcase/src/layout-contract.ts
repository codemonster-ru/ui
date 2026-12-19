import { createApp } from 'vue';
import { layoutExamples } from '../../shared/showcase-layout-data.mts';
import { followShowcaseFrameTheme } from '../../shared/showcase-theme.js';
import '@codemonster-ru/ui-tokens/tokens.css';
import '@codemonster-ru/ui-css/fonts.css';
import '@codemonster-ru/ui-css/styles.css';
import { renderCanonicalVueSample } from './ContractExamples';

const requested = new URLSearchParams(location.search).get('layout');
const example = layoutExamples.find(({ slug }) => slug === requested);
if (!example) throw new Error('Unknown showcase layout component.');

document.title = `${example.title} component example`;
followShowcaseFrameTheme(() => {}, true);
createApp({ render: () => renderCanonicalVueSample(example.slug) }).mount('#app');
