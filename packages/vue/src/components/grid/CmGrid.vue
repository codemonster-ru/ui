<script setup lang="ts">
import { computed, useAttrs, type PropType } from 'vue';

import { mergeCmClasses, omitCmOwnedAttrs } from '../../internal/root-attributes';
import type { CmGridElement } from './grid.types';

defineOptions({ inheritAttrs: false });
const elements: readonly CmGridElement[] = ['div', 'section', 'ul', 'ol'];
const props = defineProps({
  as: { type: String, default: undefined },
  element: {
    type: String as PropType<CmGridElement>,
    default: 'div',
    validator: (value: string) => ['div', 'section', 'ul', 'ol'].includes(value),
  },
});
const attrs = useAttrs();
const rootElement = computed(() => props.as ?? (elements.includes(props.element) ? props.element : 'div'));
const classes = computed(() => mergeCmClasses('cm-grid', attrs.class));
const rootAttrs = () => omitCmOwnedAttrs(attrs, []);
</script>

<template>
  <component :is="rootElement" v-bind="rootAttrs()" :class="classes"><slot /></component>
</template>
