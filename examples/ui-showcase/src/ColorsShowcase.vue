<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { checkCircle, info, questionCircle, warning, xCircle } from '@codemonster-ru/ui-icons';
import { CmAlert, CmButton, CmGrid, CmIcon, CmInput, CmLink, CmStack, CmTable } from '@codemonster-ru/ui-vue';
import { fillContrastTable } from '../../shared/showcase-reference.js';
import { contrastRows, families, selectedSamples, surfaceSamples } from '../../shared/showcase-colors.mts';
import { ShowcaseExampleGroup, showcaseSampleCaptionClass } from '../../shared/ShowcaseExampleGroup.mts';
import { showcaseGroupTitleClass } from '../../shared/showcase-shell.mts';

const { path = '' } = defineProps<{ path?: string }>();

const statusTones = [
  { tone: 'success', label: 'Success', icon: checkCircle },
  { tone: 'info', label: 'Info', icon: info },
  { tone: 'warning', label: 'Warning', icon: warning },
  { tone: 'danger', label: 'Danger', icon: xCircle },
  { tone: 'help', label: 'Help', icon: questionCircle },
] as const;

const modes = ['light', 'dark'] as const;
const themeSampleRowClass = 'cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4';
const overlaySamples = [
  { label: 'Backdrop', background: 'background-backdrop' },
  { label: 'Elevated', background: 'background-surface-elevated' },
] as const;
const syntaxSamples = [
  { label: 'Keyword', fill: 'status-help-subtle-foreground' },
  { label: 'Type', fill: 'status-info-subtle-foreground' },
  { label: 'String', fill: 'status-success-subtle-foreground' },
  { label: 'Comment', fill: 'text-muted' },
] as const;

function swatch(fill: string, outlined = false) {
  const frame = outlined ? '<path d="M.5 .5h23v23h-23Z" fill="none" stroke="var(--cm-color-border-strong)" />' : '';
  return {
    'classic/solid': { viewBox: '0 0 24 24', body: `<rect width="24" height="24" fill="${fill}" />${frame}` },
  };
}

const table = ref<InstanceType<typeof CmStack> | null>(null);
onMounted(() => {
  const element: unknown = table.value?.$el;
  if (element instanceof HTMLElement) fillContrastTable(element);
});
</script>

