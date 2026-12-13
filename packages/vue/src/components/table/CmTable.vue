<script setup lang="ts">
import { computed, useAttrs, type PropType } from 'vue';

import { mergeCmClasses, omitCmOwnedAttrs } from '../../internal/root-attributes';
import type { CmTableDensity } from './table.types';

defineOptions({ inheritAttrs: false });
const props = defineProps({
  caption: { type: String, default: '' },
  scrollRegionLabel: { type: String, default: '' },
  density: {
    type: String as PropType<CmTableDensity>,
    default: undefined,
    validator: (value: string) => ['default', 'compact'].includes(value),
  },
  compact: Boolean,
  striped: Boolean,
  columnDividers: Boolean,
  stickyHeader: Boolean,
});
const attrs = useAttrs();
const scrollRegionLabel = computed(() => props.scrollRegionLabel?.trim() || undefined);
const rootClasses = computed(() => mergeCmClasses('cm-table-wrap', attrs.class));
const tableClasses = computed(() =>
  mergeCmClasses(
    'cm-table',
    props.density === 'compact' || (props.density === undefined && props.compact) ? 'cm-table--compact' : undefined,
    props.striped ? 'cm-table--striped' : undefined,
    props.columnDividers ? 'cm-table--column-dividers' : undefined,
    props.stickyHeader ? 'cm-table--sticky-header' : undefined,
  ),
);
const rootAttrs = () => omitCmOwnedAttrs(attrs, []);
</script>

<template>
  <div v-bind="rootAttrs()" :class="rootClasses">
    <div
      class="cm-table__scroll"
      :role="scrollRegionLabel ? 'region' : undefined"
      :tabindex="scrollRegionLabel ? 0 : undefined"
      :aria-label="scrollRegionLabel"
    >
      <table :class="tableClasses">
        <caption v-if="$slots.caption || props.caption" class="cm-table__caption">
          <slot name="caption">{{ props.caption }}</slot>
        </caption>
        <thead v-if="$slots.header" class="cm-table__head">
          <slot name="header" />
        </thead>
        <tbody v-if="$slots.default" class="cm-table__body">
          <slot />
        </tbody>
        <tfoot v-if="$slots.footer" class="cm-table__foot">
          <slot name="footer" />
        </tfoot>
      </table>
    </div>
  </div>
</template>
