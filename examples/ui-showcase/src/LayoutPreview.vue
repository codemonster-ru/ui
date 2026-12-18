<script setup lang="ts">
import { vDevPreview } from './dev-previews';
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { CmFieldset, CmRadio } from '@codemonster-ru/ui-vue';
import {
  initialShellLayout,
  layoutExamples,
  layoutPreviewChoices,
  setupAsideChoices,
  type LayoutExampleSlug,
  type ShellLayout,
} from '../../shared/showcase-layout-data.mts';
import { fitShellPreviewForLayout, restoreLayoutPreviewControls } from '../../shared/showcase-layout-recipes.js';
import LayoutRegionControls from './LayoutRegionControls.vue';
import { LayoutRecipe } from '../../shared/showcase-layout-source.mts';

const { slug, title } = defineProps<{ slug: LayoutExampleSlug; title: string }>();
const example = layoutExamples.find((item) => item.slug === slug)!;
const eager = slug === 'admin-shell';
const deferInDev = import.meta.env.DEV && !eager;
const source = '/layout-example.html?layout=' + slug;
const selection = ref('fit');
const setupAside = ref('left');
const layout = ref<ShellLayout>(initialShellLayout);
const options = ref<string[]>([]);
const frame = useTemplateRef<HTMLIFrameElement>('frame');
let stopRestore: (() => void) | undefined;

onMounted(() => {
  if (!frame.value) return;
  stopRestore = restoreLayoutPreviewControls(
    frame.value,
    (width) => (selection.value = width),
    (position) => (setupAside.value = position),
  );
});
onBeforeUnmount(() => stopRestore?.());

function setLayout(value: ShellLayout) {
  layout.value = value;
  if (frame.value) {
    fitShellPreviewForLayout(frame.value, value, (width) => (selection.value = width));
  }
}
</script>

<template>
  <LayoutRecipe :slug="slug">
    <CmFieldset :id="`${slug}-preview-width`" class="layout-preview__sizes" label="Width">
      <div class="layout-preview__width-options cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4">
        <CmRadio
          v-for="{ value, label } in layoutPreviewChoices"
          :key="value"
          v-model="selection"
          :name="slug + '-width'"
          :value="value"
          :label="label"
          size="sm"
        />
      </div>
    </CmFieldset>
    <CmFieldset v-if="slug === 'setup-layout'" id="setup-preview-aside" label="Aside position">
      <div class="cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4">
        <CmRadio
          v-for="{ value, label } in setupAsideChoices"
          :key="value"
          v-model="setupAside"
          name="setup-preview-aside"
          :value="value"
          :label="label"
          size="sm"
        />
      </div>
    </CmFieldset>
    <LayoutRegionControls
      v-if="slug === 'app-shell' || slug === 'document-layout'"
      v-model:options="options"
      :layout="layout"
      :slug="slug"
      @update:layout="setLayout"
    />
    <div
      class="layout-preview__viewport cm-table__scroll cm-surface cm-surface--subtle cm-focus-within-ring"
      role="region"
      :aria-label="title + ' preview viewport'"
      tabindex="0"
    >
      <iframe
        ref="frame"
        v-dev-preview="deferInDev ? source : undefined"
        class="layout-preview__frame cm-block cm-border-0 cm-focus-ring"
        :class="{ 'cm-w-full': selection === 'fit' }"
        :src="deferInDev ? undefined : source"
        :title="title + ' preview'"
        :data-fit="selection === 'fit' ? '' : undefined"
        :data-setup-preview-aside="slug === 'setup-layout' ? setupAside : undefined"
        :data-shell-preview-layout="slug === 'app-shell' || slug === 'document-layout' ? layout : undefined"
        :data-shell-preview-options="slug === 'app-shell' || slug === 'document-layout' ? options.join(' ') : undefined"
        :width="selection === 'fit' ? undefined : selection"
        :height="example.previewHeight"
        :data-preview-max-height="'maxPreviewHeight' in example ? example.maxPreviewHeight : undefined"
        :loading="eager ? 'eager' : deferInDev ? undefined : 'lazy'"
      />
    </div>
  </LayoutRecipe>
</template>
