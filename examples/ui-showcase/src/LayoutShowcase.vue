<script setup lang="ts">
import groups from '../../shared/showcase-groups.json';
import { layoutExamples } from '../../shared/showcase-layout-data.mts';
import { LayoutRecipeSources } from '../../shared/showcase-layout-source.mts';
import { ShowcaseGroup } from '../../shared/showcase-shell.mts';
import LayoutPreview from './LayoutPreview.vue';
import ContractExamples, { includeContractFixtures } from './ContractExamples';

const { slug: componentSlug = '' } = defineProps<{ slug?: string }>();
const shell = layoutExamples.find((example) => example.slug === componentSlug);

const layoutSlugs = groups.find(({ id }) => id === 'layouts')!.components;
const shellSlugs = new Set<string>(layoutExamples.map(({ slug }) => slug));
const primitives = layoutSlugs.filter((slug) => !shellSlugs.has(slug) && !slug.endsWith('-area'));
const regions = layoutSlugs.filter((slug) => slug.endsWith('-area'));
</script>

<template>
  <ContractExamples v-if="shell" :slug="shell.slug" heading="h2">
    <LayoutPreview :slug="shell.slug" :title="shell.title" />
  </ContractExamples>
  <ContractExamples v-else-if="componentSlug" :slug="componentSlug" heading="h2" />
  <div v-else class="layout-guide cm-flex cm-flex-col cm-gap-6">
    <ShowcaseGroup id="layout-shells" title="Application shells" :divider="false">
      <ContractExamples v-for="{ slug: layoutSlug, title } in layoutExamples" :key="layoutSlug" :slug="layoutSlug">
        <LayoutPreview :slug="layoutSlug" :title="title" />
      </ContractExamples>
    </ShowcaseGroup>
    <ShowcaseGroup id="layout-primitives" title="Layout primitives">
      <ContractExamples v-for="layoutSlug in primitives" :key="layoutSlug" :slug="layoutSlug" />
    </ShowcaseGroup>
    <ShowcaseGroup id="layout-components" title="Layout regions" :grid="true">
      <ContractExamples v-for="regionSlug in regions" :key="regionSlug" :slug="regionSlug" />
    </ShowcaseGroup>
    <LayoutRecipeSources v-if="includeContractFixtures" adapter="vue" />
  </div>
</template>
