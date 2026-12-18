import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import {
  CmRuntime,
  createCmAdminLayoutController,
  createCmMenuBarController,
  createCmNavMenuController,
  createCmSetupLayoutController,
  createCmStepperController,
} from '../dist/index.js';
import { enterCmNativeModal } from '../dist/native-modal.js';

// Exercise the controllers on canonical HTML fixtures authored independently of the runtime.
const contractsDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../../contracts');

function mount(slug, name, factory) {
  const html = readFileSync(resolve(contractsDirectory, slug, 'cases/default.html'), 'utf8');
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const runtime = new CmRuntime().register(name, factory);
  runtime.start(dom.window.document);
  return dom.window.document;
}

test('stepper activates a step that was clicked', () => {
  const document = mount('stepper', 'stepper', createCmStepperController);
  const account = document.querySelector('[data-cm-stepper-value="account"]');
  assert.equal(document.querySelector('[aria-current="step"]').dataset.cmStepperValue, 'billing');

  account.click();
  assert.equal(document.querySelector('[aria-current="step"]').dataset.cmStepperValue, 'account');
  assert.equal(account.closest('.cm-stepper__item').className, 'cm-stepper__item cm-stepper__item--current');
});

test('stepper leaves a disabled step alone', () => {
  const document = mount('stepper', 'stepper', createCmStepperController);
  document.querySelector('[data-cm-stepper-value="review"]').click();
  assert.equal(document.querySelector('[aria-current="step"]').dataset.cmStepperValue, 'billing');
});

test('stepper restores legacy vertical progress without a change event or focus', () => {
  const html = readFileSync(resolve(contractsDirectory, 'stepper/cases/default.html'), 'utf8')
    .replace('class="cm-stepper"', 'class="cm-stepper cm-stepper--vertical"')
    .replace(' aria-current="step"', '')
    .replace(' cm-stepper__trigger--current', '');
  const { document } = new JSDOM(html).window;
  const root = document.querySelector('.cm-stepper');
  const changes = [];
  root.addEventListener('cm:stepper-value-change', (event) => changes.push(event.detail.value));

  new CmRuntime().register('stepper', createCmStepperController).start(document);
  assert.equal(root.querySelector('[aria-current="step"]').dataset.cmStepperValue, 'billing');
  assert.equal(root.querySelector('[data-cm-stepper-value="review"]').disabled, true);
  assert.equal(document.activeElement, document.body);
  assert.deepEqual(changes, []);

  root.querySelector('[data-cm-stepper-value="account"]').click();
  assert.deepEqual(changes, ['account']);

  const invalid = new JSDOM(html.replace('progress-factor: 0.5', 'progress-factor: 0x0')).window.document;
  new CmRuntime().register('stepper', createCmStepperController).start(invalid);
  assert.equal(invalid.querySelector('[aria-current="step"]'), null);
});

test('nav menu collapses an open branch and reopens it', () => {
  const document = mount('nav-menu', 'nav-menu', createCmNavMenuController);
  const branch = document.querySelector('[data-cm-nav-menu-branch="projects"]');
  assert.equal(branch.getAttribute('aria-expanded'), 'true');

  branch.click();
  assert.equal(branch.getAttribute('aria-expanded'), 'false');
  assert.equal(branch.closest('.cm-nav-menu__node').classList.contains('cm-nav-menu__node--expanded'), false);

  branch.click();
  assert.equal(branch.getAttribute('aria-expanded'), 'true');
});

test('menu bar closes an open menu and opens another', () => {
  const document = mount('menu-bar', 'menu-bar', createCmMenuBarController);
  const file = document.querySelector('[data-cm-menu-bar-branch="file"]');
  const submenu = file.closest('.cm-menu-bar__node').querySelector(':scope > .cm-menu-bar__submenu');
  assert.equal(submenu.hidden, false);

  file.click();
  assert.equal(file.getAttribute('aria-expanded'), 'false');
  assert.equal(submenu.hidden, true);
});

test('admin layout toggles the drawer and updates the toggle label', () => {
  const document = mount('admin-layout', 'admin-layout', createCmAdminLayoutController);
  const root = document.querySelector('.cm-admin-layout');
  const toggle = document.querySelector('[data-cm-mobile-sidebar-toggle]');
  assert.equal(root.getAttribute('data-cm-mobile-sidebar-open'), 'false');

  toggle.click();
  assert.equal(root.getAttribute('data-cm-mobile-sidebar-open'), 'true');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.getAttribute('aria-label'), 'Close navigation');
});

test('admin layout focuses the open drawer and restores the toggle on Escape', async () => {
  const document = mount('admin-layout', 'admin-layout', createCmAdminLayoutController);
  const root = document.querySelector('.cm-admin-layout');
  root.setAttribute('data-cm-sidebar-collapsed', 'true');
  const main = document.querySelector('.cm-admin-layout__main');
  const drawer = document.querySelector('.cm-admin-layout__aside');
  const toggle = document.querySelector('[data-cm-mobile-sidebar-toggle]');
  toggle.click();
  await Promise.resolve();
  assert.equal(toggle.closest('[inert]'), main);
  assert.equal(document.activeElement, drawer);

  const escape = new document.defaultView.KeyboardEvent('keydown', { bubbles: true, key: 'Escape' });
  drawer.dispatchEvent(escape);
  await Promise.resolve();

  assert.equal(root.getAttribute('data-cm-mobile-sidebar-open'), 'false');
  assert.equal(root.getAttribute('data-cm-sidebar-collapsed'), 'true');
  assert.equal(main.hasAttribute('inert'), false);
  assert.equal(drawer.hasAttribute('tabindex'), false);
  assert.equal(document.activeElement, toggle);
});

test('closing the admin drawer leaves the document locked while a native modal is open', async () => {
  const document = mount('admin-layout', 'admin-layout', createCmAdminLayoutController);
  const root = document.querySelector('.cm-admin-layout');
  const dialog = document.body.appendChild(document.createElement('dialog'));
  dialog.showModal = () => (dialog.open = true);

  document.querySelector('[data-cm-mobile-sidebar-toggle]').click();
  await Promise.resolve();
  assert.ok(document.documentElement.hasAttribute('data-cm-modal-scroll'));
  const releaseModal = enterCmNativeModal(dialog);

  document.querySelector('[data-cm-mobile-sidebar-close]').click();
  await Promise.resolve();
  assert.equal(root.dataset.cmMobileSidebarOpen, 'false');
  assert.ok(document.documentElement.hasAttribute('data-cm-modal-scroll'));

  releaseModal();
  assert.equal(document.documentElement.hasAttribute('data-cm-modal-scroll'), false);
});

test('setup layout advances on enter but not from a textarea', () => {
  const document = mount('setup-layout', 'setup-layout', createCmSetupLayoutController);
  const root = document.querySelector('.cm-setup-layout');
  const body = document.querySelector('.cm-setup-layout__body');
  let advanced = 0;
  root.addEventListener('cm:setup-layout-next', () => (advanced += 1));

  const press = (target) =>
    target.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));

  press(body);
  assert.equal(advanced, 1);

  const textarea = document.createElement('textarea');
  body.append(textarea);
  press(textarea);
  assert.equal(advanced, 1, 'a textarea keeps Enter for itself');
});
