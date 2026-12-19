import { CmStack } from '@codemonster-ru/ui-vue';
import { defineComponent, h, type PropType } from 'vue';

export const showcaseSampleCaptionClass = 'showcase-api-label cm-font-mono cm-text-xs cm-text-secondary';

export const ShowcaseExampleGroup = defineComponent({
  inheritAttrs: false,

  props: {
    title: String,
    heading: { type: String as PropType<'h2' | 'h3' | 'h4'>, default: 'h3' },
    headingId: String,
    focusHeading: Boolean,
    unframed: Boolean,
  },

  setup(props, { attrs, slots }) {
    return () =>
      h(
        CmStack,
        {
          ...attrs,
          as: props.title ? 'fieldset' : 'div',
          class: [
            'cm-min-w-0 cm-m-0 cm-p-2 cm-gap-2',
            props.unframed ? 'cm-border-0' : 'cm-surface cm-border-default cm-rounded-control',
            props.title && 'cm-pt-3',
            attrs.class,
          ],
        },
        () => [
          props.title
            ? h('legend', { class: 'showcase-variant-title cm-px-1' }, [
                h(
                  props.heading,
                  {
                    class: 'cm-text-sm cm-font-semibold cm-leading-tight',
                    id: props.headingId,
                    tabindex: props.focusHeading ? -1 : undefined,
                  },
                  props.title,
                ),
              ])
            : null,
          slots.default?.(),
        ],
      );
  },
});
