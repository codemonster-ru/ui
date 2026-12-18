<script setup lang="ts">
import { computed, useAttrs, type PropType } from 'vue';

import { mergeCmClasses, omitCmOwnedAttrs } from '../../internal/root-attributes';
import type { CmInlineElement } from './inline.types';

defineOptions({ inheritAttrs: false });
const elements: readonly CmInlineElement[] = ['div', 'nav', 'ul'];
const props = defineProps({
  as: { type: String, default: undefined },
  element: {
    type: String as PropType<CmInlineElement>,
    default: 'div',
    validator: (value: string) => ['div', 'nav', 'ul'].includes(value),
  },
  wrap: { type: Boolean, default: true },
});
const attrs = useAttrs();
const rootElement = computed(() => props.as ?? (elements.includes(props.element) ? props.element : 'div'));
const classes = computed(() => mergeCmClasses('cm-inline', props.wrap ? undefined : 'cm-inline--nowrap', attrs.class));
const rootAttrs = () => omitCmOwnedAttrs(attrs, []);
</script>

<template>
  <component :is="rootElement" v-bind="rootAttrs()" :class="classes"><slot /></component>
</template>
