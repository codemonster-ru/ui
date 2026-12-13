import { renderToString } from '@vue/server-renderer';
import { mount } from '@vue/test-utils';
import { createSSRApp, h, nextTick } from 'vue';
import { expect, it } from 'vitest';

import CmDropdown from './CmDropdown.vue';

it('focuses the first enabled menu item and restores trigger focus after hydrating in an iframe', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = frameDocument.defaultView!;
  const render = () =>
    h(CmDropdown, {
      id: 'actions',
      label: 'Actions',
      items: [
        { id: 'preview', label: 'Preview', disabled: true },
        { id: 'edit', label: 'Edit' },
        { id: 'delete', label: 'Delete' },
      ],
    });
  const app = createSSRApp({ render });
  frameDocument.body.innerHTML = await renderToString(createSSRApp({ render }));
  app.mount(frameDocument.body);

  try {
    const trigger = frameDocument.querySelector<HTMLButtonElement>('#actions-trigger')!;
    const menu = frameDocument.querySelector<HTMLElement>('#actions-menu')!;
    const firstEnabled = menu.querySelector<HTMLElement>('[data-cm-menu-value="edit"]')!;
    expect(menu).not.toBeInstanceOf(HTMLElement);
    expect(menu).toBeInstanceOf(frameWindow.HTMLElement);

    trigger.focus();
    trigger.dispatchEvent(new frameWindow.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu.hidden).toBe(false);
    expect(frameDocument.activeElement).toBe(firstEnabled);

    firstEnabled.dispatchEvent(new frameWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(menu.hidden).toBe(true);
    expect(frameDocument.activeElement).toBe(trigger);
  } finally {
    app.unmount();
    iframe.remove();
  }
});

it('keeps a body portal within its dialog and owns Escape only while the menu is open', async () => {
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  const escapes: boolean[] = [];
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') escapes.push(event.defaultPrevented);
  });
  const wrapper = mount(CmDropdown, {
    attachTo: dialog,
    props: {
      id: 'actions',
      label: 'Actions',
      teleportTo: 'body',
      variant: 'pills',
      items: [
        { id: 'edit', label: 'Edit', active: true },
        { id: 'preview', label: 'Preview', disabled: true },
        { id: 'delete', label: 'Delete' },
      ],
    },
  });

  try {
    const trigger = wrapper.get<HTMLButtonElement>('#actions-trigger');
    await trigger.trigger('keydown', { key: 'ArrowUp' });
    await nextTick();
    const menu = dialog.querySelector<HTMLElement>('#actions-menu');
    expect(menu?.parentElement).toBe(dialog);
    expect(menu?.dataset.cmDropdownMenuVariant).toBe('pills');
    expect(document.activeElement?.textContent).toBe('Delete');
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await nextTick();
    expect(menu?.hidden).toBe(true);
    expect(escapes).toEqual([true]);
    expect(document.activeElement).toBe(trigger.element);
    await trigger.trigger('keydown', { key: 'Escape' });
    expect(escapes).toEqual([true, false]);
  } finally {
    wrapper.unmount();
    dialog.remove();
  }
});