<template>
  <section class="color-system cm-flex cm-flex-col cm-gap-6" aria-label="Colors">
    <CmStack element="section" class="showcase-group" aria-labelledby="primitive-scales">
      <h2 id="primitive-scales" :class="showcaseGroupTitleClass" tabindex="-1">Palette</h2>

      <div class="color-system__families cm-flex cm-flex-col cm-gap-2">
        <ShowcaseExampleGroup
          v-for="[family, steps] in families"
          :key="family"
          class="color-system__family"
          :title="family[0].toUpperCase() + family.slice(1)"
          :heading-id="`palette-${family}`"
        >
          <div
            class="color-system__scale cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-column-gap-1 cm-row-gap-4"
          >
            <figure
              v-for="{ variable, step, value } in steps"
              :key="step"
              class="color-system__primitive cm-inline-flex cm-flex-col cm-items-center cm-gap-2"
              :data-palette-token="variable"
              :data-palette-value="value"
              :aria-label="`${variable} · ${value}`"
              :title="`${variable} · ${value}`"
            >
              <CmIcon
                :icon="swatch(value, family === 'neutral')"
                variant="solid"
                size="1.75rem"
                preserveAspectRatio="none"
                class="color-system__primitive-color cm-surface cm-border-divider cm-rounded-control-tight"
              />
              <figcaption :class="showcaseSampleCaptionClass">{{ step }}</figcaption>
            </figure>
          </div>
        </ShowcaseExampleGroup>
      </div>
    </CmStack>

    <CmStack element="section" class="showcase-group" aria-labelledby="theme-pairings">
      <h2 id="theme-pairings" :class="showcaseGroupTitleClass" tabindex="-1">Themes</h2>
      <div class="color-system__theme-grid cm-flex cm-flex-col cm-lg-grid cm-lg-grid-cols-2 cm-gap-4">
        <div v-for="mode in modes" :key="mode" class="cm-surface cm-grid cm-min-w-0" :data-cm-theme="mode">
          <CmStack class="color-system__theme cm-min-w-0 cm-p-4 cm-bg-canvas cm-text-primary cm-rounded-surface">
            <h3 class="showcase-variant-title cm-text-xl cm-font-semibold">
              {{ mode === 'light' ? 'Light' : 'Dark' }}
            </h3>

            <div class="color-system__samples" :class="themeSampleRowClass">
              <div
                v-for="{ label, classes } in surfaceSamples"
                :key="label"
                class="color-system__sample cm-p-2 cm-rounded-control"
                :class="classes"
              >
                {{ label }}
              </div>
            </div>

            <div :class="themeSampleRowClass" role="group" aria-label="Selection states">
              <span
                v-for="{ label, background } in selectedSamples"
                :key="background"
                class="color-system__selected cm-inline-flex cm-items-center cm-gap-1 cm-text-sm"
              >
                <CmIcon :icon="swatch(`var(--cm-color-${background})`)" variant="solid" :size="20" />
                {{ label }}
              </span>
            </div>

            <div :class="themeSampleRowClass">
              <CmButton>Primary</CmButton>
              <CmButton variant="secondary">Secondary</CmButton>
              <CmLink :href="`${path}#contrast-matrix`" underline="always">View ratios</CmLink>
            </div>

            <div class="color-system__fields cm-flex cm-flex-col cm-md-grid cm-md-grid-cols-3 cm-gap-2">
              <CmInput model-value="Default" :aria-label="`${mode} default field`" />
              <CmInput model-value="Invalid" invalid :aria-label="`${mode} invalid field`" />
              <CmInput model-value="Disabled" disabled :aria-label="`${mode} disabled field`" />
            </div>

            <CmGrid class="color-system__statuses">
              <CmAlert v-for="{ tone, label, icon } in statusTones" :key="tone" :tone="tone">
                <template #icon><CmIcon :icon="icon" /></template>
                {{ label }}
              </CmAlert>
            </CmGrid>

            <div :class="themeSampleRowClass" role="group" aria-label="Overlay colors">
              <span
                v-for="{ label, background } in overlaySamples"
                :key="background"
                class="cm-inline-flex cm-items-center cm-gap-1 cm-text-sm"
              >
                <CmIcon :icon="swatch(`var(--cm-color-${background})`)" variant="solid" :size="20" />
                {{ label }}
              </span>
            </div>

            <div
              class="color-system__syntax"
              :class="themeSampleRowClass"
              role="group"
              :aria-label="`${mode} syntax colors`"
            >
              <span
                v-for="{ label, fill } in syntaxSamples"
                :key="fill"
                class="cm-inline-flex cm-items-center cm-gap-1 cm-text-sm"
              >
                <CmIcon :icon="swatch(`var(--cm-color-${fill})`)" variant="solid" :size="20" />
                {{ label }}
              </span>
            </div>
          </CmStack>
        </div>
      </div>
    </CmStack>

    <CmStack ref="table" element="section" class="showcase-group" aria-labelledby="contrast-matrix">
      <h2 id="contrast-matrix" :class="showcaseGroupTitleClass" tabindex="-1">Contrast</h2>

      <CmTable scroll-region-label="Contrast ratios" density="compact">
        <template #header>
          <tr>
            <th scope="col">Pairing</th>
            <th scope="col">Light</th>
            <th scope="col">Dark</th>
          </tr>
        </template>
        <tr v-for="[label, foreground, background] in contrastRows" :key="label">
          <th scope="row">{{ label }}</th>
          <td v-for="mode in modes" :key="mode">
            <span
              :data-cm-theme="mode"
              :data-contrast-foreground="'--cm-color-' + foreground"
              :data-contrast-background="'--cm-color-' + background"
            />
          </td>
        </tr>
      </CmTable>
    </CmStack>
  </section>
</template>
