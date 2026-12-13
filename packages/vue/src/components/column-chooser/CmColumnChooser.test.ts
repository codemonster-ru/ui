import { renderToString } from '@vue/server-renderer';
import { mount } from '@vue/test-utils';
import { createSSRApp, h, nextTick } from 'vue';
import { expect, it } from 'vitest';

import CmButton from '../button/CmButton.vue';
import CmColumnChooser from './CmColumnChooser.vue';

it.each(['owned', 'authored'])('hydrates the %s trigger in an iframe and preserves keyboard focus', async (mode) => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = frameDocument.defaultView!;
  const render = () =>
    h(
      CmColumnChooser,
      { id: 'columns', columns: [{ key: 'owner' }], triggerAsChild: mode === 'authored' },
      mode === 'authored' ? { trigger: () => h(CmButton, {}, () => 'Configure columns') } : {},
    );
  const app = createSSRApp({ render });
  frameDocument.body.innerHTML = await renderToString(createSSRApp({ render }));
  app.mount(frameDocument.body);

  try {
    const trigger = frameDocument.querySelector<HTMLButtonElement>('#columns')!;
    const allColumns = frameDocument.querySelector<HTMLInputElement>('[data-cm-column-chooser-all]')!;
    expect(trigger).not.toBeInstanceOf(HTMLElement);
    expect(trigger).toBeInstanceOf(frameWindow.HTMLElement);

    trigger.focus();
    trigger.dispatchEvent(new frameWindow.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(frameDocument.activeElement).toBe(allColumns);

    allColumns.dispatchEvent(new frameWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(frameDocument.activeElement).toBe(trigger);
  } finally {
    app.unmount();
    iframe.remove();
  }
});

it('keeps a closing panel in its portal across a canceled exit and restores trigger focus', async () => {
  const wrapper = mount(CmColumnChooser, {
    attachTo: document.body,
    props: {
      id: 'columns',
      columns: [{ key: 'owner', header: 'Owner' }],
      teleportTo: 'body',
    },
  });

  try {
    const trigger = wrapper.get<HTMLButtonElement>('#columns');
    await trigger.trigger('keydown', { key: 'ArrowDown' });
    const panel = document.querySelector<HTMLElement>('#columns-panel')!;
    const allColumns = panel.querySelector<HTMLInputElement>('[data-cm-column-chooser-all]')!;
    expect(wrapper.classes()).toContain('cm-popover--open');
    expect(panel.parentElement).toBe(document.body);
    expect(document.activeElement).toBe(allColumns);

    let cancelFirstExit!: () => void;
    let finishSecondExit!: () => void;
    const firstExit = new Promise<void>((_resolve, reject) => {
      cancelFirstExit = () => reject(new Error('Exit canceled by reopening'));
    });
    const secondExit = new Promise<void>((resolve) => {
      finishSecondExit = resolve;
    });
    let finished = firstExit;
    let painted = true;
    panel.getAnimations = () => [{ transitionProperty: 'display', finished }] as unknown as CSSTransition[];
    panel.getClientRects = () => (painted ? [{}] : []) as unknown as DOMRectList;

    allColumns.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();
    expect(wrapper.classes()).not.toContain('cm-popover--open');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger.element);
    expect(panel.hidden).toBe(true);
    expect(panel.parentElement).toBe(document.body);

    await trigger.trigger('click');
    expect(panel.hidden).toBe(false);
    finished = secondExit;
    await trigger.trigger('click');
    cancelFirstExit();
    await firstExit.catch(() => {});
    expect(panel.parentElement).toBe(document.body);

    painted = false;
    finishSecondExit();
    await secondExit;
    await nextTick();
    expect(wrapper.get('#columns-panel').element).toBe(panel);
    expect(panel.hasAttribute('data-cm-popover-portaled')).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
