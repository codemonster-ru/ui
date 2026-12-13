import Container from '@codemonster-ru/ui-layouts/historical/container';
import { VfButton } from '@codemonster-ru/ui-vue/historical/button';
import { createApp, h, nextTick } from 'vue';

createApp({ render: () => h(Container, { size: 'sm' }, () => h(VfButton, null, () => 'Save')) }).mount('#historical');
await nextTick();
document.querySelector('#historical')?.setAttribute('data-fixture-ready', '');
