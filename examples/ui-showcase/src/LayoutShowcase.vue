<script setup lang="ts">
import { CmStack } from '@codemonster-ru/ui-vue';
import groups from '../../shared/showcase-groups.json';
import { layoutExamples } from '../../shared/showcase-layout-data.mts';
import { LayoutRecipeSources } from '../../shared/showcase-layout-source.mts';
import { ShowcaseGroup } from '../../shared/showcase-shell.mts';
import LayoutPreview from './LayoutPreview.vue';
import ContractExamples, { includeContractFixtures } from './ContractExamples';

const layoutSlugs = groups.find(({ id }) => id === 'layouts')!.components;
const shellSlugs = new Set<string>(layoutExamples.map(({ slug }) => slug));
const primitives = layoutSlugs.filter((slug) => !shellSlugs.has(slug) && !slug.endsWith('-area'));
const regions = layoutSlugs.filter((slug) => slug.endsWith('-area'));
</script>

<template>
  <CmStack class="layout-guide cm-gap-6">
    <ShowcaseGroup id="layout-shells" title="Application shells">
      <ContractExamples v-for="{ slug, title } in layoutExamples" :key="slug" :slug="slug">
        <LayoutPreview :slug="slug" :title="title" />
      </ContractExamples>
    </ShowcaseGroup>
    <ShowcaseGroup id="layout-primitives" title="Layout primitives">
      <ContractExamples v-for="slug in primitives" :key="slug" :slug="slug" />
    </ShowcaseGroup>
    <ShowcaseGroup id="layout-components" title="Layout regions" :grid="true">
      <ContractExamples v-for="slug in regions" :key="slug" :slug="slug" />
    </ShowcaseGroup>
    <LayoutRecipeSources v-if="includeContractFixtures" adapter="vue" />
  </CmStack>
</template>
