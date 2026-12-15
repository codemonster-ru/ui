<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { CmButton, CmConfirmDialog, CmInline, CmStack } from '@codemonster-ru/ui-vue';
import { confirmDialogExampleGroups } from '../../shared/showcase-cases.mts';
import { ShowcaseLauncherLabel } from '../../shared/showcase-render.mts';

type DialogProps = InstanceType<typeof CmConfirmDialog>['$props'];
interface Scenario {
  id: string;
  label: string;
  props?: DialogProps;
  footer?: boolean;
}

const { heading = 'h3' } = defineProps<{ staticPreview?: boolean; heading?: 'h2' | 'h3' }>();

const samples: Scenario[] = [
  { id: 'default', label: 'sm' },
  { id: 'medium', label: 'md', props: { size: 'md' } },
  { id: 'large', label: 'lg', props: { size: 'lg' } },
  {
    id: 'labels',
    label: 'Custom confirm',
    props: {
      title: 'Archive project?',
      description: 'The project will move to the archive.',
      confirmLabel: 'Archive',
      cancelLabel: 'Keep project',
      confirmVariant: 'primary',
      dividers: false,
      initialFocus: 'confirm',
    },
  },
  { id: 'disabled', label: 'Disabled confirm', props: { disabled: true, initialFocus: 'confirm' } },
  { id: 'loading', label: 'Loading', props: { loading: true } },
  { id: 'keep-open', label: 'Stay open', props: { closeOnConfirm: false } },
  { id: 'footer', label: 'Custom footer', footer: true },
];
const groups = computed(() =>
  heading === 'h2'
    ? confirmDialogExampleGroups.map(({ id, label, sampleIds }) => ({
        id,
        label,
        samples: samples.filter((sample) => sampleIds.includes(sample.id)),
      }))
    : [{ id: 'all', label: '', samples }],
);

const states = reactive<Record<string, { open: boolean; loading: boolean }>>(
  Object.fromEntries(samples.map(({ id }) => [id, { open: false, loading: false }])),
);
const lastResult = ref('');

function open(sample: Scenario, event: MouseEvent) {
  (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
  Object.assign(states[sample.id], { open: true, loading: sample.props?.loading ?? false });
}

async function finishLoading(id: string, event: MouseEvent) {
  const dialog = (event.currentTarget as HTMLElement).closest('dialog');
  states[id].loading = false;
  await nextTick();
  dialog?.querySelector<HTMLButtonElement>('.cm-confirm-dialog__actions button')?.focus();
}
</script>

<template>
  <CmStack
    id="demo-confirm-dialog"
    as="section"
    class="showcase-contracts cm-min-w-0"
    data-showcase-component="confirm-dialog"
    aria-labelledby="component-confirm-dialog"
  >
    <header>
      <component
        :is="heading"
        id="component-confirm-dialog"
        :tabindex="heading === 'h2' ? -1 : undefined"
        class="showcase-component-title cm-text-xl cm-font-semibold cm-leading-tight"
      >
        {{ heading === 'h2' ? 'Examples' : 'Confirm Dialog' }}
      </component>
    </header>
    <template v-for="(group, index) in groups" :key="group.id">
      <h3
        v-if="group.label"
        :id="group.id"
        tabindex="-1"
        class="showcase-variant-title cm-text-lg cm-font-semibold cm-leading-tight"
        :class="{ 'cm-mt-4': index > 0 }"
      >
        {{ group.label }}
      </h3>
      <CmInline class="showcase-modal-launchers">
        <div
          v-for="sample in group.samples"
          :id="`preview-confirm-dialog-${sample.id}`"
          :key="sample.id"
          class="showcase-demo"
          :data-showcase-example="`confirm-dialog-${sample.id}`"
          :data-confirm-keep-open="sample.props?.closeOnConfirm === false ? '' : undefined"
        >
          <CmButton
            variant="secondary"
            size="sm"
            :aria-label="`${sample.label} (Confirm Dialog)`"
            :data-showcase-open="staticPreview ? '' : undefined"
            @click="open(sample, $event)"
          >
            <ShowcaseLauncherLabel :label="sample.label" />
          </CmButton>
          <CmConfirmDialog
            v-bind="sample.props"
            v-model:open="states[sample.id].open"
            :disable-teleport="staticPreview"
            :initial-focus="staticPreview && sample.props?.loading ? 'dialog' : sample.props?.initialFocus"
            :loading="states[sample.id].loading"
            @confirm="lastResult = `${sample.label} · Confirmed`"
            @cancel="lastResult = `${sample.label} · Cancelled`"
          >
            <CmButton
              v-if="states[sample.id].loading || (staticPreview && sample.props?.loading)"
              variant="secondary"
              data-confirm-finish
              @click="finishLoading(sample.id, $event)"
            >
              Finish loading
            </CmButton>
            <template v-if="staticPreview && sample.props?.loading" #footer>
              <CmButton variant="secondary" disabled>Cancel</CmButton>
              <CmButton variant="danger" loading>Confirm</CmButton>
            </template>
            <template v-else-if="sample.footer" #footer="{ cancel, confirm }">
              <CmButton variant="secondary" @click="cancel">Go back</CmButton>
              <CmButton @click="confirm">Apply change</CmButton>
            </template>
          </CmConfirmDialog>
        </div>
      </CmInline>
    </template>
    <CmInline role="status" data-confirm-result>
      <span data-confirm-message>{{ lastResult }}</span>
    </CmInline>
  </CmStack>
</template>
