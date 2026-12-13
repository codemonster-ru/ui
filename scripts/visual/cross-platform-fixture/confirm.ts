import './public-styles';
import { CmButton, CmConfirmDialog } from '@codemonster-ru/ui-vue';
import { CmRuntime, createCmDialogController } from '@codemonster-ru/ui-runtime';
import { createApp, h, nextTick, ref } from 'vue';

const query = new URLSearchParams(location.search);
const root = document.querySelector<HTMLElement>('#confirmation');
if (!root) throw new Error('Missing confirmation recipe container.');

document.documentElement.dataset.cmTheme = query.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dir = query.get('dir') === 'rtl' ? 'rtl' : 'ltr';
const props = {
  title: 'Archive project?',
  description: 'The project will move to the archive.',
  confirmLabel: 'Archive',
  cancelLabel: 'Keep project',
  initialFocus: 'confirm',
  confirmVariant: 'primary',
  dividers: false,
} as const;

if (query.get('platform') === 'vue') {
  const open = ref(false);
  createApp({
    render: () => [
      h(
        CmButton,
        {
          onClick: ({ currentTarget }: MouseEvent) => {
            (currentTarget as HTMLButtonElement).focus({ preventScroll: true });
            open.value = true;
          },
        },
        () => 'Custom confirm',
      ),
      h(CmConfirmDialog, { ...props, open: open.value, 'onUpdate:open': (value: boolean) => (open.value = value) }),
    ],
  }).mount(root);
  await nextTick();
} else {
  // Native Dialog markup plus its documented open and close requests. Confirmation is app-owned.
  root.innerHTML = `
    <button class="cm-button cm-button--primary cm-button--md" type="button">Custom confirm</button>
    <dialog class="cm-dialog cm-dialog--sm" aria-labelledby="archive-title" aria-describedby="archive-description"
      data-cm-controller="dialog" data-cm-dialog-state="closed" data-cm-dialog-dismissible="true">
      <div class="cm-dialog__surface">
        <header class="cm-dialog__header"><h2 id="archive-title" class="cm-dialog__title">${props.title}</h2></header>
        <p id="archive-description" class="cm-dialog__description">${props.description}</p>
        <footer class="cm-dialog__footer">
          <button class="cm-button cm-button--secondary cm-button--md" type="button" data-cm-dialog-close>${props.cancelLabel}</button>
          <button class="cm-button cm-button--primary cm-button--md" type="button" autofocus data-confirm>${props.confirmLabel}</button>
        </footer>
      </div>
    </dialog>
  `;
  new CmRuntime().register('dialog', createCmDialogController).start(root);
  const dialog = root.querySelector('dialog')!;
  const opener = root.querySelector('button')!;
  opener.addEventListener('click', () => {
    opener.focus({ preventScroll: true });
    dialog.dispatchEvent(new CustomEvent('cm:dialog-open-request'));
  });
  dialog
    .querySelector('[data-confirm]')!
    .addEventListener('click', () => dialog.dispatchEvent(new CustomEvent('cm:dialog-close-request')));
}
root.dataset.fixtureReady = 'true';
