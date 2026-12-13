<script setup lang="ts">
import showcasePages from '../../shared/showcase-pages.json';
import ContractExamples, { renderContractFixture } from './ContractExamples';
import ConfirmDialogExamples from './ConfirmDialogExamples.vue';
import ColorsShowcase from './ColorsShowcase.vue';
import { renderShowcaseTypography } from '../../shared/showcase-typography.mts';
import { defineAsyncComponent, type Component } from 'vue';
import { moon, sun } from '@codemonster-ru/ui-icons';
import LayoutShowcase from './LayoutShowcase.vue';
import { CmIcon, CmIconButton, CmSection, CmStack, useCmTheme } from '@codemonster-ru/ui-vue';
import { coreShowcaseGroups } from '../../shared/showcase-navigation.mts';
import { ShowcaseShell } from '../../shared/showcase-shell.mts';

const IconsShowcase = defineAsyncComponent(async () => (await import('./IconsShowcase.vue')) as { default: Component });
const path = location.pathname;
const pageId = path.split('/')[1];
const page = showcasePages.find(({ id }) => id === pageId) ?? showcasePages[0];
const currentPage = page.id;
document.title = `${page.label} · CodeMonster UI Vue`;
const Typography = () => renderShowcaseTypography();
const IconFixture = () => renderContractFixture('icon');

const { resolvedTheme, toggleTheme } = useCmTheme();
</script>

<template>
  <ShowcaseShell adapter="Vue" :current="currentPage" :label="page.label" :path="path" base="">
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

    <template v-if="currentPage === 'core'">
      <template v-for="{ id, title, components } in coreShowcaseGroups" :key="id">
        <Typography v-if="id === 'actions'" />
        <CmSection :id="id" surface class="showcase-group" :aria-labelledby="`group-${id}`" tabindex="-1">
          <h2 :id="`group-${id}`" class="showcase-group-label cm-text-xl cm-leading-tight cm-mb-4">{{ title }}</h2>
          <CmStack class="showcase-component-list">
            <ContractExamples v-for="slug in components" :key="slug" :slug="slug" />
            <ConfirmDialogExamples v-if="id === 'modals'" />
          </CmStack>
        </CmSection>
      </template>
    </template>
    <ColorsShowcase v-else-if="currentPage === 'colors'" />
    <div v-else-if="currentPage === 'layouts'" class="layout-guide">
      <LayoutShowcase />
    </div>
    <template v-else>
      <IconsShowcase />
      <IconFixture />
    </template>
  </ShowcaseShell>
</template>
