<script setup lang="ts">
import { CmGrid, CmSection, CmStack } from '@codemonster-ru/ui-vue';
import groups from '../../shared/showcase-groups.json';
import { layoutExamples } from '../../shared/showcase-layout-data.mts';
import { LayoutRecipeSources } from '../../shared/showcase-layout-source.mts';
import LayoutPreview from './LayoutPreview.vue';
import ContractExamples, { includeContractFixtures } from './ContractExamples';

const layoutSlugs = groups.find(({ id }) => id === 'layouts')!.components;
const shellSlugs = new Set<string>(layoutExamples.map(({ slug }) => slug));
const primitives = layoutSlugs.filter((slug) => !shellSlugs.has(slug) && !slug.endsWith('-area'));
const regions = layoutSlugs.filter((slug) => slug.endsWith('-area'));
</script>

<template>
  <CmSection
    id="layout-shells"
    surface
    class="showcase-group cm-mb-4"
    aria-labelledby="group-layout-shells"
    tabindex="-1"
  >
    <h2 id="group-layout-shells" class="showcase-group-label cm-text-xl cm-leading-tight">Application shells</h2>
    <CmStack class="showcase-component-list">
      <ContractExamples v-for="{ slug, title } in layoutExamples" :key="slug" :slug="slug">
        <LayoutPreview :slug="slug" :title="title" />
      </ContractExamples>
    </CmStack>
  </CmSection>
  <CmSection
    id="layout-primitives"
    surface
    class="showcase-group cm-mb-4"
    aria-labelledby="group-layout-primitives"
    tabindex="-1"
  >
    <h2 id="group-layout-primitives" class="showcase-group-label cm-text-xl cm-leading-tight">Layout primitives</h2>
    <CmStack class="showcase-component-list">
      <ContractExamples v-for="slug in primitives" :key="slug" :slug="slug" />
    </CmStack>
  </CmSection>
  <CmSection
    id="layout-components"
    surface
    class="showcase-group cm-mb-4"
    aria-labelledby="group-layout-components"
    tabindex="-1"
  >
    <h2 id="group-layout-components" class="showcase-group-label cm-text-xl cm-leading-tight">Layout regions</h2>
    <CmGrid class="showcase-component-list">
      <ContractExamples v-for="slug in regions" :key="slug" :slug="slug" />
    </CmGrid>
  </CmSection>
  <LayoutRecipeSources v-if="includeContractFixtures" adapter="vue" />
</template>
