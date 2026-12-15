<script setup lang="ts">
import { resolveShowcaseRoute } from '../../shared/showcase-catalog.mts';
import ContractExamples, {
  componentShowcaseDescription,
  componentShowcaseExamples,
  renderContractFixture,
} from './ContractExamples';
import ConfirmDialogExamples from './ConfirmDialogExamples.vue';
import ColorsShowcase from './ColorsShowcase.vue';
import { renderShowcaseTypography, typographyShowcaseSections } from '../../shared/showcase-typography.mts';
import { layoutExamples } from '../../shared/showcase-layout-data.mts';
import { showcaseRecipes, type ShowcaseRecipeSlug } from '../../shared/showcase-recipes.mts';
import { confirmDialogExampleSections } from '../../shared/showcase-cases.mts';
import { showcaseExampleSections } from '../../shared/showcase-render.mts';
import { defineAsyncComponent, type Component } from 'vue';
import { moon, sun } from '@codemonster-ru/ui-icons';
import LayoutShowcase from './LayoutShowcase.vue';
import { CmIcon, CmIconButton, useCmTheme } from '@codemonster-ru/ui-vue';
import { coreShowcaseGroups } from '../../shared/showcase-navigation.mts';
import { ShowcaseGroup, ShowcaseShell } from '../../shared/showcase-shell.mts';

const IconsShowcase = defineAsyncComponent(async () => (await import('./IconsShowcase.vue')) as { default: Component });
const RecipeShowcase = defineAsyncComponent(
  async () => (await import('./RecipeShowcase.vue')) as { default: Component },
);
const path = location.pathname;
const page = resolveShowcaseRoute(path);
document.title = `${page.label} · CodeMonster UI Vue`;
const Typography = () => renderShowcaseTypography('', page.kind === 'typography');
const layoutComponent = page.kind === 'component' && page.path.startsWith('/layouts/');
const IconFixture = () => renderContractFixture('icon');
const sections =
  page.kind === 'typography'
    ? typographyShowcaseSections
    : page.kind === 'recipe'
      ? showcaseRecipes[page.slug as ShowcaseRecipeSlug].sections
      : page.slug === 'confirm-dialog'
        ? confirmDialogExampleSections
        : page.kind === 'component' && page.slug
          ? showcaseExampleSections(
              page.slug,
              componentShowcaseExamples(page.slug),
              layoutExamples.some(({ slug }) => slug === page.slug),
            )
          : undefined;

const { resolvedTheme, toggleTheme } = useCmTheme();
</script>

<template>
  <ShowcaseShell
    adapter="Vue"
    :current="layoutComponent ? 'layouts' : page.kind"
    :label="page.label"
    :description="page.slug ? componentShowcaseDescription(page.slug) : undefined"
    :path="path"
    :sections="sections"
    base=""
  >
    <template #theme>
      <CmIconButton
        class="showcase-theme"
        :label="resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
        variant="ghost"
        size="md"
        @click="toggleTheme"
      >
        <CmIcon :icon="resolvedTheme === 'dark' ? moon : sun" />
      </CmIconButton>
    </template>

    <template v-if="page.kind === 'core'">
      <template v-for="{ id, title, components } in coreShowcaseGroups" :key="id">
        <Typography v-if="id === 'actions'" />
        <ShowcaseGroup :id="id" :title="title">
          <ContractExamples v-for="slug in components" :key="slug" :slug="slug" />
          <ConfirmDialogExamples v-if="id === 'modals'" />
        </ShowcaseGroup>
      </template>
    </template>
    <ColorsShowcase v-else-if="page.kind === 'colors'" />
    <LayoutShowcase v-else-if="page.kind === 'layouts' || layoutComponent" :slug="page.slug" />
    <Typography v-else-if="page.kind === 'typography'" />
    <RecipeShowcase v-else-if="page.kind === 'recipe' && page.slug" :slug="page.slug" />
    <ConfirmDialogExamples v-else-if="page.slug === 'confirm-dialog'" heading="h2" />
    <ContractExamples v-else-if="page.kind === 'component' && page.slug" :slug="page.slug" heading="h2" />
    <template v-else-if="page.kind === 'icons'">
      <IconsShowcase />
      <IconFixture />
    </template>
  </ShowcaseShell>
</template>
