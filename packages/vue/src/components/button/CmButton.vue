<script setup lang="ts">
import { computed, useAttrs, type PropType } from 'vue';

import { mergeCmClasses, omitCmOwnedAttrs } from '../../internal/root-attributes';
import { buttonVariants, type CmButtonSize, type CmButtonType, type CmButtonVariant } from './button.types';

defineOptions({
  inheritAttrs: false,
});

const sizes: readonly CmButtonSize[] = ['sm', 'md', 'lg'];
const types: readonly CmButtonType[] = ['button', 'submit', 'reset'];

const props = defineProps({
  variant: {
    type: String as PropType<CmButtonVariant>,
    default: 'primary',
    validator: (value: CmButtonVariant) => buttonVariants.includes(value),
  },
  size: {
    type: String as PropType<CmButtonSize>,
    default: 'md',
    validator: (value: string) => ['sm', 'md', 'lg'].includes(value),
  },
  type: {
    type: String as PropType<CmButtonType>,
    default: 'button',
    validator: (value: string) => ['button', 'submit', 'reset'].includes(value),
  },
  href: {
    type: String,
    default: null,
  },
  iconOnly: Boolean,
  label: { type: String, default: undefined },
  block: Boolean,
  disabled: Boolean,
  loading: Boolean,
});

const attrs = useAttrs();

const isLink = computed(() => Boolean(props.href));
const isDisabled = computed(() => props.disabled || props.loading);
const type = computed(() => (types.includes(props.type) ? props.type : 'button'));
const classes = computed(() => {
  const base = props.iconOnly ? 'cm-icon-button' : 'cm-button';
  const variant = buttonVariants.includes(props.variant) ? props.variant : 'primary';
  const size = sizes.includes(props.size) ? props.size : 'md';
  return mergeCmClasses(
    base,
    `${base}--${variant}`,
    `${base}--${size}`,
    !props.iconOnly && props.block ? 'cm-button--block' : undefined,
    attrs.class,
  );
});
const rootAttrs = () => {
  const forwarded = omitCmOwnedAttrs(attrs, ['type', 'href', 'disabled', 'aria-disabled', 'aria-busy']);
  if (!props.iconOnly || isLink.value) delete forwarded.role;
  if (isLink.value && isDisabled.value) {
    delete forwarded.onClick;
    forwarded.role = 'link';
  }
  if (props.iconOnly) {
    if (!props.label?.trim()) throw new TypeError('An icon-only Button requires a non-empty label.');
    for (const name of Object.keys(forwarded)) {
      if (/^[.^]?aria-?(?:label|labelledby(?:elements)?)$/iu.test(name)) delete forwarded[name];
    }
    forwarded['aria-label'] = props.label;
  }
  return forwarded;
};

function preventDisabledLinkActivation(event: MouseEvent): void {
  if (isLink.value && isDisabled.value) {
    event.preventDefault();
  }
}
</script>

<template>
  <component
    :is="isLink ? 'a' : 'button'"
    v-bind="rootAttrs()"
    :class="classes"
    :type="isLink ? undefined : type"
    :href="isLink && !isDisabled ? props.href : undefined"
    :disabled="!isLink && isDisabled ? true : undefined"
    :aria-disabled="isLink && isDisabled ? 'true' : undefined"
    :aria-busy="props.loading ? 'true' : undefined"
    @click="preventDisabledLinkActivation"
  >
    <span
      v-if="props.loading"
      class="cm-button__spinner"
      :class="{ 'cm-icon-button__icon': props.iconOnly }"
      aria-hidden="true"
    >
      <svg class="cm-button__spinner-svg" viewBox="0 0 50 50" focusable="false">
        <circle class="cm-button__spinner-track" cx="25" cy="25" r="20" fill="none" stroke-width="5" />
        <circle class="cm-button__spinner-value" cx="25" cy="25" r="20" fill="none" stroke-width="5" />
      </svg>
    </span>
    <span v-else-if="props.iconOnly" class="cm-icon-button__icon" aria-hidden="true"><slot /></span>
    <span v-else-if="$slots.leading" class="cm-button__leading"><slot name="leading" /></span>
    <span v-if="!props.iconOnly" class="cm-button__label"><slot /></span>
    <span v-if="!props.iconOnly && $slots.trailing" class="cm-button__trailing"><slot name="trailing" /></span>
  </component>
</template>
