<script setup lang="ts">
import { computed } from 'vue';
import { CmInline, CmStack, CmSwitch, CmTabs } from '@codemonster-ru/ui-vue';
import { regionControls, shellTabs, type ShellLayout } from '../../shared/showcase-layout-data.mts';

defineOptions({ inheritAttrs: false });
const { slug } = defineProps<{ slug: 'app-shell' | 'document-layout' }>();
const layout = defineModel<ShellLayout>('layout', { required: true });
const options = defineModel<string[]>('options', { required: true });
const controls = computed(() =>
  regionControls.filter(({ key }) => (slug === 'document-layout' ? key !== 'plain' : key !== 'notches')),
);

function setLayout(value: string) {
  const tab = shellTabs.find((item) => item.value === value);
  if (tab) layout.value = tab.value;
}

function setOption(key: string, checked: boolean) {
  options.value = checked ? [...options.value, key] : options.value.filter((option) => option !== key);
}
</script>

<template>
  <CmStack class="layout-preview__controls">
    <CmTabs
      :id="slug + '-regions'"
      :model-value="layout"
      :items="shellTabs"
      variant="underline"
      scroll-controls
      @update:model-value="setLayout"
    />
    <CmInline>
      <span
        v-for="{ key, label } in controls"
        :key="key"
        class="cm-min-w-0"
        :hidden="(key === 'sidebar' && layout === 'content') || (key === 'aside' && layout !== 'sidebar-content-aside')"
        :data-region-option="key"
      >
        <CmSwitch
          :model-value="options.includes(key)"
          :aria-label="label"
          :data-region-control="key"
          size="sm"
          @update:model-value="setOption(key, $event)"
        >
          <span data-showcase-application-content="label" class="cm-text-sm">
            <template v-if="key === 'subheader' || key === 'content-subheader'"
              >{{ key === 'subheader' ? 'Sub' : 'Content sub' }}<wbr />header</template
            >
            <template v-else>{{ label }}</template>
          </span>
        </CmSwitch>
      </span>
    </CmInline>
  </CmStack>
</template>
