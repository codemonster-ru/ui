import { createApp, h, type Component } from 'vue';
import { CmThemeProvider } from '@codemonster-ru/ui-vue';
import { showcaseThemeStorageKey } from '../../shared/showcase-theme.js';
import '@codemonster-ru/ui-tokens/tokens.css';
import '@codemonster-ru/ui-tokens/breakpoints.css';
import '@codemonster-ru/ui-css/fonts.css';
import '@codemonster-ru/ui-css/styles.css';
import '@codemonster-ru/ui-utilities/utilities.css';
import '../../shared/showcase-layout-preview.css';
import App from './App.vue';

createApp({
  render: () => h(CmThemeProvider, { storageKey: showcaseThemeStorageKey }, { default: () => h(App as Component) }),
}).mount('#app');
