<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import codeBlock from '../../vanilla/code-block-example.html?raw';
import playground from '../../vanilla/playground-example.html?raw';
import { connectCodeBlock } from '../../vanilla/code-block-example.mjs';
import { connectPlayground } from '../../vanilla/playground-example.mjs';
import { showcaseRecipeBody } from '../../shared/showcase-recipes.mts';
import { ShowcaseExampleGroup } from '../../shared/ShowcaseExampleGroup.mts';

const { slug } = defineProps<{ slug: string }>();
const isCodeBlock = slug === 'code-block';
const html = showcaseRecipeBody(isCodeBlock ? codeBlock : playground);
const example = useTemplateRef<HTMLElement>('example');
let disconnect: (() => void) | undefined;

onMounted(() => {
  if (!example.value) return;
  if (isCodeBlock) {
    const figure = example.value.querySelector('[data-code-block]');
    if (figure) disconnect = connectCodeBlock(figure);
  } else {
    disconnect = connectPlayground(example.value);
  }
});

onBeforeUnmount(() => disconnect?.());
</script>

<template>
  <section aria-labelledby="recipe-example" class="cm-min-w-0">
    <ShowcaseExampleGroup title="Example" heading="h2" heading-id="recipe-example" focus-heading>
      <!-- The fixed source is the same first-party fixture served by Vanilla. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div ref="example" class="cm-min-w-0" v-html="html"></div>
    </ShowcaseExampleGroup>
  </section>
</template>
