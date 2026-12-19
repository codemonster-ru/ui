import {
  cloneVNode,
  Comment,
  Fragment,
  h,
  isVNode,
  Text,
  type ComponentPublicInstance,
  type FunctionalComponent,
  type VNode,
} from 'vue';

interface TriggerProps {
  id: string;
  label: string;
  panelId: string;
  popup: 'dialog' | 'menu';
  triggerClass: string;
  ariaLabel?: string;
  asChild: boolean;
  open: boolean;
  disabled: boolean;
  capture: (element: Element | ComponentPublicInstance | null) => void;
  activate: (event: MouseEvent) => void;
  onTriggerKeydown?: (event: KeyboardEvent) => void;
}

export function triggerNodes(nodes: readonly VNode[]): VNode[] {
  return nodes.flatMap((node) => {
    if (node.type === Fragment && Array.isArray(node.children)) return triggerNodes(node.children.filter(isVNode));
    if (node.type === Comment || (node.type === Text && typeof node.children === 'string' && !node.children.trim()))
      return [];
    return [node];
  });
}

const disclosureTrigger: FunctionalComponent<TriggerProps> = (props, { slots }) => {
  const content = slots.default?.();
  let children = content ?? props.label;
  const attributes = {
    id: props.id,
    ref: props.capture,
    'aria-haspopup': props.popup,
    'aria-controls': props.panelId,
    'aria-expanded': props.open,
    onClick: props.activate,
    onKeydown: props.onTriggerKeydown,
  };
  if (props.asChild) {
    const nodes = triggerNodes(content ?? []);
    const child = nodes[0];
    if (nodes.length === 1 && child) {
      const disabled = props.disabled ? { disabled: true } : {};
      if (child.type === 'button') {
        const type: unknown = child.props?.type;
        return cloneVNode(
          child,
          { ...attributes, type: typeof type === 'string' ? type : 'button', ...disabled },
          true,
        );
      }
      if (typeof child.type === 'object' || typeof child.type === 'function') {
        return cloneVNode(child, { ...attributes, ...disabled }, true);
      }
    }
    children = nodes.length && nodes.every((node) => node.type === Text) ? nodes : props.label;
  }
  return h(
    'button',
    {
      ...attributes,
      type: 'button',
      class: props.triggerClass,
      'aria-label': props.asChild ? undefined : props.ariaLabel,
      disabled: props.disabled || undefined,
    },
    children,
  );
};
export const CmDisclosureTrigger = /* @__PURE__ */ Object.assign(disclosureTrigger, {
  props: [
    'id',
    'label',
    'panelId',
    'popup',
    'triggerClass',
    'ariaLabel',
    'asChild',
    'open',
    'disabled',
    'capture',
    'activate',
    'onTriggerKeydown',
  ],
});

function isHtmlElement(element: unknown): element is HTMLElement {
  if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement) return true;
  if (typeof element !== 'object' || !element || !('ownerDocument' in element)) return false;
  const FrameHTMLElement = (element as Element).ownerDocument?.defaultView?.HTMLElement;
  return FrameHTMLElement !== undefined && element instanceof FrameHTMLElement;
}

export function resolveDisclosureElement(
  element: Element | ComponentPublicInstance | null | undefined,
): HTMLElement | undefined {
  if (isHtmlElement(element)) return element;
  const root: unknown = element && '$el' in element ? element.$el : undefined;
  return isHtmlElement(root) ? root : undefined;
}

export function disclosureTriggerActions(toggle: (event?: MouseEvent) => void) {
  let handled = false;
  return {
    activate: (event: MouseEvent) => {
      if (!handled && !event.defaultPrevented) toggle(event);
    },
    toggleFromSlot: (event?: MouseEvent) => {
      if (event?.defaultPrevented) return;
      handled = true;
      toggle(event);
      queueMicrotask(() => {
        handled = false;
      });
    },
  };
}
