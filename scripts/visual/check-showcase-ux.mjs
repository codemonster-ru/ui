import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import showcaseGroups from '../../examples/shared/showcase-groups.json' with { type: 'json' };
import { showcaseComponentCases, showcasePanelExamples } from '../../examples/shared/showcase-cases.mts';
import { families } from '../../examples/shared/showcase-colors.mts';
import { showcaseExamplePrefix } from '../../examples/shared/showcase-inline.mjs';
import { layoutExamples } from '../../examples/shared/showcase-layout-data.mts';
import { normalizeSignificantDom } from '../contracts/significant-dom.mjs';
import { collectComponentManifests } from '../contracts/component-manifests.mjs';
import { collectComponentCases } from '../contracts/component-cases.mjs';
import { checkDocumentLayout } from './check-document-layout.mjs';
import { checkErrorLayout } from './check-error-layout.mjs';
import { checkLayoutPreviewFirstPaint } from './check-layout-preview-first-paint.mjs';

const require = createRequire(import.meta.url);
const browserName = process.env.SHOWCASE_BROWSER || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(browserName))
  throw new Error(`Unsupported showcase browser: ${browserName}`);
const playwright = require(process.env.SHOWCASE_PLAYWRIGHT || 'playwright');
const axe = require.resolve('axe-core/axe.min.js');
const browser = await playwright[browserName].launch({
  executablePath: browserName === 'chromium' ? process.env.SHOWCASE_CHROME || undefined : undefined,
});
const output = process.env.SHOWCASE_CAPTURE_DIR;
const adapters = {
  vue: process.env.SHOWCASE_VUE_URL || 'http://127.0.0.1:4173/',
  vanilla: process.env.SHOWCASE_VANILLA_URL || 'http://127.0.0.1:4174/',
};
const viewports = new Map([
  [320, 800],
  [360, 800],
  [390, 844],
  [768, 1024],
  [1440, 900],
]);
const routes = [
  ['core', '', '#theme h2'],
  ['core-alias', 'core/', '#theme h2'],
  ['layouts', 'layouts/', '#layout-primitives'],
  ['colors', 'colors/', '#contrast-matrix'],
  ['icons', 'icons/', '#icon-catalog'],
];
const representative = new Set(['core--1440--light', 'core--360--dark', 'layouts--390--dark']);
let visited = 0;
let accessibilityScans = 0;
let calendarContrastScans = 0;
let scans = [];

function url(base, path) {
  return new URL(path, base).href;
}

async function screenshot(page, name) {
  if (!output) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
}

async function doubleTextSize(page, label) {
  const rootFontSize = () =>
    page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
  const defaultSize = await rootFontSize();
  const scale = await page.addStyleTag({ content: 'html:root { font-size: 200%; }' });
  assert.equal(await rootFontSize(), defaultSize * 2, `${label}: effective root text size`);
  return scale;
}

async function checkViewport(page, label) {
  const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
  assert.equal(layout.scroll, layout.width, `${label}: document reflows horizontally`);
  const clipped = await page
    .locator(
      '.showcase-brand:visible, .showcase-header button:visible, .showcase-disclosure-toggle:visible, #showcase-navigation:visible',
    )
    .evaluateAll((items) =>
      items.some((item) => {
        const box = item.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth;
      }),
    );
  assert.equal(clipped, false, `${label}: clipped header controls`);
}

async function checkShowcaseSidebar(page, label) {
  const layout = await page.locator('.showcase-shell').evaluate((shell) => {
    const body = shell.querySelector('.cm-app-shell__body');
    const sidebar = body.querySelector('.cm-app-shell__sidebar');
    const content = body.querySelector('.cm-app-shell__content');
    const aside = body.querySelector('.cm-app-shell__aside');
    const bounds = sidebar.getBoundingClientRect();
    const contentBounds = content.getBoundingClientRect();
    return {
      columns: matchMedia('(width >= 64em)').matches,
      position: getComputedStyle(sidebar).position,
      fillsVisibleBody: bounds.bottom >= Math.min(innerHeight, body.getBoundingClientRect().bottom) - 1,
      overflow: getComputedStyle(sidebar).overflowY,
      sideContentFits: sidebar.scrollHeight <= sidebar.clientHeight + 1,
      stacked: bounds.bottom <= contentBounds.top + 1,
      threeColumns: matchMedia('(width >= 80em)').matches,
      asidePosition: getComputedStyle(aside).position,
      asideOnRight: aside.getBoundingClientRect().left >= contentBounds.right - 1,
      asideAbove: aside.getBoundingClientRect().bottom <= contentBounds.top + 1,
    };
  });
  if (layout.columns) {
    assert.equal(layout.position, 'sticky', `${label}: desktop sidebar keeps sticky placement`);
    assert(layout.fillsVisibleBody, `${label}: desktop sidebar reaches the bottom of the visible body`);
    assert(layout.sideContentFits || layout.overflow === 'auto', `${label}: long catalog scrolls independently`);
  } else {
    assert.equal(layout.position, 'static', `${label}: compact sidebar scrolls with the page`);
    assert(layout.stacked, `${label}: compact sidebar sits above the main content`);
  }
  if (layout.threeColumns) {
    assert.equal(layout.asidePosition, 'sticky', `${label}: desktop section navigation stays available on scroll`);
    assert(layout.asideOnRight, `${label}: desktop section navigation sits to the right of main content`);
  } else {
    assert(layout.asideAbove, `${label}: compact section navigation sits above the main content`);
  }
}

async function checkAccessibility(page, label) {
  await page.addScriptTag({ path: axe });
  const violations = await page.evaluate(async () => {
    // Keep standalone fixture headings out of the showcase shell's outline check.
    const demos = document.querySelectorAll('.showcase-demo:not([inert])');
    demos.forEach((demo) => {
      demo.inert = true;
    });
    try {
      const result = await window.axe.run({ exclude: ['iframe'] });
      return result.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)]);
    } finally {
      demos.forEach((demo) => {
        demo.inert = false;
      });
    }
  });
  scans.push([label, violations]);
  assert.deepEqual(violations, [], `${label}: axe violations`);
  accessibilityScans++;
}

async function checkPublicShowcaseStyles(page, label) {
  const documentationCss = await readFile(
    new URL('../../examples/shared/showcase-documentation.css', import.meta.url),
    'utf8',
  );
  const styles = await page.evaluate((composition) => {
    function visit(rules, check) {
      for (const rule of rules) {
        if (rule.selectorText) check(rule);
        if (rule.styleSheet) visit(rule.styleSheet.cssRules, check);
        if (rule.cssRules) visit(rule.cssRules, check);
      }
    }
    const documentation = new CSSStyleSheet();
    documentation.replaceSync(composition);
    const documentationRules = new Set();
    visit(documentation.cssRules, (rule) => documentationRules.add(rule.cssText));

    const matched = { packageButton: false, documentationShell: false, privateSelectors: [] };
    for (const sheet of document.styleSheets) {
      visit(sheet.cssRules, (rule) => {
        if (rule.selectorText.includes('.cm-button')) matched.packageButton = true;
        if (!/\.(?:showcase-|layout-example__|color-system__|catalog-)/u.test(rule.selectorText)) return;
        const demoMatches = Array.from(document.querySelectorAll(rule.selectorText)).filter((element) =>
          element.closest('.showcase-demo'),
        );
        const previewComposition =
          demoMatches.every((element) => element.matches('.showcase-demo')) &&
          ((rule.selectorText === '.showcase-shell .showcase-nav-menu-compact' &&
            rule.style.gridTemplateColumns === 'minmax(0px, 4.5rem)' &&
            rule.style.length === 1) ||
            (rule.selectorText === '.showcase-shell .showcase-inline-scroll' &&
            rule.style.gridTemplateColumns === 'max-content' &&
            rule.style.justifyContent === 'safe center' &&
            rule.style.length === 2) ||
            (rule.selectorText === '.showcase-shell .showcase-tabs-width, .showcase-shell .showcase-menu-bar-width' &&
              rule.style.gridTemplateColumns === 'minmax(0px, 50%)' &&
              rule.style.length === 1) ||
            (rule.selectorText === '.showcase-shell .showcase-tabs-width' &&
              rule.style.gridTemplateColumns === 'minmax(0px, 25%)' &&
              rule.style.length === 1));
        const tabsFrameComposition =
          rule.selectorText === '.showcase-shell .showcase-framed-tabs > .cm-tabs' &&
          rule.style.cssText === 'border-width: 0px;';
        const changesDemoStyle =
          demoMatches.length > 0 &&
          !previewComposition &&
          !tabsFrameComposition &&
          Array.from(rule.style).some((property) => property !== 'scroll-margin-block-start');
        if (!documentationRules.has(rule.cssText) || changesDemoStyle) matched.privateSelectors.push(rule.selectorText);
        else if (rule.selectorText === '.showcase-shell') matched.documentationShell = true;
      });
    }
    return { ...matched, inlineSheets: document.querySelectorAll('style').length };
  }, documentationCss);
  assert.deepEqual(
    styles,
    { packageButton: true, documentationShell: true, privateSelectors: [], inlineSheets: 0 },
    `${label}: published component CSS and scoped documentation composition`,
  );
}

function exampleDemo(page, id) {
  return page.locator(`[data-showcase-example="${id}"]`);
}

async function assertPopupAbove(popup, neighbor, label) {
  await popup.waitFor();
  const hit = await popup.evaluate(
    async (panel, neighbor) => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const popup = panel.getBoundingClientRect();
      const row = neighbor.getBoundingClientRect();
      const left = Math.max(popup.left + 4, row.left, 0);
      const right = Math.min(popup.right - 4, row.right, innerWidth);
      const top = Math.max(popup.top + 4, row.top, 0);
      const bottom = Math.min(popup.bottom - 4, row.bottom, innerHeight);
      if (right <= left || bottom <= top) return 'no overlap';
      return panel.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) ? 'popup' : 'neighbor';
    },
    await neighbor.elementHandle(),
  );
  assert.equal(hit, 'popup', label);
}

async function checkDevelopmentPreviews(base) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Request interception disables the browser's HTTP cache.
  await page.route('**/*', (route) => route.continue());
  const errors = [];
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText;
    if (!reason?.includes('ABORT')) errors.push(`${reason} ${request.url()}`);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await checkInitialExampleLayout(page, base, 'Vue dev');
    await checkLayoutPreviewFirstPaint(page, base, 'Vue dev');

    await page.goto(url(base, 'layouts/'), { waitUntil: 'domcontentloaded' });
    const shell = page.locator('#demo-app-shell');
    const preview = shell.locator('iframe.layout-preview__frame');
    await preview.scrollIntoViewIfNeeded();
    await preview.contentFrame().locator('.cm-app-shell__content').waitFor();
    await shell.getByRole('tab', { name: 'With aside' }).click();
    await expectVisibleAppShellAside(preview, 'Vue dev');
    await shell.getByRole('radio', { name: 'min · 320 px' }).press('Space');
    await expectPreviewWidth(preview, 320);
    await preview.contentFrame().locator('.cm-app-shell__sidebar').waitFor();
    await checkLayoutReload(page, base);
    assert.deepEqual(errors, [], 'Vue dev preview network/runtime errors');
    console.log('Vue dev: initial inline examples, scrolling, and resizable layout preview passed');
  } finally {
    await page.close();
  }
}

async function checkInitialExampleLayout(page, base, adapter) {
  const ids = ['button-default', 'dropdown-open', 'nav-menu-default', 'dialog-default--size-lg'];
  const frameRequests = [];
  const recordFrame = (request) => {
    if (request.isNavigationRequest() && request.frame() !== page.mainFrame()) frameRequests.push(request.url());
  };
  page.on('request', recordFrame);
  try {
    await page.goto(url(base, 'core/'), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.showcase-variants iframe').count(), 0, `${adapter}: no per-example frames`);
    assert.equal(await page.evaluate(() => scrollY), 0, `${adapter}: fixtures do not move initial scroll`);
    assert.equal(
      await page.locator('.showcase-demo dialog:modal').count(),
      0,
      `${adapter}: native modals open on demand`,
    );
    assert.equal(await page.locator('html[data-cm-modal-scroll]').count(), 0, `${adapter}: page scrolling is unlocked`);
    await checkButtonVariants(page, adapter);
    assert(
      await exampleDemo(page, 'skeleton-default').locator('.cm-skeleton').isVisible(),
      `${adapter}: Skeleton keeps a visible surface in the compact grid`,
    );
    for (const id of ids) {
      const demo = exampleDemo(page, id);
      assert(await demo.isVisible(), `${adapter}: ${id} is rendered before scrolling`);
      const height = await demo.evaluate((element) => element.offsetHeight);
      await demo.scrollIntoViewIfNeeded();
      assert.equal(
        await demo.evaluate((element) => element.offsetHeight),
        height,
        `${adapter}: ${id} keeps its height when revealed`,
      );
    }
    assert.deepEqual(frameRequests, [], `${adapter}: scrolling requests no separate demo documents`);
  } finally {
    page.off('request', recordFrame);
  }
}

async function checkExampleGroupFrame(group, label) {
  const framed = await group.evaluate((element) => {
    const { borderTopStyle, borderTopWidth } = getComputedStyle(element);
    return borderTopStyle === 'solid' && parseFloat(borderTopWidth) > 0;
  });
  assert(framed, `${label}: examples share a visible frame`);
}

async function checkButtonVariants(page, adapter) {
  await page.evaluate(() => document.fonts.ready);
  for (const slug of ['button', 'icon-button']) {
    const panel = page.locator('#demo-button');
    const mode = slug === 'button' ? 'text' : 'icon-only';
    assert.equal(await panel.locator('table').count(), 0);
    assert.equal(await panel.locator('form, [data-showcase-example="button-icon-slots"], a.cm-button').count(), 0);
    assert.equal(await panel.locator('.cm-button--block').count(), 0);
    const { props } = manifests.find((entry) => entry.slug === 'button').manifest;
    const axis = (name) => panel.locator(`[data-button-mode="${mode}"][data-button-axis="${name}"]`);
    const variants = axis('variant').getByRole('group');
    const sizes = axis('size').getByRole('group');
    const states = axis('state').getByRole('group');
    const labels = (groups) => groups.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label')));

    assert.deepEqual(
      await labels(variants),
      props.variant.values.filter((value) => value !== (mode === 'icon-only' ? 'ghost' : props.variant.default)),
    );
    assert.deepEqual(await labels(sizes), props.size.values);
    assert.deepEqual(await labels(states), slug === 'button' ? ['loading', 'disabled'] : ['disabled']);
    assert.equal(await variants.getByRole('button').count(), props.variant.values.length - 1);
    assert.equal(await sizes.getByRole('button').count(), props.size.values.length);
    const stateButtons = states.getByRole('button');
    assert.equal(await stateButtons.count(), slug === 'button' ? 2 : 1);
    assert(await stateButtons.last().isDisabled());
    assert.equal(await axis('state').locator('[aria-busy="true"]').count(), slug === 'button' ? 1 : 0);
    if (slug === 'button' && page.viewportSize().width >= 1440) {
      const rows = await variants.evaluateAll((samples) => new Set(samples.map((sample) => sample.offsetTop)).size);
      assert.equal(rows, 2, `${adapter}: Button variants stay comparable in two rows on desktop`);
    }
    for (const group of await panel.locator(`[data-button-mode="${mode}"][data-button-axis]`).all()) {
      await checkExampleGroupFrame(group, `${adapter}: ${slug}`);
      assert(
        await group.evaluate((element) => element.scrollWidth <= element.clientWidth),
        `${adapter}: ${slug} samples fit`,
      );
    }
    const axes = await panel.locator(`[data-button-mode="${mode}"][data-button-axis]`).evaluateAll((groups) =>
      groups.map((group) => {
        const { top, bottom, left, right } = group.getBoundingClientRect();
        return { top, bottom, left, right };
      }),
    );
    assert(
      axes.every((area, index) =>
        axes.slice(index + 1).every((later) => area.right <= later.left || area.bottom <= later.top),
      ),
      `${adapter}: ${slug} groups have distinct space`,
    );
  }
}

async function checkDatePickerContrast(page, base, adapter) {
  await page.goto(url(base, 'core/'), { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ path: axe });
  for (const variant of ['default', 'clearable']) {
    const demo = exampleDemo(page, 'date-picker-' + variant);
    await demo.scrollIntoViewIfNeeded();
    await demo.getByRole('combobox').press('ArrowDown');
    const calendar = demo.getByRole('dialog');
    await calendar.waitFor();
    if (variant === 'clearable') {
      assert(await calendar.evaluate((panel) => panel.parentElement.id.endsWith('-portal')));
    }
    const violations = await calendar.evaluate(async (panel) => {
      const result = await window.axe.run(panel, { runOnly: ['color-contrast'] });
      return result.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)]);
    });
    const label = `${adapter} dark DatePicker (${variant})`;
    scans.push([label, violations]);
    assert.deepEqual(violations, [], `${label}: axe violations`);
    calendarContrastScans++;
    await page.keyboard.press('Escape');
    await calendar.waitFor({ state: 'hidden' });
  }
}

async function checkTooltipExamples(page, adapter) {
  const panel = page.locator('#demo-tooltip');
  assert.deepEqual(await panel.locator('.showcase-variant-title').allTextContents(), [
    'Top',
    'Bottom',
    'Start',
    'End',
    'Long delay',
    'Rich content',
  ]);
  for (const [suffix, side] of [
    ['', 'top'],
    ['--placement-bottom', 'bottom'],
    ['--placement-start', 'left'],
    ['--placement-end', 'right'],
  ]) {
    const demo = exampleDemo(page, `tooltip-default${suffix}`);
    await demo.getByRole('button', { name: 'Copy', exact: true }).hover();
    const tooltip = demo.getByRole('tooltip');
    await tooltip.waitFor();
    assert.equal(await tooltip.textContent(), 'Copy link');
    if (page.viewportSize().width >= 1440) {
      await tooltip.and(demo.locator(`[data-cm-tooltip-inline="${side}"]`)).waitFor();
    }
    await page.keyboard.press('Escape');
    await tooltip.waitFor({ state: 'hidden' });
  }

  const delayed = exampleDemo(page, 'tooltip-default--delay-long');
  await delayed.getByRole('button', { name: 'Copy', exact: true }).hover();
  const delayedTooltip = delayed.getByRole('tooltip');
  assert.equal(await delayedTooltip.isVisible(), false, `${adapter}: long delay starts with the tooltip hidden`);
  await delayedTooltip.waitFor();
  const rich = exampleDemo(page, 'tooltip-custom-trigger');
  await rich.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).focus();
  const richTooltip = rich.getByRole('tooltip');
  await richTooltip.waitFor();
  assert.equal(await richTooltip.locator('kbd').textContent(), '?');
  await page.keyboard.press('Escape');
  await richTooltip.waitFor({ state: 'hidden' });
}

async function checkDropdownExamples(page, adapter) {
  const headings = page.locator('#demo-dropdown .showcase-variant-title');
  assert.deepEqual(await headings.allTextContents(), ['Default', 'Bottom end', 'Pills', 'Custom items', 'Disabled']);
  const standard = exampleDemo(page, 'dropdown-default');
  await standard.getByRole('button', { name: 'Actions' }).click();
  await standard.getByRole('menuitem', { name: 'Edit' }).click();
  await standard.getByRole('menu').waitFor({ state: 'hidden' });

  const aligned = exampleDemo(page, 'dropdown-open');
  await aligned.getByRole('button', { name: 'Account' }).click();
  const alignedMenu = aligned.getByRole('menu');
  await alignedMenu.waitFor();
  assert(await aligned.getByRole('menuitem', { name: 'Billing' }).isDisabled());
  await aligned.getByRole('button', { name: 'Account' }).press('Escape');
  await alignedMenu.waitFor({ state: 'hidden' });

  const pills = exampleDemo(page, 'dropdown-pills');
  const viewOptions = pills.getByRole('button', { name: 'View options' });
  await viewOptions.click();
  const pillsMenu = pills.getByRole('menu');
  await pillsMenu.waitFor();
  await pills.getByRole('menuitem', { name: 'Grid' }).click();
  assert(await pillsMenu.isVisible(), `${adapter}: pill menu stays open after selection`);
  await viewOptions.click();
  await pillsMenu.waitFor({ state: 'hidden' });
  assert(await exampleDemo(page, 'dropdown-disabled').getByRole('button').isDisabled());

  const dropdown = exampleDemo(page, 'dropdown-scoped');
  const quickActions = dropdown.getByRole('button', { name: 'Quick actions' });
  await quickActions.press('ArrowDown');
  const edit = dropdown.getByRole('menuitem', { name: 'Edit', exact: true });
  await edit.waitFor();
  await edit.press('ArrowDown');
  const rename = dropdown.getByRole('menuitem', { name: 'Rename', exact: true });
  assert(await rename.evaluate((item) => item === document.activeElement), `${adapter}: authored menu keyboard focus`);
  await rename.press('Enter');
  await dropdown.getByRole('menu').waitFor({ state: 'hidden' });
}

async function checkPopoverExamples(page, adapter) {
  const headings = page.locator('#demo-popover .showcase-variant-title');
  assert.deepEqual(await headings.allTextContents(), [
    'Bottom start',
    'Top',
    'Bottom end',
    'Custom trigger',
    'Manual dismiss',
    'Disabled',
  ]);
  for (const [suffix, placement] of [
    ['', 'bottom-start'],
    ['--placement-top', 'top'],
    ['--placement-bottom-end', 'bottom-end'],
  ]) {
    const sample = exampleDemo(page, `popover-default${suffix}`);
    const trigger = sample.getByRole('button', { name: 'Shortcuts' });
    if (page.viewportSize().width >= 1440) {
      await trigger.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    }
    await trigger.click();
    const popover = sample.getByRole('dialog');
    await popover.getByText('Press S to save.', { exact: true }).waitFor();
    const widthDifference = await popover.evaluate((panel) => {
      const range = document.createRange();
      range.selectNodeContents(panel);
      const style = getComputedStyle(panel);
      const horizontalInsets = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce(
        (total, property) => total + parseFloat(style[property]),
        0,
      );
      return panel.getBoundingClientRect().width - range.getBoundingClientRect().width - horizontalInsets;
    });
    assert(Math.abs(widthDifference) <= 1, `${adapter}: short popover fits its content`);
    if (page.viewportSize().width >= 1440) {
      const panel = await popover.boundingBox();
      const anchor = await trigger.boundingBox();
      if (placement === 'top') {
        assert(panel.y + panel.height <= anchor.y, `${adapter}: popover sits above the trigger`);
      } else {
        assert(panel.y >= anchor.y + anchor.height, `${adapter}: popover sits below the trigger`);
        const offset =
          placement === 'bottom-end' ? panel.x + panel.width - anchor.x - anchor.width : panel.x - anchor.x;
        assert(Math.abs(offset) <= 2, `${adapter}: popover aligns at ${placement}`);
      }
    }
    await trigger.press('Escape');
    await popover.waitFor({ state: 'hidden' });
  }
  const custom = exampleDemo(page, 'popover-composed');
  const customTrigger = custom.getByRole('button', { name: 'Open profile details' });
  await customTrigger.click();
  const customPanel = custom.getByRole('dialog');
  await customPanel.getByText('Profile details.', { exact: true }).waitFor();
  await customTrigger.press('Escape');
  await customPanel.waitFor({ state: 'hidden' });
  const manual = exampleDemo(page, 'popover-explicit-dismissal');
  const trigger = manual.getByRole('button', { name: 'Preferences' });
  await trigger.click();
  const popover = manual.getByRole('dialog');
  const field = popover.getByRole('textbox', { name: 'Display name' });
  await field.and(page.locator(':focus')).waitFor();
  await field.press('Escape');
  await page.locator('#component-popover').click();
  assert(await popover.isVisible(), `${adapter}: manual dismissal ignores Escape and outside clicks`);
  await trigger.click();
  await popover.waitFor({ state: 'hidden' });
  assert(await exampleDemo(page, 'popover-default--disabled').getByRole('button').isDisabled());
}

async function checkCorePopupLayers(page, adapter) {
  const center = (trigger) =>
    trigger.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (page.viewportSize().width >= 1440) {
    const bottom = exampleDemo(page, 'tooltip-default--placement-bottom');
    const trigger = bottom.getByRole('button', { name: 'Copy', exact: true });
    const neighbor = exampleDemo(page, 'tooltip-custom-trigger').getByRole('button', { name: 'Keyboard shortcuts' });
    await center(trigger);
    await neighbor.evaluate((element) => element.focus({ preventScroll: true }));
    await trigger.hover();
    const tip = bottom.getByRole('tooltip');
    const style = await neighbor.getAttribute('style');
    await neighbor.evaluate(
      (button, popup) => {
        const target = popup.getBoundingClientRect();
        const source = button.getBoundingClientRect();
        button.style.position = 'relative';
        button.style.left = `${target.left + (target.width - source.width) / 2 - source.left}px`;
        button.style.top = `${target.top + (target.height - source.height) / 2 - source.top}px`;
      },
      await tip.elementHandle(),
    );
    try {
      await assertPopupAbove(tip, neighbor, `${adapter}: hovered Tooltip stays above the focused example`);
    } finally {
      await neighbor.evaluate((button, original) => {
        if (original === null) button.removeAttribute('style');
        else button.setAttribute('style', original);
      }, style);
    }
    await page.keyboard.press('Escape');
    await page.mouse.move(2, 2);
    await tip.waitFor({ state: 'hidden' });
  }
  if (page.viewportSize().width === 360) {
    for (const [id, role, neighborId, neighborSelector] of [
      ['select-clearable--sm', 'listbox', 'select-clearable', '.cm-select__clear'],
      ['date-picker-clearable', 'dialog', 'date-picker-clearable--lg', '.cm-date-picker__clear'],
      ['field-floating-date-picker', 'dialog', 'field-floating-in', '.cm-field__label'],
    ]) {
      const sample = exampleDemo(page, id);
      const trigger = sample.getByRole('combobox');
      await center(trigger);
      await trigger.press('ArrowDown');
      const popup = sample.getByRole(role);
      await assertPopupAbove(
        popup,
        exampleDemo(page, neighborId).locator(neighborSelector),
        `${adapter}: ${id} stays above ${neighborId}`,
      );
      const focus = page.locator(':focus');
      await popup.and(focus).or(popup.locator(':focus')).waitFor();
      await page.keyboard.press('Escape');
      await popup.waitFor({ state: 'hidden' });
      await trigger.and(focus).waitFor();
    }
  }
}

async function checkSurfaceExamples(page, adapter) {
  for (const id of ['table-scroll-region', 'data-table-scroll-region']) {
    const sample = exampleDemo(page, id);
    const region = sample.getByRole('region', { name: 'Invoice columns' });
    await region.waitFor();
    assert.equal(await region.locator('tbody > tr').count(), 2, `${adapter}: ${id} shows both invoices`);
    await region.getByText('$12,400.00', { exact: true }).waitFor();
    assert.equal(await region.getAttribute('tabindex'), '0');
    assert(
      await region.evaluate((element) => element.scrollWidth > element.clientWidth + 32),
      `${adapter}: ${id} demonstrates horizontal scrolling`,
    );
    await region.press('ArrowRight');
    await page.waitForFunction((element) => element.scrollLeft > 0, await region.elementHandle());
    await region.evaluate((element) => {
      element.scrollLeft = 0;
    });
    await checkViewport(page, `${adapter}: ${id}`);
  }
  for (const [slug, expected] of [
    ['card', ['Default', 'Compact', 'Header & footer']],
    ['group-box', ['Collapsible', 'Static', 'Toggle disabled']],
  ]) {
    assert.deepEqual(await page.locator(`#demo-${slug} .showcase-variant-title`).allTextContents(), expected);
  }
  const card = exampleDemo(page, 'card-default').locator('.cm-card');
  const compact = exampleDemo(page, 'card-compact').locator('.cm-card');
  const cardSpacing = (item) =>
    item.evaluate((element) => {
      const style = getComputedStyle(element);
      return [Number.parseFloat(style.paddingInlineStart), Number.parseFloat(style.rowGap)];
    });
  const regularSpacing = await cardSpacing(card);
  const compactSpacing = await cardSpacing(compact);
  assert(
    compactSpacing.every((value, index) => value < regularSpacing[index]),
    `${adapter}: Compact reduces spacing`,
  );
  await exampleDemo(page, 'card-regions').locator('.cm-card__footer').getByText('Ready', { exact: true }).waitFor();

  const group = exampleDemo(page, 'group-box-default');
  const toggle = group.getByRole('button', { name: 'Invoice details' });
  const input = group.getByRole('textbox', { name: 'Reference' });
  await input.fill('PO-456');
  await toggle.press('Space');
  await input.waitFor({ state: 'hidden' });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  await input.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await input.inputValue(), 'PO-456', `${adapter}: reopening the Group Box preserves the input`);
  const staticGroup = exampleDemo(page, 'group-box-default--not-collapsible');
  assert.equal(await staticGroup.getByRole('button').count(), 0);
  await staticGroup.getByRole('textbox').waitFor();
  const disabled = exampleDemo(page, 'group-box-disabled');
  const disabledToggle = disabled.getByRole('button', { name: 'Invoice details' });
  const disabledInput = disabled.getByRole('textbox', { name: 'Reference' });
  assert(await disabledToggle.isDisabled());
  await disabledInput.waitFor();
  const gap = await disabled.locator('.cm-group-box').evaluate((box) => {
    const label = box.querySelector('.cm-field__label').getBoundingClientRect();
    const trigger = box.querySelector('.cm-group-box__trigger').getBoundingClientRect();
    return label.top - trigger.bottom;
  });
  assert(gap >= 8, `${adapter}: Group Box leaves space below the toggle`);
  await disabledToggle.click({ force: true });
  assert.equal(await disabledToggle.getAttribute('aria-expanded'), 'true');
  await disabledInput.fill('PO-456');
  assert.equal(await disabledInput.inputValue(), 'PO-456');
  for (const example of [group, disabled]) {
    const trigger = example.locator('.cm-group-box__trigger');
    assert.match(await trigger.getAttribute('class'), /\bcm-button--md\b/u);
    const size = await example
      .locator('.cm-group-box__icon')
      .evaluate((icon) => [getComputedStyle(icon).width, getComputedStyle(icon).height]);
    assert.deepEqual(size, ['14px', '14px'], `${adapter}: Group Box uses the small icon size`);
  }
}

async function checkFeedbackExamples(page, adapter) {
  const palette = ['Neutral', 'Primary', 'Success', 'Info', 'Warning', 'Help', 'Danger', 'Contrast'];
  for (const slug of ['alert', 'badge']) {
    const headings = await page.locator(`#demo-${slug} .showcase-variant-title`).allTextContents();
    assert.deepEqual(headings, slug === 'badge' ? [...palette, 'Outline'] : palette, `${adapter}: ${slug} examples`);
  }
  const labelAppearance = (item) =>
    item.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        background: style.backgroundColor,
        border: style.borderColor,
        color: style.color,
        padding: Number.parseFloat(style.paddingInlineStart),
      };
    });
  const outline = await labelAppearance(exampleDemo(page, 'badge-outline').locator('.cm-badge--outline'));
  const filled = await labelAppearance(exampleDemo(page, 'badge-default--primary').locator('.cm-badge'));
  assert.equal(outline.background, 'rgba(0, 0, 0, 0)', `${adapter}: outlined Badge has a transparent background`);
  assert.notEqual(outline.background, filled.background, `${adapter}: filled Badge has a distinct background`);
  const borderToken = (locator, token) =>
    locator.evaluate((badge, variable) => {
      const probe = document.createElement('span');
      probe.style.borderColor = `var(${variable})`;
      badge.append(probe);
      const expected = getComputedStyle(probe).borderColor;
      probe.remove();
      return expected;
    }, token);
  assert.equal(
    outline.border,
    await borderToken(
      exampleDemo(page, 'badge-outline').locator('.cm-badge--outline'),
      '--cm-color-interactive-primary-border',
    ),
    `${adapter}: outlined Badge uses its primary tone border`,
  );
  assert.equal(
    filled.border,
    await borderToken(exampleDemo(page, 'badge-default--primary').locator('.cm-badge'), '--cm-color-border-divider'),
    `${adapter}: filled Badge uses the divider border`,
  );
  assert.equal(outline.color, filled.color, `${adapter}: the Badge tone controls both text colors`);
  const labelPadding = await exampleDemo(page, 'badge-outline').locator('.cm-badge--outline').evaluate((badge) => {
    const probe = document.createElement('span');
    probe.style.paddingInlineStart = 'var(--cm-space-1)';
    badge.append(probe);
    const padding = Number.parseFloat(getComputedStyle(probe).paddingInlineStart);
    probe.remove();
    return padding;
  });
  assert.equal(outline.padding, labelPadding, `${adapter}: outlined Badge uses the shared inline spacing token`);
  assert.equal(filled.padding, outline.padding, `${adapter}: filled and outlined Badge share inline padding`);
  const progress = page.locator('#demo-progress-bar .showcase-variant-title');
  assert.deepEqual(await progress.allTextContents(), [...palette, 'Indeterminate', 'Moving stripes', 'Static stripes']);
  const bar = (id) => exampleDemo(page, id).locator('.cm-progress-bar__value');
  const moving = bar('progress-bar-striped');
  const stationary = bar('progress-bar-striped--not-animated');
  const gradient = (item) => item.evaluate((element) => getComputedStyle(element).backgroundImage);
  assert.match(await gradient(moving), /^repeating-linear-gradient\(/u);
  assert.equal(await gradient(moving), await gradient(stationary));

  const animation = (item, pseudo = null) =>
    item.evaluate((element, pseudo) => getComputedStyle(element, pseudo).animationName, pseudo);
  const shimmer = exampleDemo(page, 'skeleton-default').locator('.cm-skeleton');
  const staticSkeleton = exampleDemo(page, 'skeleton-default--not-animated').locator('.cm-skeleton');
  const spinner = exampleDemo(page, 'progress-spinner-default').locator('.cm-progress-spinner__svg');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  try {
    assert.equal(await animation(moving), 'cm-progress-bar-stripes');
    assert.equal(await animation(stationary), 'none');
    assert.equal(await animation(bar('progress-bar-indeterminate'), '::before'), 'cm-progress-bar-indeterminate');
    assert.equal(await animation(spinner), 'cm-progress-spinner-rotate');
    assert.equal(await animation(shimmer, '::after'), 'cm-skeleton-shimmer');
    assert.equal(await animation(staticSkeleton, '::after'), 'none');
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  }
  assert.equal(await animation(moving), 'none');
  assert.equal(await animation(shimmer, '::after'), 'none');
  const demo = exampleDemo(page, 'skeleton-gate-ready');
  assert.equal(await page.locator('#demo-skeleton-gate .showcase-demo').count(), 1);
  const card = demo.locator('.cm-card');
  assert.equal(await card.count(), 1);
  const gate = card.locator('.cm-skeleton-gate');
  const overlay = gate.locator('.cm-skeleton-gate__overlay');
  const content = gate.locator('.cm-skeleton-gate__content');
  const load = demo.getByRole('button', { name: 'Load invoice', exact: true });
  const height = () => card.evaluate((element) => element.getBoundingClientRect().height);
  await overlay.waitFor({ state: 'hidden' });
  await card.getByRole('heading', { name: 'Invoice INV-1042', exact: true }).waitFor();
  const readyHeight = await height();
  await load.press('Enter');
  await overlay.waitFor();
  assert.equal(await gate.getAttribute('aria-busy'), 'true');
  assert.ok(await content.evaluate((element) => element.inert));
  assert.equal(await overlay.locator('.cm-skeleton').count(), 4);
  assert.equal(await height(), readyHeight, `${adapter}: Skeleton Gate reserves the invoice height`);
  await overlay.waitFor({ state: 'hidden' });
  assert.equal(await gate.getAttribute('aria-busy'), null);
  assert.equal(await content.evaluate((element) => element.inert), false);
  await card.getByText('$120.00', { exact: true }).waitFor();
  await card.getByText('Paid', { exact: true }).waitFor();
  assert.equal(await height(), readyHeight);
}

async function checkDisclosureNavigation(page, adapter) {
  assert.equal(await page.locator('#demo-menu-bar [data-showcase-example] [aria-expanded="true"]').count(), 0);
  const single = exampleDemo(page, 'accordion-default');
  const account = single.getByRole('button', { name: 'Account' });
  const billing = single.getByRole('button', { name: 'Billing' });
  await account.press('Enter');
  await single.getByText('Account answer.', { exact: true }).waitFor();
  await billing.press('Enter');
  await single.getByText('Billing answer.', { exact: true }).waitFor();
  assert.equal(await account.getAttribute('aria-expanded'), 'false');
  const multiple = exampleDemo(page, 'accordion-multiple-open');
  await multiple.getByText('Account answer.', { exact: true }).waitFor();
  await multiple.getByText('Billing answer.', { exact: true }).waitFor();
  await multiple.getByRole('button', { name: 'Account' }).click();
  await multiple.getByText('Account answer.', { exact: true }).waitFor({ state: 'hidden' });
  assert(await multiple.getByText('Billing answer.', { exact: true }).isVisible());
  assert(await exampleDemo(page, 'accordion-disabled').getByRole('button', { name: 'Billing' }).isDisabled());

  const tabs = exampleDemo(page, 'tabs-disabled');
  assert(await tabs.getByRole('tab', { name: 'Advanced' }).isDisabled());
  await tabs.getByRole('tab', { name: 'General' }).press('ArrowRight');
  assert.equal(await tabs.getByRole('tab', { name: 'Billing' }).getAttribute('aria-selected'), 'true');
  await tabs.getByRole('tabpanel').getByText('Billing settings.', { exact: true }).waitFor();
  const scrollable = exampleDemo(page, 'tabs-overflow');
  await scrollable.getByRole('button', { name: 'Scroll to later tabs' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-showcase-example="tabs-overflow"] [role="tablist"]').scrollLeft > 0,
  );

  const stepper = exampleDemo(page, 'stepper-default');
  const firstStep = stepper.getByRole('button', { name: 'Account' });
  await firstStep.press('Enter');
  assert.equal(await firstStep.getAttribute('aria-current'), 'step');
  assert(await stepper.getByRole('button', { name: 'Review' }).isDisabled());

  for (const [id, expanded] of [
    ['nav-menu-default', 'true'],
    ['nav-menu-default--expandMode-single', 'false'],
  ]) {
    const menu = exampleDemo(page, id);
    const projects = menu.getByRole('button', { name: 'Projects' });
    assert.equal(await projects.getAttribute('aria-expanded'), 'true');
    await menu.getByRole('button', { name: 'Activity' }).click();
    assert.equal(await projects.getAttribute('aria-expanded'), expanded);
  }
  await exampleDemo(page, 'nav-menu-default--variant-inline').locator('.cm-nav-menu--inline').waitFor();
  for (const id of [
    'nav-menu-default',
    'nav-menu-default--expandMode-single',
    'nav-menu-compact',
    'nav-menu-pills',
    'nav-menu-default--variant-inline',
  ]) {
    const menu = exampleDemo(page, id);
    await menu.getByRole('link', { name: 'Dashboard' }).press('Enter');
    assert.deepEqual(await menu.locator('[aria-current="page"]').allTextContents(), ['Dashboard']);
    const active = menu.getByRole('link', { name: 'Active', exact: true });
    const projects = menu.getByRole('button', { name: 'Projects' });
    if ((await projects.getAttribute('aria-expanded')) === 'false') await projects.press('Enter');
    await active.press('Enter');
    assert.deepEqual(await menu.locator('[aria-current="page"]').allTextContents(), ['Active']);
  }
  const chooser = exampleDemo(page, 'column-chooser-default');
  const chooserTrigger = chooser.getByRole('button', { name: 'Configure columns' });
  await chooserTrigger.press('Enter');
  assert(await chooser.getByRole('checkbox', { name: 'Name', exact: true }).isDisabled());
  assert(
    await chooser
      .getByRole('dialog')
      .evaluate(
        (panel) =>
          panel.getBoundingClientRect().width < 12 * parseFloat(getComputedStyle(document.documentElement).fontSize),
      ),
    `${adapter}: short column list fits without the old minimum width`,
  );
  const owner = chooser.getByRole('checkbox', { name: 'Owner', exact: true });
  const allColumns = chooser.getByRole('checkbox', { name: 'All columns' });
  const ownerHeading = chooser.getByRole('columnheader', { name: 'Owner', exact: true });
  await ownerHeading.waitFor();
  await owner.press('Space');
  await ownerHeading.waitFor({ state: 'hidden' });
  assert(await allColumns.evaluate((input) => input.indeterminate));
  await owner.press('Space');
  await ownerHeading.waitFor();
  await owner.press('Escape');
  assert.equal(await chooserTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(await chooserTrigger.evaluate((button) => button === button.ownerDocument.activeElement), true);
  assert(
    await exampleDemo(page, 'column-chooser-disabled').getByRole('button', { name: 'Configure columns' }).isDisabled(),
  );

  const menu = exampleDemo(page, 'menu-states');
  await menu.getByRole('menuitem', { name: 'Open project' }).press('ArrowDown');
  await menu.getByRole('menuitem', { name: 'Details' }).and(page.locator(':focus')).waitFor();

  const menuBar = exampleDemo(page, 'menu-bar-default');
  assert.equal(await menuBar.getByRole('menuitem', { name: 'Help' }).getAttribute('aria-current'), 'page');
  const file = menuBar.getByRole('menuitem', { name: 'File' });
  await file.press('ArrowDown');
  await menuBar.getByRole('menuitem', { name: 'New' }).and(page.locator(':focus')).waitFor();
  if (page.viewportSize().width >= 1440) {
    await menuBar.getByRole('menuitem', { name: 'Recent' }).press('ArrowRight');
    const report = menuBar.getByRole('menuitem', { name: 'Report' });
    await report.and(page.locator(':focus')).waitFor();
    const intrinsic = await report.evaluate((item) => {
      const panel = item.closest('.cm-menu-bar__submenu');
      const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return panel.getBoundingClientRect().width < 10 * rootFontSize;
    });
    assert(intrinsic, `${adapter}: short nested submenu fits without the old minimum width`);
    await report.press('Escape');
  }
  await file.press('Escape');
  const constrained = exampleDemo(page, 'menu-bar-compact-edge');
  const reports = constrained.getByRole('menuitem', { name: 'Available reports' });
  await reports.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await reports.press('ArrowDown');
  if (page.viewportSize().width >= 1024) {
    const popup = constrained.locator('.cm-menu-bar__submenu:visible').first();
    const neighbor = menu.locator('.cm-menu__item').first();
    const originalStyle = await menu.getAttribute('style');
    // Stage overlap through the sample wrapper so the check uses the component's actual stacking.
    await menu.evaluate(
      async (wrapper, { panel, row }) => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const popupBounds = panel.getBoundingClientRect();
        const rowBounds = row.getBoundingClientRect();
        wrapper.style.position = 'relative';
        wrapper.style.left = `${popupBounds.left + (popupBounds.width - rowBounds.width) / 2 - rowBounds.left}px`;
        wrapper.style.top = `${popupBounds.top + (popupBounds.height - rowBounds.height) / 2 - rowBounds.top}px`;
      },
      { panel: await popup.elementHandle(), row: await neighbor.elementHandle() },
    );
    try {
      await assertPopupAbove(popup, neighbor, `${adapter}: Available reports stays above the overlapping Menu item`);
    } finally {
      await menu.evaluate((wrapper, style) => {
        if (style === null) wrapper.removeAttribute('style');
        else wrapper.setAttribute('style', style);
      }, originalStyle);
    }
  }
  await constrained.getByRole('menuitem', { name: 'Activity summary' }).press('ArrowDown');
  await constrained.getByRole('menuitem', { name: 'Security audit reports' }).press('ArrowRight');
  const nested = constrained.getByRole('menuitem', { name: 'Download the audit activity report' });
  await nested.and(page.locator(':focus')).waitFor();
  await nested.press('Escape');
  await nested.waitFor({ state: 'hidden' });

  const contents = exampleDemo(page, 'table-of-contents-default--variant-pills');
  await contents.getByRole('link', { name: 'Date Picker' }).click();
  await page.locator('#demo-date-picker:focus').waitFor();
  assert.equal(new URL(page.url()).hash, '#demo-date-picker', `${adapter}: contents link jumps to its section`);
}

async function checkExampleInteractions(page, base, adapter) {
  await page.goto(url(base, 'core/'), { waitUntil: 'domcontentloaded' });
  await checkTooltipExamples(page, adapter);
  await checkDropdownExamples(page, adapter);
  await checkPopoverExamples(page, adapter);
  await checkCorePopupLayers(page, adapter);
  await checkSurfaceExamples(page, adapter);
  await checkFeedbackExamples(page, adapter);
  const labelAboveControl = (id) =>
    exampleDemo(page, id)
      .locator('.cm-field')
      .evaluate((field) => {
        const label = field.querySelector('.cm-field__label').getBoundingClientRect();
        const control = field.querySelector('.cm-field__control').getBoundingClientRect();
        return label.bottom < control.top;
      });
  assert.equal(await labelAboveControl('form-layout-default--mode-stacked'), true);
  assert.equal(await labelAboveControl('form-layout-default--mode-horizontal'), false);
  assert.equal(await labelAboveControl('form-layout-default'), page.viewportSize().width < 768);
  const demo = exampleDemo(page, 'select-default');
  await demo.scrollIntoViewIfNeeded();
  const trigger = demo.getByRole('combobox', { name: 'Frequency' });
  const listbox = demo.getByRole('listbox');
  const checkSelectFits = async (input) => {
    await listbox.waitFor();
    const { top, left, right, bottom, width, height, optionsFit } = await listbox.evaluate(async (element) => {
      await document.fonts.ready;
      // Anchored positioning settles on the next animation frame.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const { top, left, right, bottom } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const visibleTop = top + parseFloat(style.borderTopWidth);
      const visibleBottom = bottom - parseFloat(style.borderBottomWidth);
      const options = [...element.querySelectorAll('[role="option"]')];
      const optionsFit =
        options.length === 2 &&
        options.every((option) => {
          const rect = option.getBoundingClientRect();
          return rect.top >= visibleTop && rect.bottom <= visibleBottom;
        });
      return { top, left, right, bottom, width: innerWidth, height: innerHeight, optionsFit };
    });
    const label = `${adapter}: Select preview after ${input} open`;
    assert(top >= 0 && left >= 0 && right <= width && bottom <= height, `${label} fits the viewport`);
    assert(optionsFit, `${label} exposes both options without scrolling`);
  };

  await trigger.click();
  await checkSelectFits('pointer');
  await trigger.click();
  await listbox.waitFor({ state: 'hidden' });

  await trigger.press('ArrowDown');
  await checkSelectFits('keyboard');
  assert(await listbox.getByRole('option', { name: 'Daily' }).evaluate((option) => option === document.activeElement));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.match(await trigger.textContent(), /Weekly/);
  assert(await trigger.evaluate((button) => button === document.activeElement));

  const daily = exampleDemo(page, 'radio-default').getByRole('radio');
  const weekly = exampleDemo(page, 'radio-checked').getByRole('radio');
  assert(await weekly.isChecked(), `${adapter}: the checked radio starts selected`);
  await exampleDemo(page, 'radio-default').getByText('Daily', { exact: true }).click();
  assert(await daily.isChecked(), `${adapter}: the clicked radio is selected`);
  assert(await weekly.isChecked(), `${adapter}: selecting a radio leaves adjacent variants unchanged`);

  const portaledSelect = exampleDemo(page, 'select-adornments');
  const portaledTrigger = portaledSelect.getByRole('combobox');
  await portaledTrigger.press('ArrowDown');
  const portaledList = portaledSelect.getByRole('listbox');
  await portaledList.waitFor();
  assert(await portaledList.evaluate((list) => list.parentElement.id.endsWith('-portal')));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await portaledList.waitFor({ state: 'hidden' });
  assert.match(await portaledTrigger.textContent(), /Weekly/);

  const passwordDemo = exampleDemo(page, 'input-enhanced');
  const password = passwordDemo.locator('input.cm-input');
  assert.equal(await password.getAttribute('type'), 'password');
  await passwordDemo.getByRole('button', { name: 'Show secret', exact: true }).click();
  assert.equal(await password.getAttribute('type'), 'text');
  await passwordDemo.getByRole('button', { name: 'Hide secret', exact: true }).click();
  assert.equal(await password.getAttribute('type'), 'password');
  await passwordDemo.getByRole('button', { name: 'Clear password', exact: true }).click();
  assert.equal(await password.inputValue(), '');

  for (const [type, label] of [
    ['email', 'Email address'],
    ['search', 'Search projects'],
    ['tel', 'Phone number'],
    ['url', 'Project URL'],
  ]) {
    const field = exampleDemo(page, `input-${type}`).getByLabel(label, { exact: true });
    assert.equal(await field.getAttribute('type'), type, `${adapter}: the ${label} example uses the native input type`);
  }

  const clearableDate = exampleDemo(page, 'date-picker-clearable');
  const clearDate = clearableDate.getByRole('button', { name: 'Remove launch date', exact: true });
  await clearDate.click();
  await clearDate.waitFor({ state: 'hidden' });
  const readOnlyDate = exampleDemo(page, 'date-picker-value');
  const readOnlyTrigger = readOnlyDate.getByRole('combobox');
  assert.match(await readOnlyTrigger.textContent(), /2026|26/u);
  await readOnlyTrigger.click();
  assert.equal(await readOnlyTrigger.getAttribute('aria-expanded'), 'false');

  const mixed = exampleDemo(page, 'checkbox-indeterminate').getByRole('checkbox');
  assert(await mixed.evaluate((input) => input.indeterminate));
  await mixed.press('Space');
  assert(await mixed.isChecked());
  assert.equal(await mixed.evaluate((input) => input.indeterminate), false);
  const thumb = exampleDemo(page, 'switch-custom-thumb').getByRole('switch');
  assert(await thumb.isChecked());
  await thumb.press('Space');
  assert.equal(await thumb.isChecked(), false);

  const quantity = exampleDemo(page, 'input-number').getByRole('spinbutton');
  assert.equal(await quantity.inputValue(), '2.5');
  await quantity.press('ArrowUp');
  assert.equal(await quantity.inputValue(), '3');

  await checkDisclosureNavigation(page, adapter);

  const field = exampleDemo(page, 'field-floating-date-picker');
  await field.getByRole('combobox').click();
  await field.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await field.getByRole('dialog').waitFor({ state: 'hidden' });

  const mask = exampleDemo(page, 'data-table-default--loadingVariant-mask');
  await mask.locator('table[inert]').waitFor();

  const tableGallery = page.locator('#demo-data-table [data-showcase-example]');
  const tableDemo = exampleDemo(page, 'data-table-default');
  await tableDemo.scrollIntoViewIfNeeded();
  const header = tableDemo.getByRole('columnheader', { name: /Name/ });
  const rows = tableDemo.locator('tbody tr td:first-child');
  await header.waitFor();
  assert.equal(await header.getAttribute('aria-sort'), null);
  assert.deepEqual(await rows.allTextContents(), ['Apollo', 'Zephyr']);
  if (page.viewportSize().width === 360) {
    const scrolls = await tableDemo
      .locator('.cm-data-table__scroll')
      .evaluate((table) => table.scrollWidth > table.clientWidth);
    assert.equal(scrolls, false, `${adapter}: the two-column DataTable fits the narrow preview`);
  }
  const clientTable = exampleDemo(page, 'data-table-raw-rows');
  const clientHeader = clientTable.getByRole('columnheader', { name: /Name/ });
  assert.equal(await tableGallery.locator('[data-cm-data-table-sort]').count(), 1, `${adapter}: one sortable preview`);
  assert.equal(await tableGallery.locator('.cm-data-table [aria-sort]').count(), 1);
  const sortButton = clientHeader.locator('button.cm-button[data-cm-data-table-sort]');
  const sortIcon = sortButton.locator('.cm-data-table__sort-indicator svg:visible');
  assert.equal(await sortButton.count(), 1);
  assert.equal(await sortIcon.getAttribute('data-cm-sort-icon'), 'none');
  const clientRows = clientTable.locator('tbody tr[data-cm-data-table-row] > td[data-cm-data-table-column]');
  assert.deepEqual(await clientRows.allTextContents(), ['Zephyr', 'Apollo', 'Luna']);
  for (const [direction, label, expected] of [
    ['ascending', 'Sort Name descending', ['Apollo', 'Luna', 'Zephyr']],
    ['descending', 'Clear sorting for Name', ['Zephyr', 'Luna', 'Apollo']],
    ['none', 'Sort Name ascending', ['Zephyr', 'Apollo', 'Luna']],
  ]) {
    if (direction === 'ascending') await sortButton.click();
    else await sortButton.press('Enter');
    await clientHeader.and(clientTable.locator(`[aria-sort="${direction}"]`)).waitFor();
    assert.deepEqual(await clientRows.allTextContents(), expected, `${adapter}: client sorting ${direction}`);
    assert.equal(await sortButton.getAttribute('aria-label'), label);
    assert.equal(await sortIcon.getAttribute('data-cm-sort-icon'), direction);
  }

  const paginatedTable = exampleDemo(page, 'data-table-pagination');
  const pagination = paginatedTable.getByRole('navigation', { name: 'Table pagination', exact: true });
  const paginationAnnouncement = page.locator(
    '[data-showcase-example="data-table-pagination"] + [data-showcase-pagination-announcement]',
  );
  await pagination.getByText('Page 1 of 2', { exact: true }).waitFor();
  await paginationAnnouncement.waitFor({ state: 'attached' });
  assert.equal(await paginationAnnouncement.textContent(), '');
  assert.equal(await pagination.locator('.cm-data-table__pagination-summary').getAttribute('aria-live'), 'off');
  assert.equal(await pagination.locator('.cm-data-table__page-summary').getAttribute('aria-live'), 'off');
  assert.equal(
    await tableGallery.locator('.cm-data-table__pagination').count(),
    1,
    `${adapter}: one pagination example`,
  );
  const available = paginatedTable.locator('tbody tr:visible td:nth-child(2)');
  const firstPage = ['24', '0', '7', '31', '16'];
  const secondPage = ['4', '12'];
  const next = pagination.getByRole('button', { name: 'Next page' });
  assert.deepEqual(await available.allTextContents(), firstPage);
  await next.press('Enter');
  await pagination.getByText('Page 2 of 2', { exact: true }).waitFor();
  await paginationAnnouncement.filter({ hasText: '6-7 of 7. Page 2 of 2' }).waitFor({ state: 'attached' });
  assert.deepEqual(await available.allTextContents(), secondPage, `${adapter}: page two displays different rows`);
  await pagination.getByRole('button', { name: 'Previous page' }).press('Enter');
  await pagination.getByText('Page 1 of 2', { exact: true }).waitFor();
  assert.deepEqual(await available.allTextContents(), firstPage);
  await next.press('Enter');
  await pagination.getByText('Page 2 of 2', { exact: true }).waitFor();
  const pageSize = pagination.getByRole('combobox', { name: 'Rows per page' });
  assert.match(await next.getAttribute('class'), /\bcm-button\b/u);
  assert.match(await pageSize.getAttribute('class'), /\bcm-select\b/u);
  const sizeMenu = page.locator(`[id="${await pageSize.getAttribute('aria-controls')}"]`);
  await pageSize.click();
  await sizeMenu.getByRole('option', { name: '10', exact: true }).click();
  await pagination.getByText('Page 1 of 1', { exact: true }).waitFor();
  await paginationAnnouncement.filter({ hasText: '1-7 of 7. Page 1 of 1' }).waitFor({ state: 'attached' });
  assert.deepEqual(await available.allTextContents(), [...firstPage, ...secondPage]);
  await sortButton.focus();
  assert.equal(
    await paginationAnnouncement.textContent(),
    '',
    `${adapter}: no stale pagination speech outside the demo`,
  );

  const selection = exampleDemo(page, 'data-table-interactive');
  const selectAll = selection.getByRole('checkbox', { name: 'Select all rows', exact: true });
  const atlas = selection.getByRole('checkbox', { name: 'Select Atlas', exact: true });
  const nova = selection.getByRole('checkbox', { name: 'Select Nova', exact: true });
  const luna = selection.getByRole('checkbox', { name: 'Select Luna', exact: true });
  const selectedRows = selection.locator('.cm-data-table__row--selected');
  const selectedIds = () => selectedRows.evaluateAll((items) => items.map((row) => row.dataset.cmDataTableRow));
  const isMixed = () => selectAll.evaluate((input) => input.indeterminate);
  assert.equal(
    await tableGallery.locator('[data-cm-data-table-select-all]').count(),
    1,
    `${adapter}: one selection example`,
  );
  assert.equal(await selection.locator('.cm-checkbox > .cm-checkbox__input[type="checkbox"]').count(), 4);
  assert(await atlas.isDisabled());
  assert.deepEqual(await selectedIds(), []);
  await nova.press('Space');
  assert(await nova.isChecked());
  assert(await isMixed());
  assert.deepEqual(await selectedIds(), ['nova']);
  await selectAll.locator('..').locator('.cm-checkbox__control').click();
  assert(await selectAll.isChecked());
  assert.equal(await isMixed(), false);
  assert(await nova.isChecked());
  assert(await luna.isChecked());
  assert.equal(await atlas.isChecked(), false);
  assert.deepEqual(await selectedIds(), ['nova', 'luna']);
  await selectAll.press('Space');
  assert.equal(await selectAll.isChecked(), false);
  assert.equal(await isMixed(), false);
  assert.equal(await nova.isChecked(), false);
  assert.equal(await luna.isChecked(), false);
  assert.deepEqual(await selectedIds(), []);

  const expansion = exampleDemo(page, 'data-table-expansion');
  assert.deepEqual(
    await page
      .locator('.showcase-demo:has([data-cm-data-table-expand])')
      .evaluateAll((demos) => demos.map((demo) => demo.dataset.showcaseExample)),
    ['data-table-expansion'],
    `${adapter}: one row details example`,
  );
  const atlasDetailsButton = expansion.locator('[data-cm-data-table-row="atlas"] [data-cm-data-table-expand]');
  const novaDetailsButton = expansion.locator('[data-cm-data-table-row="nova"] [data-cm-data-table-expand]');
  assert.equal(await atlasDetailsButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await novaDetailsButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await atlasDetailsButton.getAttribute('aria-label'), 'Expand Atlas');
  assert.equal(await novaDetailsButton.getAttribute('aria-label'), 'Expand Nova');
  const visibleDetails = expansion.locator('.cm-data-table__expanded-row:visible');
  assert.equal(await visibleDetails.count(), 0, `${adapter}: both rows start collapsed`);
  await atlasDetailsButton.press('Enter');
  await visibleDetails.waitFor();
  assert.equal(await novaDetailsButton.getAttribute('aria-expanded'), 'false');
  const atlasPanelId = await atlasDetailsButton.getAttribute('aria-controls');
  const atlasDetails = expansion.locator(`[id="${atlasPanelId}"]`);
  assert.equal(await atlasDetails.textContent(), 'Account notes.');
  await novaDetailsButton.click();
  const novaPanelId = await novaDetailsButton.getAttribute('aria-controls');
  const novaDetails = expansion.locator(`[id="${novaPanelId}"]`);
  await novaDetails.waitFor();
  await atlasDetailsButton.press('Space');
  await atlasDetails.waitFor({ state: 'hidden' });
  assert.equal(await atlasDetailsButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await atlasDetailsButton.getAttribute('aria-label'), 'Expand Atlas');
  assert(await novaDetails.isVisible(), `${adapter}: collapsing one row leaves the other open`);
  await atlasDetailsButton.press('Enter');
  await atlasDetails.waitFor();
  assert.equal(await atlasDetails.textContent(), 'Account notes.');
  assert.equal(await atlasDetailsButton.getAttribute('aria-expanded'), 'true');
  assert.equal(await atlasDetailsButton.getAttribute('aria-label'), 'Collapse Atlas');
  assert.equal(await atlasDetailsButton.getAttribute('aria-controls'), atlasPanelId);
  await novaDetailsButton.click();
  await novaDetails.waitFor({ state: 'hidden' });
  assert(await atlasDetails.isVisible(), `${adapter}: each row owns its details`);

  const resizable = exampleDemo(page, 'data-table-resizable');
  assert.equal(await tableGallery.locator('[data-cm-data-table-resize]').count(), 1, `${adapter}: one resize handle`);
  assert.equal(await page.locator('#preview-data-table-expansion + #preview-data-table-resizable').count(), 1);
  const handle = resizable.getByRole('separator', { name: 'Resize Name column', exact: true });
  await handle.scrollIntoViewIfNeeded();
  const measureColumns = () =>
    resizable.getByRole('columnheader').evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().width));
  const before = await measureColumns();
  const bounds = await handle.boundingBox();
  assert(bounds, `${adapter}: the resize handle is visible`);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const delta = 32;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 4 });
  await page.mouse.up();
  const after = await measureColumns();
  assert(Math.abs(after[0] - before[0] - delta) <= 2, `${adapter}: Name widens (${before[0]} → ${after[0]})`);
  assert(Math.abs(after[1] - before[1] + delta) <= 2, `${adapter}: Status narrows (${before[1]} → ${after[1]})`);
  assert.equal(Number(await handle.getAttribute('aria-valuenow')), Math.round(after[0]));

  const widthEditor = resizable.locator('[data-showcase-width-controls]');
  const summary = widthEditor.locator('summary');
  await summary.press('Enter');
  const column = widthEditor.getByRole('combobox', { name: 'Column', exact: true });
  await column.press('ArrowDown');
  const options = widthEditor.getByRole('listbox');
  const nameOption = options.getByRole('option', { name: 'Resize Name column', exact: true });
  await nameOption.waitFor();
  await nameOption.press('Escape');
  await options.waitFor({ state: 'hidden' });
  assert.equal(await widthEditor.getAttribute('open'), '', `${adapter}: closing Select keeps the editor open`);
  const widthInput = widthEditor.getByRole('textbox', { name: /Width \(px\)/u });
  await widthInput.waitFor();
  const apply = widthEditor.getByRole('button', { name: 'Apply', exact: true });
  assert(
    await widthInput.evaluate((input) => {
      const bounds = input.labels[0].getBoundingClientRect();
      return input.getBoundingClientRect().top - bounds.bottom >= 4;
    }),
    `${adapter}: width input is spaced below its label`,
  );
  assert(
    await apply.evaluate((button) => {
      const input = button.closest('details').querySelector('[data-showcase-width-value]');
      return button.getBoundingClientRect().top - input.getBoundingClientRect().bottom >= 4;
    }),
    `${adapter}: Apply is spaced below the width field`,
  );
  await widthInput.fill('invalid');
  await apply.press('Enter');
  await widthInput.and(page.locator('[aria-invalid="true"]:focus')).waitFor();
  await widthInput.fill(String(Math.round(before[0])));
  await apply.press('Enter');
  assert.equal(await widthEditor.getAttribute('open'), null);
  await summary.and(page.locator(':focus')).waitFor();
  assert(Math.abs((await measureColumns())[0] - before[0]) <= 2, `${adapter}: width editor applies the entered size`);

  await checkModalExamples(page, adapter);
}

async function checkModalExamples(page, adapter) {
  const drawerBlock = page.locator('#demo-drawer');
  for (const [group, labels] of [
    ['Sides', ['Start', 'End', 'Top', 'Bottom', 'Left', 'Right']],
    ['Sizes', ['sm', 'md', 'lg', 'Full']],
  ]) {
    const buttons = drawerBlock.getByRole('group', { name: group, exact: true }).locator('[data-showcase-open]');
    assert.deepEqual(await buttons.allTextContents(), labels);
    assert.equal(await buttons.and(page.locator('.cm-button--secondary')).count(), labels.length);
  }
  const open = async (id) => {
    const demo = exampleDemo(page, id);
    await demo.locator('[data-showcase-open].cm-button--secondary').press('Enter');
    const modal = demo.locator('dialog:modal');
    await modal.waitFor();
    return modal;
  };
  const escape = async (modal) => {
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
  };
  await escape(await open('dialog-default'));
  const manual = await open('dialog-escape-disabled');
  await page.keyboard.press('Escape');
  assert(await manual.isVisible(), `${adapter}: Dialog waits for its close button`);
  await manual.getByRole('button', { name: 'Close', exact: true }).click();
  await manual.waitFor({ state: 'hidden' });
  const composed = await open('dialog-composed');
  await composed.getByRole('textbox', { name: 'Release title' }).waitFor();
  await escape(composed);

  for (const [id, side] of [
    ['drawer-open', 'start'],
    ['drawer-default', 'end'],
    ['drawer-top', 'top'],
    ['drawer-bottom', 'bottom'],
    ['drawer-left', 'left'],
    ['drawer-right', 'right'],
  ]) {
    const drawer = await open(id);
    const bounds = await drawer.boundingBox();
    const { width, height } = page.viewportSize();
    const offset = {
      start: bounds.x,
      end: width - bounds.x - bounds.width,
      left: bounds.x,
      right: width - bounds.x - bounds.width,
      top: bounds.y,
      bottom: height - bounds.y - bounds.height,
    }[side];
    assert(Math.abs(offset) <= 2, `${adapter}: Drawer aligns to ${side}`);
    await escape(drawer);
  }
  const medium = drawerBlock.getByRole('button', { name: 'md (Drawer)', exact: true });
  await medium.press('Enter');
  const defaultDrawer = exampleDemo(page, 'drawer-default').locator('dialog.cm-drawer--md:modal');
  await defaultDrawer.waitFor();
  await escape(defaultDrawer);
  assert(await medium.evaluate((button) => button === document.activeElement));
  const offsetDrawer = await open('drawer-physical-offset');
  assert(Math.abs((await offsetDrawer.boundingBox()).y - 48) <= 2);
  await page.mouse.click(page.viewportSize().width - 2, 80);
  await offsetDrawer.waitFor({ state: 'hidden' });
  const offsetWithClose = await open('drawer-physical-offset');
  await offsetWithClose.getByRole('button', { name: 'Close', exact: true }).click();
  await offsetWithClose.waitFor({ state: 'hidden' });

  const palette = await open('command-palette-default');
  const query = palette.getByRole('combobox');
  await query.fill('unmatched');
  await palette.locator('.cm-command-palette__empty').waitFor();
  await query.fill('create');
  await palette.getByRole('option', { name: 'New project' }).waitFor();
  await query.press('Enter');
  await palette.waitFor({ state: 'hidden' });
  const backdrop = await open('command-palette-default');
  await page.mouse.click(2, 2);
  await backdrop.waitFor({ state: 'hidden' });

  const external = await open('command-palette-external-results');
  await external.getByRole('combobox').fill('unmatched');
  await external.getByRole('option', { name: 'Archive', exact: true }).click();
  assert(
    await external.isVisible(),
    `${adapter}: external results remain visible and selection keeps the palette open`,
  );
  await external.getByRole('button', { name: 'Close', exact: true }).click();
  await external.waitFor({ state: 'hidden' });
  const idle = await open('command-palette-idle');
  await idle.getByText('Enter a search term.', { exact: true }).waitFor();
  await escape(idle);
  const loading = await open('command-palette-loading');
  assert.equal(await loading.getByRole('combobox').getAttribute('aria-busy'), 'true');
  const status = loading.getByRole('status');
  await status.waitFor();
  assert.match(await status.textContent(), /Finding commands…/u);
  await escape(loading);
}

async function checkLayoutViewport(page, base, adapter) {
  await page.goto(url(base, 'layouts/'));
  const labels = [
    'Fit',
    'min · 320 px',
    'xs · 480 px',
    'sm · 640 px',
    'md · 768 px',
    'lg · 1024 px',
    'xl · 1280 px',
    '2xl · 1536 px',
  ];
  for (const { slug } of layoutExamples) {
    const example = page.locator(`#demo-${slug}`);
    const sizes = example.getByRole('group', { name: 'Width', exact: true });
    await sizes.waitFor();
    assert(await sizes.evaluate((fieldset) => fieldset.matches('fieldset.cm-fieldset.layout-preview__sizes')));
    assert.equal(await example.locator('.showcase-variants').count(), 0, `${adapter}: ${slug} has one layout demo`);
    assert.equal(
      await sizes.getByRole('radio').count(),
      labels.length,
      `${adapter}: ${slug} offers every preview width`,
    );
    for (const name of labels) assert.equal(await sizes.getByRole('radio', { name, exact: true }).count(), 1);
    assert(await sizes.getByRole('radio', { name: 'Fit', exact: true }).isChecked());
    const viewport = example.locator('.layout-preview__viewport');
    const geometry = await viewport.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        width: element.offsetWidth,
        availableWidth: element.parentElement.clientWidth,
        borderWidth: parseFloat(style.borderInlineStartWidth),
        radius: parseFloat(style.borderStartStartRadius),
      };
    });
    assert.equal(geometry.width, geometry.availableWidth, `${adapter}: ${slug} preview fills its section`);
    assert(geometry.borderWidth > 0 && geometry.radius > 0, `${adapter}: ${slug} has a visible rounded preview border`);

    const frame = viewport.locator('iframe.layout-preview__frame');
    await sizes.getByRole('radio', { name: 'min · 320 px', exact: true }).press('Space');
    await expectPreviewWidth(frame, 320);
    const offset = await frame.evaluate((element) => {
      const preview = element.getBoundingClientRect();
      const viewport = element.parentElement;
      const innerStart = viewport.getBoundingClientRect().left + viewport.clientLeft;
      return preview.left + preview.width / 2 - innerStart - viewport.clientWidth / 2;
    });
    assert(Math.abs(offset) < 1, `${adapter}: the fixed-width ${slug} preview is centered when it fits`);
    await sizes.getByRole('radio', { name: 'Fit', exact: true }).press('Space');
  }
  await checkAppShellViewport(page, adapter);

  const admin = page.locator('#demo-admin-layout');
  const frame = admin.locator('iframe.layout-preview__frame');
  await admin.getByRole('radio', { name: 'xl · 1280 px', exact: true }).press('Space');
  await expectPreviewWidth(frame, 1280);
  assert(
    await frame.evaluate((element) => element.parentElement.scrollWidth > element.parentElement.clientWidth),
    `${adapter}: a wider Admin Layout preview remains horizontally scrollable`,
  );
  const preview = frame.contentFrame();
  await preview.locator('.cm-page-header').getByRole('heading', { name: 'Dashboard', level: 1, exact: true }).waitFor();
  assert(
    await preview.locator('.cm-page-header').getByRole('button', { name: 'Create post', exact: true }).isVisible(),
  );
  const navigation = preview.getByRole('navigation', { name: 'Admin navigation' });
  await navigation.waitFor();
  assert.equal(await navigation.locator('[aria-current="page"]').textContent(), 'Warehouse availability');
  const panels = await preview.locator('.cm-admin-layout__content .cm-card:has(h2)').evaluateAll((cards) =>
    cards.map((card) => {
      const { top, bottom, width } = card.getBoundingClientRect();
      return { top, bottom, width };
    }),
  );
  assert.equal(panels.length, 2);
  assert(panels[1].top > panels[0].bottom && panels[1].width === panels[0].width, `${adapter}: stacked admin panels`);
  const footer = preview.locator('.cm-admin-layout__footer');
  await footer.scrollIntoViewIfNeeded();
  assert(
    await footer.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight + 1;
    }),
    `${adapter}: the desktop Admin Layout footer is reachable inside the preview`,
  );
  await preview.getByRole('button', { name: 'Collapse sidebar' }).click();
  await preview.getByRole('button', { name: 'Expand sidebar' }).waitFor();

  await admin.getByRole('radio', { name: 'min · 320 px' }).press('Space');
  await expectPreviewWidth(frame, 320);
  const mobileToggle = preview.getByRole('button', { name: 'Open navigation' });
  await mobileToggle.waitFor();
  assert.equal(await preview.locator('.cm-admin-layout__header').getByRole('button').count(), 1);
  await mobileToggle.click();
  await navigation.waitFor();
  assert(await navigation.evaluate((menu) => menu.closest('aside').contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await mobileToggle.waitFor();
  assert(await mobileToggle.evaluate((toggle) => document.activeElement === toggle));
  await checkViewport(page, `${adapter} layouts`);
}

async function checkAppShellViewport(page, adapter) {
  const example = page.locator('#demo-app-shell');
  const frame = example.locator('iframe.layout-preview__frame');
  await frame.scrollIntoViewIfNeeded();
  const preview = frame.contentFrame();
  const tab = example.getByRole('tab', { name: 'With aside' });
  await tab.waitFor();
  const previewDocument = await (await frame.elementHandle()).contentFrame();
  await previewDocument.waitForLoadState('load');
  const contentTab = example.getByRole('tab', { name: 'Content', exact: true });
  assert.equal(await contentTab.getAttribute('aria-selected'), 'true');
  const sidebar = preview.locator('.cm-app-shell__sidebar');
  await sidebar.waitFor({ state: 'hidden' });
  const main = preview.locator('.cm-app-shell__content');
  assert(
    await main.evaluate((element) => Math.abs(element.offsetWidth - element.parentElement.clientWidth) <= 1),
    `${adapter}: App Shell uses the full width in Content mode`,
  );
  await main.getByText(/^Content paragraph 1\./u).waitFor();
  const frameTimeOrigin = await previewDocument.evaluate(() => performance.timeOrigin);
  const viewport = await example.locator('.layout-preview__viewport').boundingBox();
  const tabs = await example.getByRole('tab').all();
  const switches = await example.getByRole('switch').all();
  assert.equal(tabs.length, 3, `${adapter}: App Shell has three layout modes above the preview`);
  assert.equal(switches.length, 4, `${adapter}: App Shell shows the Content options above the preview`);
  for (const option of [...tabs, ...switches]) {
    const box = await option.boundingBox();
    assert(box && box.y + box.height <= viewport.y + 1, `${adapter}: App Shell controls are above the preview`);
  }
  assert.equal(await preview.getByRole('tab', { includeHidden: true }).count(), 0);
  assert.equal(await preview.getByRole('switch', { includeHidden: true }).count(), 0);
  await tab.click();
  const aside = preview.locator('.cm-app-shell__aside:not([hidden])');
  await expectVisibleAppShellAside(frame, adapter);
  const initialAside = await frame.evaluate((element) => ({
    width: element.parentElement.clientWidth,
    scrollLeft: element.parentElement.scrollLeft,
    sidebarBreakpoint: Number.parseInt(getComputedStyle(element).getPropertyValue('--cm-breakpoint-lg'), 10),
  }));
  if (initialAside.width >= initialAside.sidebarBreakpoint) {
    assert.equal(initialAside.scrollLeft, 0, `${adapter}: a wide preview keeps the start of App Shell in view`);
  } else {
    assert(initialAside.scrollLeft > 0, `${adapter}: a narrow article reveals the App Shell aside`);
  }

  await example.getByRole('radio', { name: 'min · 320 px' }).press('Space');
  await expectPreviewWidth(frame, 320);
  assert(
    await frame.evaluate((element) => {
      const preview = element.getBoundingClientRect();
      const viewport = element.parentElement.getBoundingClientRect();
      return preview.left >= viewport.left && preview.right <= viewport.right;
    }),
    `${adapter}: App Shell fits a narrow layout in the preview`,
  );
  await aside.waitFor({ state: 'hidden' });
  assert((await sidebar.boundingBox()).y < (await main.boundingBox()).y, 'App Shell sidebar stacks above content');
  const firstParagraph = main.getByText(/^Content paragraph 1\./u);
  await firstParagraph.scrollIntoViewIfNeeded();
  assert(
    await firstParagraph.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.bottom > 0 && bounds.top < window.innerHeight;
    }),
    `${adapter}: App Shell content can be reached in the compact preview`,
  );
  await contentTab.click();
  await sidebar.waitFor({ state: 'hidden' });
  await tab.click();
  await sidebar.waitFor({ state: 'visible' });
  await expectPreviewWidth(frame, 320);
  assert.equal(await aside.isVisible(), false, `${adapter}: selected compact width stays in effect in With aside`);

  await example.getByRole('radio', { name: 'lg · 1024 px' }).press('Space');
  await expectPreviewWidth(frame, 1024);
  await sidebar.waitFor({ state: 'visible' });
  await aside.waitFor({ state: 'hidden' });
  assert((await sidebar.boundingBox()).x < (await main.boundingBox()).x, 'App Shell sidebar becomes a column');

  await example.getByRole('radio', { name: 'xl · 1280 px', exact: true }).press('Space');
  await expectPreviewWidth(frame, 1280);
  await aside.waitFor({ state: 'visible' });
  assert.equal(await tab.getAttribute('aria-selected'), 'true', `${adapter}: resizing preserves layout selection`);
  await example.getByRole('radio', { name: '2xl · 1536 px' }).press('Space');
  await expectPreviewWidth(frame, 1536);
  await checkAppShellRegions(preview, example, adapter);

  const fit = example.getByRole('radio', { name: 'Fit', exact: true });
  const pageSize = page.viewportSize();
  const originalViewportWidth = await frame.evaluate((iframe) => iframe.parentElement.clientWidth);
  let viewportWidth = originalViewportWidth;
  try {
    for (const width of [768, 360, 320]) {
      await page.setViewportSize({ ...pageSize, width });
      await contentTab.click();
      await sidebar.waitFor({ state: 'hidden' });
      await fit.press('Space');
      viewportWidth = await expectFittedPreviewWidth(frame, width, viewportWidth);
      assert(await fit.isChecked(), `${adapter}: App Shell starts in Fit at ${width} px`);
      await tab.click();
      await expectVisibleAppShellAside(frame, `${adapter} at ${width} px`);
      await checkViewport(page, `${adapter} With aside at ${width} px`);
    }
  } finally {
    await page.setViewportSize(pageSize);
  }
  await fit.press('Space');
  const restoredWidth = await expectFittedPreviewWidth(frame, pageSize.width, viewportWidth);
  assert.equal(
    restoredWidth,
    originalViewportWidth,
    `${adapter}: restoring the page also restores the App Shell width`,
  );
  assert.equal(
    await previewDocument.evaluate(() => performance.timeOrigin),
    frameTimeOrigin,
    `${adapter}: changing App Shell settings keeps the preview document`,
  );
}

async function expectVisibleAppShellAside(frame, adapter) {
  await frame.contentFrame().locator('.cm-app-shell__aside').waitFor({ state: 'visible', timeout: 5000 });
  const headingFits = await frame.evaluate(async (element) => {
    const heading = element.contentDocument.querySelector('.cm-app-shell__aside strong');
    const range = element.contentDocument.createRange();
    range.selectNodeContents(heading);
    const viewport = element.parentElement;
    for (let attempt = 0; attempt < 30; attempt++) {
      const outer = element.getBoundingClientRect();
      const headingBox = range.getBoundingClientRect();
      const scale = outer.width / element.contentWindow.innerWidth;
      const clipStart = viewport.getBoundingClientRect().left + viewport.clientLeft;
      const clipEnd = clipStart + viewport.clientWidth;
      if (
        headingBox.width > 0 &&
        outer.left + headingBox.left * scale >= clipStart - 1 &&
        outer.left + headingBox.right * scale <= clipEnd + 1
      ) {
        return true;
      }
      await new Promise(requestAnimationFrame);
    }
    return false;
  });
  assert(headingFits, `${adapter}: With aside reveals its heading inside the preview without changing the width first`);
}

async function checkAppShellRegions(preview, example, adapter) {
  const shell = preview.locator('.cm-app-shell');
  const toggle = (name) => example.getByRole('switch', { name, exact: true }).press('Space');
  const dimensions = () =>
    shell.evaluate((element) => {
      const region = (name) => element.querySelector(`.cm-app-shell__${name}:not([hidden])`);
      const box = (name) => region(name)?.getBoundingClientRect().toJSON();
      const background = (name, token) => {
        const element = region(name);
        if (!token) return getComputedStyle(element).backgroundColor;
        const sample = document.createElement('span');
        sample.hidden = true;
        sample.style.backgroundColor = `var(${token})`;
        element.append(sample);
        const color = getComputedStyle(sample).backgroundColor;
        sample.remove();
        return color;
      };
      const root = element.getBoundingClientRect();
      const body = box('body');
      const contentSubheader = region('content-subheader');
      const subheaderStyle = contentSubheader && getComputedStyle(contentSubheader);
      return {
        body,
        viewportHeight: innerHeight,
        header: box('header'),
        subheader: box('subheader'),
        content: box('content'),
        contentSubheader: box('content-subheader'),
        sidebar: box('sidebar'),
        aside: box('aside'),
        centering: Math.abs(body.left - root.left - (root.right - body.right)),
        shellBackground: getComputedStyle(element).backgroundColor,
        contentBackground: background('content'),
        contentSurface: background('content', '--cm-color-background-surface'),
        contentSubheaderBackground: subheaderStyle?.backgroundColor,
        contentSubheaderBorder: subheaderStyle?.borderBlockEndWidth,
        headerBackground: background('header'),
        headerSurface: background('header', '--cm-color-background-surface-subtle'),
      };
    });
  const align = (actual, expected, label) =>
    assert(Math.abs(actual - expected) <= 1, `${adapter}: ${label} (${actual} vs ${expected})`);

  const normal = await dimensions();
  assert.equal(normal.body.width, 1280, `${adapter}: App Shell body caps its width`);
  align(normal.centering, 0, 'App Shell body stays centered');
  assert.equal(normal.sidebar.width, 288, `${adapter}: App Shell sidebar width`);
  assert.equal(normal.aside.width, normal.sidebar.width, `${adapter}: App Shell has equal expanded side columns`);
  align(normal.content.left, normal.sidebar.right, 'App Shell sidebar abuts content');
  align(normal.aside.left, normal.content.right, 'App Shell aside abuts content');
  align(normal.content.bottom, normal.aside.bottom, 'App Shell surfaces extend through the row');
  assert.equal(normal.contentBackground, normal.contentSurface, `${adapter}: App Shell content uses the surface token`);
  assert.equal(
    normal.headerBackground,
    normal.headerSurface,
    `${adapter}: App Shell header uses the subtle surface token`,
  );
  const plainContent = shell.locator('.cm-app-shell__content.cm-app-shell__region--plain');
  await toggle('Content subheader');
  await toggle('Plain columns');
  await plainContent.waitFor();
  const plain = await dimensions();
  assert.equal(plain.contentBackground, 'rgba(0, 0, 0, 0)', `${adapter}: plain App Shell content is transparent`);
  assert.equal(
    plain.contentSubheaderBackground,
    'rgba(0, 0, 0, 0)',
    `${adapter}: static plain subheader is transparent`,
  );
  assert.equal(plain.contentSubheaderBorder, '0px', `${adapter}: plain subheader has no divider`);

  const scroll = () =>
    shell.evaluate(async (element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top + 250);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
  await toggle('Sticky header');
  await toggle('Sticky sidebar');
  await toggle('Sticky aside');
  await scroll();
  const withoutSubheader = await dimensions();
  align(withoutSubheader.header.top, 0, 'App Shell header sticks');
  align(withoutSubheader.contentSubheader.top, withoutSubheader.header.bottom, 'content subheader clears header');
  align(withoutSubheader.sidebar.top, withoutSubheader.header.bottom, 'sidebar clears visible header only');
  align(withoutSubheader.aside.top, withoutSubheader.header.bottom, 'aside clears visible header only');
  align(withoutSubheader.contentSubheader.width, withoutSubheader.content.width, 'content subheader spans its column');
  assert.equal(
    withoutSubheader.contentSubheaderBackground,
    withoutSubheader.shellBackground,
    `${adapter}: sticky plain subheader covers scrolling text with the shell background`,
  );
  assert.equal(withoutSubheader.contentSubheaderBorder, '0px', `${adapter}: sticky plain subheader has no divider`);

  await toggle('Subheader');
  await scroll();
  const withSubheader = await dimensions();
  align(withSubheader.subheader.top, withSubheader.header.bottom, 'subheader clears header');
  align(withSubheader.contentSubheader.top, withSubheader.subheader.bottom, 'content subheader clears both bars');
  align(withSubheader.sidebar.top, withSubheader.subheader.bottom, 'sidebar clears both bars');
  align(withSubheader.aside.top, withSubheader.subheader.bottom, 'aside clears both bars');
  const visibleBodyBottom = Math.min(withSubheader.body.bottom, withSubheader.viewportHeight);
  assert(withSubheader.sidebar.bottom <= visibleBodyBottom + 1, `${adapter}: sticky sidebar stays inside the body`);
  assert(withSubheader.aside.bottom <= visibleBodyBottom + 1, `${adapter}: sticky aside stays inside the body`);

  await toggle('Sticky header');
  await scroll();
  const staticHeader = await dimensions();
  assert(staticHeader.contentSubheader.bottom < 0, `${adapter}: content subheader follows a static header`);
  assert.equal(staticHeader.contentSubheaderBackground, plain.contentSubheaderBackground);
  align(staticHeader.sidebar.top, 0, 'sidebar sticks at the top with a static header');
  align(staticHeader.aside.top, 0, 'aside sticks at the top with a static header');
  await toggle('Plain columns');
  await plainContent.waitFor({ state: 'detached' });
  await toggle('Sticky header');
  try {
    await checkAppShellFooterFocus(shell, adapter);
  } finally {
    await toggle('Sticky header');
  }
}

async function checkAppShellFooterFocus(shell, adapter) {
  const restore = await shell.evaluateHandle((element) => {
    const disposers = ['header', 'sidebar', 'aside'].map((region) => {
      const panel = element.querySelector(`.cm-app-shell__${region}`);
      const children = Array.from(panel.children, (child) => [child, child.getAttribute('hidden')]);
      for (const [child] of children) child.hidden = true;
      const link = element.ownerDocument.createElement('a');
      link.href = '#fixture';
      link.textContent = region;
      link.dataset.footerFocus = region;
      panel.append(link);
      return () => {
        link.remove();
        for (const [child, hidden] of children) {
          if (hidden === null) child.removeAttribute('hidden');
          else child.setAttribute('hidden', hidden);
        }
      };
    });
    return () => disposers.forEach((dispose) => dispose());
  });
  try {
    const geometry = await shell.evaluate(async (element) => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(requestAnimationFrame);
      const body = element.querySelector('.cm-app-shell__body');
      const footer = element.querySelector('.cm-app-shell__footer').getBoundingClientRect();
      const rect = (region) => body.querySelector(`.cm-app-shell__${region}`).getBoundingClientRect().bottom;
      return {
        sidebar: rect('sidebar'),
        aside: rect('aside'),
        footerTop: footer.top,
        scrollY,
        surfaces: ['::before', '::after'].map((pseudo) => getComputedStyle(body, pseudo).content),
      };
    });
    assert(geometry.scrollY > 0 && geometry.footerTop < (await shell.evaluate(() => innerHeight)));
    assert(geometry.sidebar <= geometry.footerTop + 1, `${adapter}: sidebar clears the footer`);
    assert(geometry.aside <= geometry.footerTop + 1, `${adapter}: aside clears the footer`);

    const link = (region) => shell.locator(`[data-footer-focus="${region}"]`);
    await link('header').evaluate((item) => item.focus({ preventScroll: true }));
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    for (const [from, to] of [
      ['header', 'sidebar'],
      ['sidebar', 'aside'],
    ]) {
      await link(from).press(tab);
      assert(
        await link(to).evaluate((item) => {
          const { left, right, top, bottom } = item.getBoundingClientRect();
          return (
            item === document.activeElement &&
            item.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
          );
        }),
        `${adapter}: keyboard focus in the ${to} stays visible below the sticky header at the footer`,
      );
    }
    assert.deepEqual(
      geometry.surfaces,
      ['""', '""'],
      `${adapter}: side surfaces are distinct from the sticky scroll areas`,
    );
  } finally {
    await restore.evaluate((done) => done());
    await restore.dispose();
  }
}

async function checkWarehouse(page, base, adapter) {
  await page.goto(url(base, 'layouts/'));
  await page.getByRole('heading', { level: 1, name: 'Layouts', exact: true }).waitFor();
  assert.equal(await page.locator('main .showcase-intro, main .showcase-section-navigation').count(), 0);
  const example = page.locator('#demo-admin-shell');
  await example.waitFor();
  assert.equal(await example.locator(':scope > header > .showcase-component-title').textContent(), 'Admin Shell');
  const preview = example.locator('iframe.layout-preview__frame');
  await preview.scrollIntoViewIfNeeded();
  // Select the preview's desktop width independently of the surrounding documentation columns.
  await example.getByRole('radio', { name: 'xl · 1280 px', exact: true }).press('Space');
  await expectPreviewWidth(preview, 1280);
  const frame = preview.contentFrame();
  const navigation = frame.getByRole('navigation', { name: 'Admin shell navigation' });
  await navigation.waitFor();
  assert.equal(await navigation.locator('.cm-nav-menu__leading-icon').count(), 3);
  await navigation
    .getByRole('button', { name: 'Warehouse availability' })
    .and(navigation.locator('[aria-current="page"]'))
    .waitFor();
  const table = frame.getByRole('table', { name: 'Warehouse availability', exact: true });
  const scrollArea = table.locator('..');
  const header = table.getByRole('columnheader', { name: 'Available', exact: true });
  const available = table.locator('tbody tr:visible td:nth-child(4)');
  await table.waitFor();
  assert.equal(await table.locator('[data-cm-data-table-sort], [aria-sort]').count(), 0);
  assert.equal(await scrollArea.getAttribute('tabindex'), '0', `${adapter}: the table viewport is keyboard focusable`);
  assert.equal(await header.evaluate((cell) => getComputedStyle(cell).textAlign), 'end');
  const firstPage = ['24', '0', '7', '31', '16', '4', '12', '18', '22', '9'];
  const secondPage = ['14', '36', '5', '27', '48'];
  assert.deepEqual(await available.allTextContents(), firstPage);
  assert.equal(await available.first().evaluate((cell) => getComputedStyle(cell).textAlign), 'end');
  const scrolled = await frame.locator('.cm-admin-shell__topbar').evaluate((bar) => {
    const scrollport = document.scrollingElement;
    scrollport.scrollTop = scrollport.scrollHeight;
    const position = { scrollTop: scrollport.scrollTop, topbarTop: bar.getBoundingClientRect().top };
    scrollport.scrollTop = 0;
    return position;
  });
  assert(scrolled.scrollTop > 0, `${adapter}: the warehouse preview scrolls vertically`);
  assert.equal(scrolled.topbarTop, 0, `${adapter}: the topbar stays visible during preview scrolling`);

  const pagination = frame.getByRole('navigation', { name: 'Table pagination' });
  const currentPage = pagination.locator('[aria-current="page"]');
  const firstPageHeight = await preview.evaluate((element) => element.contentWindow.innerHeight);
  assert.equal(await currentPage.getAttribute('aria-label'), 'Page 1 of 2');
  await pagination.getByRole('button', { name: 'Go to page 2' }).press('Enter');
  await pagination.getByText('11-15 of 15', { exact: true }).waitFor();
  assert.deepEqual(await available.allTextContents(), secondPage);
  const borders = await available.evaluateAll((cells) => {
    const probe = document.createElement('span');
    probe.style.borderBlockStart = 'var(--cm-border-width) solid var(--cm-color-border-divider)';
    cells[0].append(probe);
    const expected = getComputedStyle(probe);
    const width = expected.borderBlockStartWidth;
    const color = expected.borderBlockStartColor;
    probe.remove();
    return {
      width,
      color,
      rows: cells.map((cell) => {
        const style = getComputedStyle(cell);
        return { width: style.borderBlockStartWidth, color: style.borderBlockStartColor };
      }),
    };
  });
  assert.deepEqual(
    borders.rows,
    secondPage.map((_, index) => ({
      width: borders.width,
      color: index === 0 ? 'rgba(0, 0, 0, 0)' : borders.color,
    })),
    `${adapter}: the first visible row reserves the divider width without painting it`,
  );
  await page.waitForFunction(
    ({ firstPageHeight }) => {
      const frame = document.querySelector('#demo-admin-shell iframe.layout-preview__frame');
      const shell = frame.contentDocument.querySelector('.layout-example__warehouse');
      const height = frame.contentWindow.innerHeight;
      return height < firstPageHeight && height === Math.ceil(shell.getBoundingClientRect().height);
    },
    { firstPageHeight },
  );
  assert.equal(await currentPage.getAttribute('aria-label'), 'Page 2 of 2');
  await pagination.getByRole('button', { name: 'Previous page' }).press('Enter');
  await pagination.getByText('1-10 of 15', { exact: true }).waitFor();
  assert.deepEqual(await available.allTextContents(), firstPage);
  assert(await currentPage.evaluate((element) => document.activeElement === element));

  const sidebar = frame.locator('.cm-admin-shell__sidebar');
  const workspace = frame.locator('.cm-admin-shell__workspace');
  const pageNumbers = async () =>
    (await pagination.locator('.cm-data-table__pagination-page:visible').allTextContents()).map((text) => text.trim());
  for (const [name, width] of [
    ['xs · 480 px', 480],
    ['min · 320 px', 320],
  ]) {
    await example.getByRole('radio', { name, exact: true }).press('Space');
    await expectPreviewWidth(preview, width);
    await sidebar.waitFor({ state: 'hidden' });
    assert.deepEqual(await available.allTextContents(), firstPage, `${adapter}: the warehouse page survives reflow`);
    assert(
      await workspace.evaluate(() => document.scrollingElement.scrollHeight > innerHeight),
      `${adapter}: the warehouse preview scrolls vertically at ${width} px`,
    );
    assert.deepEqual(await pageNumbers(), ['1'], `${adapter}: the compact pager shows the current page at ${width} px`);
    await pagination.getByRole('button', { name: 'Next page' }).press('Enter');
    await pagination.getByText('11-15 of 15', { exact: true }).waitFor();
    assert.deepEqual(await available.allTextContents(), secondPage);
    await pagination.getByRole('button', { name: 'Previous page' }).press('Enter');
    await pagination.getByText('1-10 of 15', { exact: true }).waitFor();
    assert.deepEqual(await pageNumbers(), ['1']);
  }

  const pageSize = pagination.getByRole('combobox', { name: 'Rows per page' });
  const sizeMenu = frame.locator(`[id="${await pageSize.getAttribute('aria-controls')}"]`);
  for (const [size, expected, numbers] of [
    ['20', [...firstPage, ...secondPage], ['1']],
    ['10', firstPage, ['1']],
  ]) {
    await pageSize.click();
    await sizeMenu.getByRole('option', { name: size, exact: true }).click();
    await pagination.getByText(`1-${expected.length} of 15`, { exact: true }).waitFor();
    assert.deepEqual(await available.allTextContents(), expected);
    assert.deepEqual(await pageNumbers(), numbers);
  }

  const toggle = frame.getByRole('button', { name: 'Open navigation' });
  const drawer = frame.getByRole('dialog', { name: 'Navigation', exact: true });
  await toggle.press('Enter');
  await drawer.locator(':scope:modal').waitFor();
  const drawerBounds = await drawer.evaluate((element) => {
    const shell = document.querySelector('.layout-example__warehouse');
    return {
      drawer: element.getBoundingClientRect().height,
      frame: innerHeight,
      shellHeight: shell.getBoundingClientRect().height,
      shellWidth: shell.getBoundingClientRect().width,
      frameContentWidth: document.documentElement.clientWidth,
    };
  });
  assert(drawerBounds.shellHeight > drawerBounds.frame, `${adapter}: the viewport caps the warehouse height`);
  assert.equal(drawerBounds.drawer, drawerBounds.frame, `${adapter}: the drawer fills the preview`);
  assert.equal(drawerBounds.shellWidth, drawerBounds.frameContentWidth, `${adapter}: the shell fills the preview`);
  await drawer.getByRole('button', { name: 'Close', exact: true }).press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  assert(await toggle.evaluate((element) => document.activeElement === element));
  await toggle.click();
  await drawer.getByRole('button', { name: 'Inventory management' }).click();
  await drawer.waitFor({ state: 'hidden' });
  await example.getByRole('radio', { name: 'sm · 640 px', exact: true }).press('Space');
  await expectPreviewWidth(preview, 640);
  await example.getByRole('radio', { name: 'md · 768 px', exact: true }).press('Space');
  await expectPreviewWidth(preview, 768);
  await toggle.click();
  await drawer.getByRole('button', { name: 'Inventory management' }).waitFor();
  await example.getByRole('radio', { name: 'lg · 1024 px', exact: true }).press('Space');
  await expectPreviewWidth(preview, 1024);
  await drawer.waitFor({ state: 'hidden' });
  await sidebar.waitFor();
  assert.equal(
    await navigation.getByRole('button', { name: 'Inventory management' }).getAttribute('aria-current'),
    'page',
  );
  assert.equal(await toggle.count(), 0, `${adapter}: the navigation trigger hides on desktop`);
  await example.getByRole('radio', { name: 'min · 320 px' }).press('Space');
  await expectPreviewWidth(preview, 320);
  assert(
    await scrollArea.evaluate((area) => area.scrollWidth > area.clientWidth),
    `${adapter}: the five-column warehouse table scrolls at 320 px`,
  );
  const warehouse = frame.locator('html');
  await warehouse.evaluate((root) => root.style.setProperty('font-size', '200%'));
  try {
    const profile = frame.locator('[aria-label="User profile"]');
    const reflow = await profile.evaluate((avatar) => {
      const root = document.documentElement;
      const { left, right } = avatar.getBoundingClientRect();
      return root.scrollWidth === root.clientWidth && left >= 0 && right <= root.clientWidth;
    });
    assert(reflow, `${adapter}: the Warehouse profile fits in the 320 px preview at 200% text size`);
    assert(
      await scrollArea.evaluate((area) => area.scrollWidth > area.clientWidth),
      `${adapter}: the table still scrolls independently at 200% text size`,
    );
  } finally {
    await warehouse.evaluate((root) => root.style.removeProperty('font-size'));
  }
  await checkViewport(page, `${adapter} warehouse preview`);
  await screenshot(page, `${adapter}--warehouse--320--dark`);
}

async function expectPreviewWidth(frame, width) {
  await frame.evaluate(async (iframe, expectedWidth) => {
    for (let attempt = 0; attempt < 20 && iframe.contentWindow.innerWidth !== expectedWidth; attempt++) {
      await new Promise(requestAnimationFrame);
    }
  }, width);
  assert.equal(await frame.evaluate((iframe) => iframe.contentWindow.innerWidth), width);
}

async function expectFittedPreviewWidth(frame, pageWidth, previousViewportWidth) {
  const widths = await frame.evaluate(
    async (iframe, { pageWidth, previousViewportWidth }) => {
      // Both frame and container can still report the old width after the page has resized.
      const measure = () => ({
        page: window.innerWidth,
        viewport: iframe.parentElement.clientWidth,
        preview: iframe.contentWindow.innerWidth,
        fit: iframe.hasAttribute('data-fit'),
      });

      let current = measure();
      for (let attempt = 0; attempt < 20; attempt++) {
        if (
          current.page === pageWidth &&
          current.fit &&
          current.viewport > 0 &&
          current.viewport !== previousViewportWidth &&
          current.preview === current.viewport
        ) {
          break;
        }
        await new Promise(requestAnimationFrame);
        current = measure();
      }
      return current;
    },
    { pageWidth, previousViewportWidth },
  );

  assert.equal(widths.page, pageWidth, 'App Shell page reaches the requested width');
  assert(widths.fit, 'App Shell preview is in Fit mode');
  assert(widths.viewport > 0, 'App Shell preview viewport has a positive width');
  assert.notEqual(widths.viewport, previousViewportWidth, 'App Shell viewport responds to resizing');
  assert.equal(widths.preview, widths.viewport, 'App Shell iframe fills its viewport');
  return widths.viewport;
}

async function checkLayoutReload(page, base) {
  await page.goto(url(base, 'layouts/'));
  const preview = page.locator('#demo-setup-layout iframe.layout-preview__frame');
  const user = preview.contentFrame().getByRole('textbox', { name: 'Database user' });

  for (const returnToTop of [false, true]) {
    await preview.scrollIntoViewIfNeeded();
    await user.click();
    assert(await page.evaluate(() => scrollY > 0), 'Setup preview is below the fold');
    if (returnToTop) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.click(1, 1);
    }
    await page.reload();
    await page.locator('#demo-setup-layout').waitFor();
    assert.equal(await page.evaluate(() => history.scrollRestoration), 'manual');
    assert.equal(await page.evaluate(() => scrollY), 0, 'Reload starts at the top of Layouts');
    assert.equal(await preview.evaluate((frame) => frame === document.activeElement), false);
  }

  const demo = page.locator('#demo-setup-layout');
  const position = demo.getByRole('group', { name: 'Aside position', exact: true });
  await position.getByRole('radio', { name: 'Right', exact: true }).press('Space');
  await preview.contentFrame().locator('.cm-setup-layout:not(.cm-setup-layout--aside-left)').waitFor();
  await demo.getByRole('radio', { name: 'md · 768 px', exact: true }).press('Space');
  await expectPreviewWidth(preview, 768);
  await page.goto(url(base, 'icons/'));
  await page.goBack({ waitUntil: 'commit' });
  await preview.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const demo = document.getElementById('demo-setup-layout');
    const aside = demo?.querySelector('input[name="setup-preview-aside"]:checked');
    const width = demo?.querySelector('.layout-preview__sizes input:checked');
    const frame = demo?.querySelector('iframe.layout-preview__frame');
    const setup = frame?.contentDocument?.querySelector('.cm-setup-layout');
    if (!aside || !width || !setup) return false;
    const side = setup.classList.contains('cm-setup-layout--aside-left') ? 'left' : 'right';
    const fit = width.value === 'fit';
    return (
      aside.value === side &&
      frame.dataset.setupPreviewAside === side &&
      frame.hasAttribute('data-fit') === fit &&
      frame.getAttribute('width') === (fit ? null : width.value) &&
      frame.contentWindow.innerWidth === (fit ? frame.parentElement.clientWidth : Number(width.value))
    );
  });
}

async function checkSetupLayout(page, base) {
  await page.goto(url(base, 'layouts/'));
  const example = page.locator('#demo-setup-layout');
  const preview = example.locator('iframe.layout-preview__frame');
  await preview.scrollIntoViewIfNeeded();
  const frame = preview.contentFrame();
  const panel = frame.locator('.cm-setup-layout__panel');
  await panel.waitFor();
  const steps = frame.getByRole('navigation', { name: 'Installation steps' });
  const progress = frame.getByRole('progressbar', { name: 'Setup progress' });

  async function expectPreviewHeight() {
    const height = await panel.evaluate(async (element) => {
      const content = element.parentElement;
      const contentHeight = () => Math.ceil(content.getBoundingClientRect().height);
      for (let attempt = 0; attempt < 20 && innerHeight !== contentHeight(); attempt++) {
        await new Promise(requestAnimationFrame);
      }
      return { frame: innerHeight, content: contentHeight() };
    });
    assert.equal(height.frame, height.content, 'Setup Layout fits the step without inner vertical scrolling');
  }

  for (const [name, width, display] of [
    ['min · 320 px', 320, 'flex'],
    ['xs · 480 px', 480, 'flex'],
    ['md · 768 px', 768, 'grid'],
    ['lg · 1024 px', 1024, 'grid'],
  ]) {
    await example.getByRole('radio', { name }).press('Space');
    await expectPreviewWidth(preview, width);
    const layout = await panel.evaluate((element) => {
      const bounds = (region) => element.querySelector(`.cm-setup-layout__${region}`).getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        display: style.display,
        border: parseFloat(style.borderTopWidth),
        radius: parseFloat(style.borderTopLeftRadius),
        brand: bounds('brand').toJSON(),
        aside: bounds('aside').toJSON(),
        header: bounds('header').toJSON(),
        main: bounds('main').toJSON(),
      };
    });
    assert.equal(layout.display, display, `Setup Layout columns at ${width} px`);
    assert.equal(layout.border, width < 480 ? 0 : 1, `Setup Layout border at ${width} px`);
    assert.equal(layout.radius > 0, width >= 480, `Setup Layout corners at ${width} px`);
    if (display === 'grid') {
      assert.equal(layout.aside.width, 256, 'The steps use a 16 rem column');
      assert.equal(layout.brand.left, layout.aside.left, 'The brand shares the steps column');
      assert(layout.brand.bottom <= layout.aside.top, 'The brand sits above the steps');
      assert.equal(layout.header.left, layout.main.left, 'The heading and form share the content column');
      assert(layout.aside.right <= layout.header.left, 'The steps sit beside the form');
    }
    await steps.waitFor({ state: display === 'grid' ? 'visible' : 'hidden' });
    await progress.waitFor({ state: display === 'grid' ? 'hidden' : 'visible' });
    await expectPreviewHeight();
  }
  const database = frame.getByRole('textbox', { name: 'Database name' });
  await database.fill('demo_database');
  const position = example.getByRole('group', { name: 'Aside position', exact: true });
  const left = position.getByRole('radio', { name: 'Left', exact: true });
  assert(await left.isChecked(), 'The Setup Layout aside starts on the left');
  await position.getByRole('radio', { name: 'Right', exact: true }).press('Space');
  await frame.locator('.cm-setup-layout:not(.cm-setup-layout--aside-left)').waitFor();
  assert(
    await panel.evaluate((element) => {
      const aside = element.querySelector('.cm-setup-layout__aside').getBoundingClientRect();
      const main = element.querySelector('.cm-setup-layout__main').getBoundingClientRect();
      return aside.width === 256 && aside.left >= main.right;
    }),
    'The Setup Layout aside moves to the right of the form',
  );
  assert.equal(await database.inputValue(), 'demo_database');
  await expectPreviewHeight();
  await example.getByRole('radio', { name: 'min · 320 px' }).press('Space');
  await expectPreviewWidth(preview, 320);
  await steps.waitFor({ state: 'hidden' });
  await progress.waitFor();
  assert.equal(await panel.evaluate((element) => getComputedStyle(element).display), 'flex');
  await left.press('Space');
  await frame.locator('.cm-setup-layout--aside-left').waitFor();
  assert.equal(await database.inputValue(), 'demo_database');
  await database.press('Enter');
  await frame.getByRole('textbox', { name: 'Email' }).waitFor();
  await expectPreviewHeight();
  await frame.getByRole('button', { name: 'Continue', exact: true }).click();
  await frame.getByText('demo_database on 127.0.0.1:3306', { exact: true }).waitFor();
  await frame.getByRole('button', { name: 'Finish', exact: true }).last().click();
  await frame.getByRole('status').getByText('Setup preview completed.').waitFor();
  await frame.getByRole('button', { name: 'Back', exact: true }).click();
  await frame.getByRole('textbox', { name: 'Email' }).waitFor();
}

async function checkIconSearch(page, base) {
  await page.goto(url(base, 'icons/'));
  await page.getByRole('heading', { level: 1, name: 'Icons', exact: true }).waitFor();
  const catalog = page.getByRole('region', { name: 'Icons', exact: true });
  await catalog.waitFor();
  assert.equal(await catalog.getByRole('heading', { name: 'Icons', exact: true }).count(), 0);
  assert.equal(await catalog.locator('#demo-icon').count(), 0, 'The icon demo panel is absent');

  const entries = catalog.locator('[data-icon-group] tr[data-icon-name]');
  const names = await entries.evaluateAll((items) => items.map((item) => item.dataset.iconName));
  assert(names.length > 0 && new Set(names).size === names.length, 'Each catalog name has one row');
  assert.equal(await entries.locator('[data-copy-icon]').count(), names.length, 'Each name has one copy button');
  const system = catalog.getByRole('region', { name: 'System icon comparison' });
  assert.deepEqual(await system.locator('thead tr:first-child th').allTextContents(), ['Icon', 'Classic', 'Duotone']);
  const dividers = await system.locator('table').evaluate((table) => {
    const gap = (first, second) => {
      const a = first.getBoundingClientRect();
      const b = second.getBoundingClientRect();
      return getComputedStyle(table).direction === 'rtl' ? a.left - b.right : b.left - a.right;
    };
    const [families, variants] = table.tHead.rows;
    const [icon, classic] = families.cells;
    const [name, firstGlyph] = table.tBodies[0].rows[0].cells;
    return [gap(icon, classic), gap(icon, variants.cells[0]), gap(name, firstGlyph)];
  });
  assert(dividers[0] > 0, 'The Icon header has a column divider');
  assert.deepEqual(dividers, Array(3).fill(dividers[0]), 'The divider continues below the row-spanning Icon header');
  const glyphBackground = await system
    .locator('tbody tr:first-child td')
    .first()
    .evaluate((cell) => getComputedStyle(cell).backgroundColor);
  assert.notEqual(glyphBackground, 'rgba(0, 0, 0, 0)', 'Only the gaps show the divider color');
  const brands = catalog.getByRole('region', { name: 'Brands icon comparison' });
  assert.equal(await brands.locator('[data-icon-name="github"] td .cm-icon--classic.cm-icon--solid').count(), 1);
  assert.equal(await brands.locator('[data-icon-name="github"] td').count(), 1);

  const search = catalog.getByRole('searchbox', { name: 'Search icons' });
  await search.fill('no matching icon name');
  await catalog
    .locator('[data-icon-count]')
    .getByText(/^0 of /u)
    .waitFor();
  await catalog.getByText('No brand icons match.').waitFor();
  assert.equal(await catalog.locator('[data-icon-table]:visible').count(), 0, 'Empty results hide both tables');
  await search.fill('left arrow');
  const arrow = system.locator('tr[data-icon-name="arrowLeft"]');
  await arrow.getByRole('button', { name: 'Copy arrowLeft', exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const captionOffsets = await arrow.evaluate((row) => {
    const center = (rect) => rect.left + rect.width / 2;
    return [...row.querySelectorAll('td')].map((cell) => {
      const columnId = cell.getAttribute('headers').split(' ').at(-1);
      const range = document.createRange();
      range.selectNodeContents(document.getElementById(columnId));
      return center(range.getBoundingClientRect()) - center(cell.querySelector('.cm-icon').getBoundingClientRect());
    });
  });
  assert.equal(captionOffsets.length, 8, 'Each icon variant has a column label');
  assert(
    captionOffsets.every((offset) => Math.abs(offset) < 1),
    'Variant labels are centered over their icons',
  );
  const forms = await arrow.locator('td .cm-icon').evaluateAll((glyphs) =>
    glyphs.map((glyph) =>
      [...glyph.classList]
        .filter((name) => name.startsWith('cm-icon--'))
        .sort()
        .join('/'),
    ),
  );
  assert.deepEqual(
    forms,
    ['classic', 'duotone'].flatMap((family) =>
      ['solid', 'regular', 'light', 'thin'].map((variant) =>
        [`cm-icon--${family}`, `cm-icon--${variant}`].sort().join('/'),
      ),
    ),
    'Search preserves all eight authored forms of arrowLeft',
  );
  await search.fill('');
  await catalog.getByText('No brand icons match.').waitFor({ state: 'hidden' });
}

async function checkAuthForm(page, base, adapter) {
  await page.goto(url(base, 'layouts/'), { waitUntil: 'domcontentloaded' });
  const section = page.locator('#demo-auth-layout');
  const preview = section.locator('iframe.layout-preview__frame');
  const frame = preview.contentFrame();
  const email = frame.locator('#sign-in-email');
  await preview.evaluate((element) => {
    window.scrollBy({ top: element.getBoundingClientRect().top - innerHeight + 32, behavior: 'instant' });
  });
  await email.waitFor({ state: 'attached' });
  const focusAttempt = await email.evaluate((input) => {
    const top = parent.scrollY;
    input.focus();
    return { focused: input === document.activeElement, pageMoved: parent.scrollY !== top };
  });
  assert.deepEqual(
    focusAttempt,
    { focused: false, pageMoved: false },
    `${adapter}: a newly loaded Auth preview cannot take focus and scroll the page`,
  );

  await preview.scrollIntoViewIfNeeded();
  const layout = frame.locator('.cm-auth-layout');
  const form = frame.locator('[data-layout-auth]:not([inert])');
  await form.waitFor();
  for (const [name, width, paddingToken] of [
    ['min · 320 px', 320, 'var(--cm-space-4)'],
    ['xs · 480 px', 480, 'calc(var(--cm-space-6) * 1.5)'],
    ['md · 768 px', 768, 'calc(var(--cm-space-6) * 1.5)'],
  ]) {
    await section.getByRole('radio', { name }).press('Space');
    await expectPreviewWidth(preview, width);
    const geometry = await layout.evaluate(async (root) => {
      const contentHeight = () => Math.ceil(root.getBoundingClientRect().height);
      for (let attempt = 0; attempt < 20 && innerHeight !== contentHeight(); attempt++) {
        await new Promise(requestAnimationFrame);
      }
      const panel = root.querySelector('.cm-auth-layout__panel');
      const { paddingInlineStart, borderTopWidth } = getComputedStyle(panel);
      return {
        panelWidth: panel.offsetWidth,
        padding: parseFloat(paddingInlineStart),
        border: parseFloat(borderTopWidth),
        fits: innerHeight === contentHeight() && document.documentElement.scrollWidth === innerWidth,
      };
    });
    const padding = await layout.evaluate((root, token) => {
      const probe = document.createElement('span');
      probe.style.paddingInlineStart = token;
      root.append(probe);
      const value = parseFloat(getComputedStyle(probe).paddingInlineStart);
      probe.remove();
      return value;
    }, paddingToken);
    const compact = width === 320;
    assert.deepEqual(
      geometry,
      {
        panelWidth: compact ? 320 : 448,
        padding,
        border: compact ? 0 : 1,
        fits: true,
      },
      `${adapter}: Auth Layout at ${width} px`,
    );
  }
  await frame.getByRole('link', { name: 'Click here to sign up' }).press('Tab');
  assert(await email.evaluate((input) => input === document.activeElement), `${adapter}: Tab enters the form`);
  const submit = form.getByRole('button', { name: 'Sign in' });
  await submit.click();
  assert(
    await email.evaluate((input) => input.validity.valueMissing && input === document.activeElement),
    `${adapter}: the form focuses its first missing field`,
  );

  await email.fill('not-an-email');
  const password = form.getByLabel('Password', { exact: true });
  await password.fill('preview-password');
  await submit.click();
  assert(await email.evaluate((input) => input.validity.typeMismatch), `${adapter}: invalid email is rejected`);

  await form.getByRole('button', { name: 'Show password' }).click();
  assert.equal(await password.getAttribute('type'), 'text');
  await form.getByRole('button', { name: 'Hide password' }).click();
  assert.equal(await password.getAttribute('type'), 'password');
  assert.equal(await password.inputValue(), 'preview-password');
  const remember = form.getByRole('checkbox', { name: 'Remember me' });
  await remember.press('Space');
  assert(await remember.isChecked(), `${adapter}: Remember me toggles with Space`);
  await email.fill('preview@example.test');
  await email.press('Enter');
  await form.getByRole('status').getByText('Sign-in preview submitted.', { exact: true }).waitFor();
}

async function checkThemePreference(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const panel = page.locator('#demo-theme-switch');
  const switchers = panel.locator('[data-showcase-example] .cm-theme-switch');
  await switchers.first().waitFor();
  assert.equal(await switchers.count(), 1);
  const frame = panel.locator('fieldset#preview-theme-switch-default');
  assert.equal(
    await frame.locator(':scope > legend:first-child > h3#component-theme-switch').textContent(),
    'Theme Switch',
  );
  assert.equal(await panel.getByRole('heading', { name: 'Theme Switch', exact: true }).count(), 1);
  const switcher = switchers.first();
  const checked = (mode) => switcher.locator(`input[value="${mode}"]:checked`);
  const toggle = page.locator('.showcase-theme');
  await toggle.click();
  await page.locator('html[data-cm-theme="light"]').waitFor({ state: 'attached' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-cm-theme="light"]').waitFor({ state: 'attached' });
  await toggle.click();
  await page.locator('html[data-cm-theme="dark"]').waitFor({ state: 'attached' });
  await checked('dark').waitFor({ state: 'attached' });
  await switcher.getByText('System', { exact: true }).click();
  await page.locator('html[data-cm-theme="system"]').waitFor({ state: 'attached' });
  await checked('system').waitFor({ state: 'attached' });
  await toggle.click();
  await page.locator('html[data-cm-theme="light"]').waitFor({ state: 'attached' });
  await checked('light').waitFor({ state: 'attached' });
}

async function checkDedicatedButtonGroups(page, base, adapter) {
  await page.goto(url(base, 'components/button/'));
  const groups = page.locator('#demo-button [data-button-axis]');
  await groups.first().waitFor();
  const sections = await groups.evaluateAll((elements) =>
    elements.map((element) => ({
      axis: element.getAttribute('data-button-axis'),
      top: element.getBoundingClientRect().top,
      bottom: element.getBoundingClientRect().bottom,
      id: element.querySelector('h3')?.id,
    })),
  );
  assert.deepEqual(
    sections.map(({ axis }) => axis),
    ['variant', 'size', 'state', 'variant', 'size', 'state'],
    `${adapter}: both Button modes have variants, sizes, and states`,
  );
  for (const [index, section] of sections.entries()) {
    assert(section.id, `${adapter}: each Button group has a heading anchor`);
    const group = groups.nth(index);
    await checkExampleGroupFrame(group, `${adapter}: Button ${section.axis}`);
    assert.equal(await group.locator(':scope > legend > h3').count(), 1);
    if (index) assert(section.top >= sections[index - 1].bottom, `${adapter}: groups stack vertically`);
    const contents = page.getByRole('navigation', { name: 'On this page' });
    await contents.locator(`a[href$="#${section.id}"]`).waitFor();
  }
}

async function checkDedicatedSampleGroups(page, base, adapter) {
  for (const [route, names, sizes] of [
    ['components/input/', ['Password'], ['sm', 'md', 'lg']],
    ['components/checkbox/', ['Checked', 'Mixed'], ['sm', 'md', 'lg']],
    ['components/textarea/', ['Sizes'], ['sm', 'md', 'lg']],
    ['layouts/container/', ['Sizes'], ['md', 'lg', 'xl', '2xl']],
  ]) {
    await page.goto(url(base, route));
    const outline = page.getByRole('navigation', { name: 'On this page', exact: true });
    for (const name of names) {
      const title = page.getByRole('heading', { level: 3, name, exact: true });
      await title.waitFor();
      const group = page.getByRole('group', { name, exact: true });
      await checkExampleGroupFrame(group, `${adapter}: ${route} ${name}`);
      assert.equal(await group.locator(':scope > legend > h3').getAttribute('id'), await title.getAttribute('id'));
      assert.deepEqual(
        await group.locator('.showcase-api-label').allTextContents(),
        sizes,
        `${adapter}: ${route} ${name} puts sizes on the individual samples`,
      );
      const samples = group.locator('[data-showcase-example]');
      assert.equal(await samples.count(), sizes.length);
      if (route === 'components/input/' && page.viewportSize().width >= 1440) {
        const rows = await samples.evaluateAll(
          (examples) => new Set(examples.map((example) => example.offsetTop)).size,
        );
        assert.equal(rows, 1, `${adapter}: Password sizes stay comparable in one row on desktop`);
      }
      assert.equal(await outline.getByRole('link', { name, exact: true }).count(), 1);
    }
  }

  await page.goto(url(base, 'components/data-table/'));
  const tableTitles = page.locator('#demo-data-table legend.showcase-variant-title > h3');
  await tableTitles.first().waitFor();
  for (const title of await tableTitles.allTextContents()) {
    assert.doesNotMatch(title, /[=#·]|\b[a-z]+[A-Z]\w*/u, `${adapter}: Data Table uses readable group names`);
  }

  const address = url(base, 'components/input/#example-heading-input-enhanced--lg');
  await page.goto(address);
  const previousTarget = page.locator('#example-heading-input-enhanced--lg');
  await previousTarget.waitFor();
  assert.equal(await page.locator('#preview-input-enhanced--lg [data-showcase-example]').count(), 1);
}

async function checkNavigation(page, base, adapter, width) {
  if (width === 360) {
    for (const path of [
      'examples/',
      'docs/',
      'docs/getting-started/',
      'showcase-search.json',
      'codeblock/',
      'playground/',
    ]) {
      const response = await page.request.get(url(base, path));
      assert.equal(response.status(), 404, `${adapter}: ${path} was removed`);
    }
    for (const [section, target, heading] of [
      ['components/', 'core/', 'Core'],
      ['foundations/', 'colors/', 'Colors'],
      ['recipes/', 'recipes/code-block/', 'Code Block'],
    ]) {
      await page.goto(url(base, section), { waitUntil: 'domcontentloaded' });
      await page.waitForURL(url(base, target));
      await page.getByRole('heading', { level: 1, name: heading, exact: true }).waitFor();
    }
    await page.goto(url(base, 'components/button/'), { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { level: 1, name: 'Button', exact: true }).waitFor();
    await page.locator('#demo-button [data-showcase-example]').first().waitFor();
    const brand = page.locator('.showcase-header').getByRole('link', { name: 'CodeMonster UI', exact: true });
    const logo = brand.locator('img[alt=""]');
    const logoUrl = await logo.evaluate(async (image) => {
      await image.decode();
      return image.currentSrc;
    });
    const favicon = page.locator('head link[rel="icon"]');
    assert.equal(await favicon.evaluate((link) => link.href), logoUrl, `${adapter}: deep pages share the brand SVG`);
    const breadcrumb = page.getByRole('navigation', { name: 'Catalog breadcrumb', exact: true });
    const parents = breadcrumb.getByRole('link');
    assert.deepEqual(await parents.allTextContents(), ['Components', 'Actions and Links']);
    const current = breadcrumb.locator('[aria-current="page"]');
    assert.equal(await current.textContent(), 'Button');
    assert.equal(await current.evaluate((item) => item.tagName), 'SPAN');
    const group = breadcrumb.getByRole('link', { name: 'Actions and Links', exact: true });
    await group.press('Enter');
    await page.waitForURL(url(base, 'core/#actions'));
    await page.locator('#actions').waitFor();
    await page.goBack();
    await current.waitFor();

    await page.goto(url(base, 'layouts/'), { waitUntil: 'domcontentloaded' });
    const catalog = breadcrumb.getByRole('link', { name: 'Catalog', exact: true });
    await catalog.press('Enter');
    await page.waitForURL(url(base, 'core/'));
    await breadcrumb.getByText('Core', { exact: true }).waitFor();
  }
  if (width === 1440) {
    await checkDedicatedButtonGroups(page, base, adapter);
    await checkDedicatedSampleGroups(page, base, adapter);
  }
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { level: 2, name: 'Theme', exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const header = page.locator('.showcase-header');
  const banner = page.getByRole('banner').and(page.locator('header.cm-app-shell__header'));
  assert.equal(await banner.count(), 1, `${adapter}: showcase uses the public App Shell header`);
  assert.equal(await header.getByRole('button', { name: /search|^menu$/i, includeHidden: true }).count(), 0);
  await header.locator('.showcase-theme').waitFor();
  const headerLayout = await banner.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const parts = [...element.querySelectorAll('.showcase-brand, .showcase-theme')].map((item) =>
      item.getBoundingClientRect(),
    );
    const centers = parts.map(({ top, height }) => top + height / 2);
    return {
      count: parts.length,
      fit: parts.every(
        (part) =>
          part.left >= bounds.left &&
          part.right <= bounds.right &&
          part.top >= bounds.top &&
          part.bottom <= bounds.bottom,
      ),
      centerDelta: Math.max(...centers) - Math.min(...centers),
    };
  });
  assert.equal(headerLayout.count, 2, `${adapter}: brand and theme are inside the header`);
  assert.equal(await banner.locator('#showcase-navigation').count(), 0);
  assert.equal(await banner.evaluate((element) => getComputedStyle(element).position), 'sticky');
  assert(headerLayout.fit, `${adapter} ${width}: header controls fit`);
  if (width >= 768) {
    assert(headerLayout.centerDelta <= 1, `${adapter} ${width}: header controls share one row`);
  }
  const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
  const skipIsPainted = () =>
    skip.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return element.contains(
        document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2),
      );
    });
  assert.equal(await skipIsPainted(), false, `${adapter}: skip link has no visible strip at rest`);
  const tabKey = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tabKey);
  assert.equal(await skip.and(page.locator(':focus')).count(), 1);
  assert(await skipIsPainted(), `${adapter}: skip link appears on keyboard focus`);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'showcase-main');

  const sidebar = page.locator('.showcase-shell > .cm-app-shell__body > .cm-app-shell__sidebar');
  const navigation = sidebar.locator('#showcase-navigation');
  const disclosure = sidebar.locator('summary').filter({ hasText: 'Browse catalog' });
  async function openCatalog() {
    if ((await disclosure.isVisible()) && !(await navigation.isVisible())) await disclosure.click();
    await navigation.waitFor();
  }
  const sectionDisclosure = page.locator('.showcase-sections-disclosure > summary');
  const sections = page.getByRole('navigation', { name: 'On this page' });
  if (width === 1440) {
    const surfaces = await page.locator('.showcase-shell > .cm-app-shell__body').evaluate((body) => {
      const left = getComputedStyle(body.querySelector(':scope > .cm-app-shell__sidebar'));
      const right = getComputedStyle(body.querySelector(':scope > .cm-app-shell__aside'));
      return {
        left: left.backgroundColor,
        right: right.backgroundColor,
        canvas: getComputedStyle(body.parentElement).backgroundColor,
        leftDividerWidth: parseFloat(left.borderInlineEndWidth),
        leftDividerStyle: left.borderInlineEndStyle,
        rightDividerWidth: parseFloat(right.borderInlineStartWidth),
      };
    });
    assert.equal(surfaces.right, 'rgba(0, 0, 0, 0)', `${adapter}: the outline has a transparent surface`);
    assert.notEqual(surfaces.left, surfaces.canvas, `${adapter}: the catalog surface is distinct from the canvas`);
    assert(surfaces.leftDividerWidth > 0 && surfaces.leftDividerStyle === 'solid', `${adapter}: the catalog retains its divider`);
    assert.equal(surfaces.rightDividerWidth, 0, `${adapter}: the outline has no external divider`);
    const outlineList = sections.locator('.cm-table-of-contents__list').first();
    assert(
      await outlineList.evaluate((list) => {
        const style = getComputedStyle(list);
        return parseFloat(style.borderInlineStartWidth) > 0 && style.borderInlineStartStyle === 'solid';
      }),
      `${adapter}: the outline retains the internal vertical line`,
    );
  }
  if (await sectionDisclosure.isVisible()) {
    const outline = page.locator('.showcase-shell > .cm-app-shell__body > .cm-app-shell__aside');
    assert.equal(
      await outline.evaluate((element) => getComputedStyle(element).borderInlineStartWidth),
      '0px',
      `${adapter}: the compact outline uses only horizontal separators`,
    );
    assert(
      await sectionDisclosure.evaluate((summary) =>
        Boolean(
          summary.compareDocumentPosition(document.getElementById('showcase-main')) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ),
      `${adapter}: the compact section disclosure precedes main in keyboard order`,
    );
    await sectionDisclosure.focus();
    await page.keyboard.press('Enter');
    await sections.waitFor();
    await page.keyboard.press(tabKey);
    assert(
      await sections
        .getByRole('link')
        .first()
        .evaluate((link) => link === document.activeElement),
    );
  }
  const priorFragment = new URL(page.url()).hash;
  const actions = sections.getByRole('link', { name: 'Actions and Links', exact: true });
  await actions.click();
  await actions.and(page.locator('[aria-current="location"]')).waitFor();
  assert(
    await actions.evaluate((link) => {
      const marker = getComputedStyle(link, '::before');
      return (
        parseFloat(marker.borderInlineStartWidth) > 0 &&
        marker.borderInlineStartStyle === 'solid' &&
        marker.borderInlineStartColor === getComputedStyle(link).color
      );
    }),
    `${adapter}: the active outline item marks the internal line`,
  );
  assert.equal(new URL(page.url()).hash, '#actions');
  assert(
    await page
      .locator('#actions')
      .evaluate(
        (section) =>
          section.getBoundingClientRect().top >=
          document.querySelector('.showcase-header').getBoundingClientRect().bottom,
      ),
    `${adapter}: fragment is revealed below the sticky header`,
  );
  await page.goBack();
  assert.equal(new URL(page.url()).hash, priorFragment);
  await page.goForward();
  await actions.and(page.locator('[aria-current="location"]')).waitFor();
  assert.equal(new URL(page.url()).hash, '#actions');
  await page.evaluate(() => scrollTo(0, 0));

  await openCatalog();
  const links = navigation.getByRole('link');
  assert.equal(await navigation.count(), 1, `${adapter}: one catalog navigation landmark`);
  assert.equal(await navigation.locator('a.cm-nav-menu__item:visible').count(), await links.count());
  for (const group of ['Foundations', 'Components', 'Layouts', 'Recipes']) {
    assert(
      await navigation.getByText(group, { exact: true }).and(navigation.locator('.cm-nav-menu__group-label')).count(),
    );
  }

  await checkViewport(page, `${adapter} navigation ${width}`);

  const lastLinkClipped = await links.last().evaluate((link) => {
    return link.getBoundingClientRect().right > link.closest('nav').getBoundingClientRect().right + 1;
  });
  assert.equal(lastLinkClipped, false, `${adapter} ${width}: all routes fit at default text size`);
  const scale = await doubleTextSize(page, `${adapter} navigation`);
  await checkViewport(page, `${adapter} navigation at 200% text size`);
  const focusableItems = navigation.locator('.cm-nav-menu__item:visible');
  await focusableItems.first().focus();
  for (const item of (await focusableItems.all()).slice(1)) {
    await page.keyboard.press(tabKey);
    assert(await item.evaluate((target) => target === document.activeElement));
  }
  const lastLinkIsVisible = await links.last().evaluate((link) => {
    const linkBounds = link.getBoundingClientRect();
    const navBounds = link.closest('nav').getBoundingClientRect();
    return linkBounds.left >= navBounds.left - 1 && linkBounds.right <= navBounds.right + 1;
  });
  assert(lastLinkIsVisible, `${adapter}: keyboard focus scrolls the last link into view`);
  await scale.evaluate((style) => style.remove());
  await screenshot(page, `${adapter}--navigation--${width}--dark`);

  const colors = navigation.getByRole('link', { name: 'Colors', exact: true });
  if (width < 600) {
    await colors.tap();
  } else {
    await colors.focus();
    await page.keyboard.press('Enter');
  }
  await page.waitForURL(url(base, 'colors/'));
  await openCatalog();
  await colors.and(page.locator('[aria-current="page"]')).waitFor();
  await navigation.locator('a[href$="/core/"]').click();
  await page.getByRole('heading', { level: 2, name: 'Theme', exact: true }).waitFor();
  assert.equal(page.url(), url(base, 'core/'));
}

const contracts = fileURLToPath(new URL('../../contracts/', import.meta.url));
const { cases, errors: caseErrors } = collectComponentCases(contracts);
const manifests = collectComponentManifests(contracts);
const casesBySlug = Map.groupBy(cases, ({ componentSlug }) => componentSlug);
const prepared = new Map(
  manifests.map(({ slug, manifest }) => [
    slug,
    showcaseComponentCases(
      slug,
      casesBySlug.get(slug).map(({ data }) => data),
      manifest,
    ),
  ]),
);

function checkShowcaseSlotContent(content, caseId) {
  if (typeof content === 'string') {
    assert.doesNotMatch(
      content,
      /<(?:button|input|select|textarea|a|svg|dialog|details)\b/iu,
      `${caseId} must render controls and icons with library components`,
    );
  } else if (Array.isArray(content)) {
    for (const slot of content) checkShowcaseSlotContent(slot, caseId);
  } else {
    for (const slot of Object.values(content.slots ?? {})) checkShowcaseSlotContent(slot, caseId);
  }
}

function checkShowcaseContent() {
  assert.deepEqual(caseErrors, []);
  for (const examples of prepared.values()) {
    for (const { id, slots } of examples) {
      for (const content of Object.values(slots)) checkShowcaseSlotContent(content, id);
    }
  }
}

function checkMatrixCombinations() {
  for (const [slug, id] of [
    ['aside-area', 'aside-area-as-div'],
    ['grid', 'grid-default--element-section'],
    ['page-header', 'page-header-default--headingLevel-2'],
    ['radio', 'radio-required'],
    ['tooltip', 'tooltip-no-portal'],
  ]) {
    assert(!prepared.get(slug).some((example) => example.id === id), `${id} has no standalone preview`);
  }
  const independentStates = {
    input: 'disabled',
    textarea: 'invalid',
    radio: 'disabled',
    switch: 'disabled',
    'progress-bar': 'indeterminate',
  };
  for (const [slug, state] of Object.entries(independentStates)) {
    const matching = prepared.get(slug).filter(({ props }) => props[state] === true);
    assert.equal(matching.length, 1, `${slug}: show ${state} once`);
  }

  const interactingSizes = {
    input: 'input-enhanced',
    select: 'select-clearable',
    'date-picker': 'date-picker-clearable',
    checkbox: 'checkbox-indeterminate',
    switch: 'switch-custom-thumb',
  };
  for (const [slug, id] of Object.entries(interactingSizes)) {
    const sizes = prepared
      .get(slug)
      .filter((example) => example.id === id || example.id.startsWith(`${id}--`))
      .map(({ props }) => props.size ?? 'md')
      .sort();
    assert.deepEqual(sizes, ['lg', 'md', 'sm'], `${id}: size changes a control or indicator`);
  }
}

async function checkTypographyExamples(page, base, adapter) {
  await page.goto(url(base, 'foundations/typography/'));
  const groups = page.locator('#typography .showcase-typography > fieldset');
  const titles = ['Headings and sizes', 'Font families', 'Font weights', 'Line heights', 'Text roles', 'Native HTML'];
  await groups.first().waitFor();
  assert.deepEqual(await groups.locator(':scope > legend:first-child > h3').allTextContents(), titles);
  for (const [index, group] of (await groups.all()).entries()) {
    await checkExampleGroupFrame(group, `${adapter}: Typography ${titles[index]}`);
  }
  await page.evaluate(() => document.fonts.ready);
  const offsets = await groups
    .locator(':is(.showcase-typography-row, .showcase-typography-native) > *')
    .evaluateAll((samples) =>
      samples.map((sample) => {
        const reference = sample.closest('fieldset').getBoundingClientRect();
        const box = sample.getBoundingClientRect();
        return box.left + box.width / 2 - reference.left - reference.width / 2;
      }),
    );
  assert.equal(offsets.length, 45, `${adapter}: Typography labels and specimens are shown`);
  assert(
    offsets.every((offset) => Math.abs(offset) < 1),
    `${adapter}: Typography specimens are centered in their frames`,
  );
  await checkViewport(page, `${adapter}: Typography`);
}

async function checkEnlargedTextReflow(page, base, adapter) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url(base, 'core/'), { waitUntil: 'domcontentloaded' });
  const headings = page.locator('#demo-link .showcase-variant > legend > h4');
  await headings.last().waitFor();
  assert.equal(await headings.count(), 5, `${adapter}: Core Link headings at the reflow width`);
  await doubleTextSize(page, `${adapter}: Showcase examples`);
  await page.evaluate(() => document.fonts.ready);
  const overflowing = await headings.evaluateAll((items) =>
    items
      .filter((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        const text = range.getBoundingClientRect();
        const frame = heading.closest('fieldset').getBoundingClientRect();
        return text.left < frame.left - 1 || text.right > frame.right + 1;
      })
      .map((heading) => heading.textContent),
  );
  assert.deepEqual(overflowing, [], `${adapter}: Core Link legends fit at 200% text size`);

  const typography = await page
    .locator('#typography :is(.showcase-typography-row, .showcase-typography-native) > *')
    .evaluateAll((samples) =>
      samples.map((sample) => {
        const range = document.createRange();
        range.selectNodeContents(sample);
        const frame = sample.closest('fieldset').getBoundingClientRect();
        const box = sample.getBoundingClientRect();
        const text = range.getBoundingClientRect();
        return Math.min(box.left, text.left) >= frame.left - 1 && Math.max(box.right, text.right) <= frame.right + 1;
      }),
    );
  assert.equal(typography.length, 45, `${adapter}: enlarged Typography labels and specimens are shown`);
  assert(typography.every(Boolean), `${adapter}: Typography specimens fit in their frames at 200% text size`);

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [slug, expected] of [
    ['button', ['secondary']],
    ['icon-button', ['secondary', 'contrast', 'disabled']],
  ]) {
    const mode = slug === 'button' ? 'text' : 'icon-only';
    const frames = page.locator(`#demo-button [data-button-mode="${mode}"][data-button-axis]`);
    const captions = frames.locator('legend > h4, .showcase-api-label');
    await captions.first().waitFor();
    const captionTexts = await captions.allTextContents();
    for (const text of expected) {
      assert(captionTexts.includes(text), `${adapter}: Core ${slug} renders "${text}"`);
    }
    const overflowingCaptions = await captions.evaluateAll((items) =>
      items
        .filter((caption) => {
          const range = document.createRange();
          range.selectNodeContents(caption);
          const text = range.getBoundingClientRect();
          const frame = caption.closest('fieldset').getBoundingClientRect();
          return text.left < frame.left - 1 || text.right > frame.right + 1;
        })
        .map((caption) => caption.textContent),
    );
    assert.deepEqual(overflowingCaptions, [], `${adapter}: Core ${slug} captions and legends fit at 200% text size`);
  }
}

async function checkInlineExamples(page, base, adapter) {
  const layoutSlugs = showcaseGroups.find(({ id }) => id === 'layouts').components;
  const shellSlugs = layoutExamples.map(({ slug }) => slug);
  const untitledIds = [...prepared.values()]
    .flat()
    .filter(({ label }) => label === '')
    .map(({ id }) => `preview-${id}`);
  const groups = {
    'core/': showcaseGroups
      .filter(({ id }) => id !== 'layouts' && id !== 'icons')
      .flatMap(({ id, components }) => (id === 'modals' ? [...components, 'confirm-dialog'] : components)),
    'layouts/': [...shellSlugs, ...layoutSlugs.filter((slug) => !shellSlugs.includes(slug))],
    'icons/': [],
    'colors/': [],
  };
  for (const [route, slugs] of Object.entries(groups)) {
    await page.goto(url(base, route), { waitUntil: 'domcontentloaded' });
    await page
      .locator('#showcase-main .cm-page-header.showcase-page-heading')
      .getByRole('heading', { level: 1 })
      .waitFor();
    assert.equal(
      await page.locator('#showcase-main details:not([data-showcase-example] details)').count(),
      0,
      `${adapter}: catalog has no collapsible wrappers on ${route}`,
    );
    const main = page.locator('#showcase-main');
    const pageDivider = main.locator('.showcase-page-divider');
    assert.equal(await pageDivider.count(), 1, `${adapter}: one page divider on ${route}`);
    assert.equal(
      await main.locator('.showcase-page-heading + .showcase-page-divider[aria-hidden="true"]').count(),
      1,
      `${adapter}: the page divider belongs to the heading on ${route}`,
    );
    assert(await pageDivider.isVisible(), `${adapter}: the page divider is visible on ${route}`);
    if (route === 'core/' && page.viewportSize().width >= 1440) {
      const passwordGroup = main.locator('[data-showcase-size-group="input-enhanced"]');
      await checkExampleGroupFrame(passwordGroup, `${adapter}: Input sizes in Core`);
      const fillsRow = await passwordGroup.evaluate((group) => {
        const grid = group.closest('.showcase-variants');
        return Math.abs(group.getBoundingClientRect().width - grid.getBoundingClientRect().width) <= 1;
      });
      assert(fillsRow, `${adapter}: the Input size group has room for side-by-side comparison in Core`);

      await page.evaluate(() => document.fonts.ready);
      for (const [id, specimen] of [
        ['progress-spinner-default', '.cm-progress-spinner'],
        ['avatar-label', '.cm-avatar'],
      ]) {
        const samples = await main.locator(`[data-showcase-size-group="${id}"] .showcase-api-label`).evaluateAll(
          (labels, selector) =>
            labels.map((label) => {
              const range = document.createRange();
              range.selectNodeContents(label);
              const text = range.getBoundingClientRect();
              const sample = label.closest('[role="group"]').querySelector(selector).getBoundingClientRect();
              return {
                labelTop: text.top,
                specimenCenter: sample.top + sample.height / 2,
                offset: text.left + text.width / 2 - sample.left - sample.width / 2,
              };
            }),
          specimen,
        );
        assert.equal(samples.length, 3, `${adapter}: ${id} shows all three sizes`);
        assert(
          samples.every(
            ({ labelTop, specimenCenter, offset }) =>
              Math.abs(labelTop - samples[0].labelTop) < 1 &&
              Math.abs(specimenCenter - samples[0].specimenCenter) < 1 &&
              Math.abs(offset) < 1,
          ),
          `${adapter}: ${id} size labels share a row and are centered over their specimens`,
        );
      }
    }
    assert.equal(
      await main
        .locator(
          '[data-showcase-canonical], [data-showcase-contract-frame], [data-showcase-recipe-sources], a[href*="recipe-source/"]',
        )
        .count(),
      0,
      `${adapter}: verification examples and source links stay out of the catalog on ${route}`,
    );
    if (route === 'layouts/') {
      assert.equal(await main.getByText('Component example', { exact: true }).count(), 0);
      for (const { slug, title } of layoutExamples) {
        const frame = page.locator(`#demo-${slug} iframe`);
        assert.equal(await frame.count(), 1, `${adapter}: one preview for ${title}`);
        assert.equal(await frame.getAttribute('title'), `${title} preview`);
      }
    }
    const sections = page.locator('[data-showcase-component]:visible');
    const visibleSlugs = await sections.evaluateAll((items) =>
      items.map((section) => section.dataset.showcaseComponent),
    );
    assert.deepEqual(visibleSlugs, slugs, `${adapter}: ordered component sections on ${route}`);
    const ungrouped = await page
      .locator('[data-showcase-component]')
      .evaluateAll((panels) => panels.filter((panel) => !panel.closest('section.showcase-group')).map(({ id }) => id));
    assert.deepEqual(ungrouped, [], `${adapter}: component examples belong to a group surface on ${route}`);
    if (route === 'core/' || route === 'layouts/') {
      const groupSpacing = await main.locator('section.showcase-group').evaluateAll((groups) =>
        groups.every((group, index) => {
          const marker = group.querySelector(':scope > .showcase-group-divider[aria-hidden="true"]');
          const title = group.querySelector(':scope > .showcase-group-label');
          const specimen = group.querySelector('.showcase-component-title, .showcase-variant-title');
          return (
            (index === 0 ? marker === null : marker?.getBoundingClientRect().height > 0) &&
            title &&
            specimen &&
            parseFloat(getComputedStyle(title).fontSize) > parseFloat(getComputedStyle(specimen).fontSize)
          );
        }),
      );
      assert(groupSpacing, `${adapter}: category titles and dividers distinguish groups on ${route}`);
    }

    const wrapped = await page.locator('.showcase-group .showcase-variants > *').evaluateAll(
      (variants, untitled) =>
        variants
          .filter((entry) => {
            const legend = entry.querySelector(':scope > legend.showcase-variant-title');
            const { borderTopStyle, borderTopWidth } = getComputedStyle(entry);
            return (
              !entry.matches('.cm-stack.showcase-variant') ||
              borderTopStyle !== 'solid' ||
              parseFloat(borderTopWidth) === 0 ||
              [...entry.querySelectorAll('.showcase-framed-tabs > .cm-tabs')].some(
                (tabs) => parseFloat(getComputedStyle(tabs).borderTopWidth) !== 0,
              ) ||
              (untitled.includes(entry.id)
                ? entry.localName !== 'div' || legend !== null
                : entry.localName !== 'fieldset' || entry.firstElementChild !== legend || !legend?.textContent?.trim())
            );
          })
          .map(({ id }) => id),
      untitledIds,
    );
    assert.deepEqual(wrapped, [], `${adapter}: inline variants use frames and respect configured titles on ${route}`);

    const wide =
      route === 'layouts/' ? layoutSlugs.filter((slug) => slug !== 'inline') : ['form-layout', 'page-header', 'tabs'];
    const narrowCards = await sections.evaluateAll(
      (panels, names) =>
        panels.flatMap((panel) => {
          const grid = panel.querySelector('.showcase-variants');
          const fullWidthSection = names.includes(panel.dataset.showcaseComponent);
          return [...(grid?.children ?? [])]
            .filter(
              (card) =>
                (fullWidthSection || card.matches('#preview-data-table-pinned, #preview-data-table-resizable')) &&
                Math.abs(card.getBoundingClientRect().width - grid.getBoundingClientRect().width) > 1,
            )
            .map(({ id }) => id);
        }),
      wide,
    );
    assert.deepEqual(narrowCards, [], `${adapter}: wide examples take a full row on ${route}`);
    if (route === 'layouts/') {
      const containerGeometry = (id) =>
        exampleDemo(page, id)
          .locator('.cm-container')
          .evaluate((container) => {
            const { x, width, right } = container.getBoundingClientRect();
            const frame = container.parentElement.getBoundingClientRect();
            return {
              width,
              available: frame.width,
              start: x - frame.x,
              end: frame.right - right,
              maximum: getComputedStyle(container).maxInlineSize,
            };
          });
      const centered = await containerGeometry('container-default');
      assert(
        centered.width <= centered.available && centered.maximum !== 'none',
        `${adapter}: Container uses its public width constraint`,
      );
      assert(Math.abs(centered.start - centered.end) < 1, `${adapter}: Container is centered`);
      const xl = await containerGeometry('container-default--size-xl');
      const xxl = await containerGeometry('container-default--size-2xl');
      assert(parseFloat(xl.maximum) < parseFloat(xxl.maximum), `${adapter}: xl and 2xl use distinct max widths`);
      const fluid = await containerGeometry('container-fluid');
      assert.equal(fluid.width, fluid.available, `${adapter}: Fluid Container fills the available width`);
      assert.equal(fluid.maximum, 'none', `${adapter}: Fluid Container removes its maximum width`);
      await page.evaluate(() => document.fonts.ready);
      const sizeCaptionOffsets = await main
        .locator('[data-showcase-size-group="container-default"] .showcase-api-label')
        .evaluateAll((labels) =>
          labels.map((label) => {
            const range = document.createRange();
            range.selectNodeContents(label);
            const text = range.getBoundingClientRect();
            const frame = label.closest('[role="group"]').querySelector('.cm-container').getBoundingClientRect();
            return text.left + text.width / 2 - frame.left - frame.width / 2;
          }),
        );
      assert.equal(sizeCaptionOffsets.length, 4, `${adapter}: Container shows the four labeled sizes`);
      assert(
        sizeCaptionOffsets.every((offset) => Math.abs(offset) < 1),
        `${adapter}: Container size labels are centered over their specimens`,
      );

      const buttonRows = async (id) => {
        const tops = await exampleDemo(page, id)
          .getByRole('button')
          .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
        return new Set(tops).size;
      };
      assert((await buttonRows('inline-default')) > 1, `${adapter}: Inline wraps at the constrained width`);
      assert.equal(
        await exampleDemo(page, 'inline-nowrap')
          .locator('.cm-inline')
          .evaluate((inline) => getComputedStyle(inline).flexWrap),
        'nowrap',
        `${adapter}: Inline disables wrapping`,
      );
      assert.equal(await buttonRows('inline-nowrap'), 1, `${adapter}: Inline preserves one row with wrap disabled`);
      const grid = await exampleDemo(page, 'grid-default')
        .locator('.cm-grid')
        .evaluate((grid) => {
          const items = [...grid.children];
          const positions = items.map((item) => item.getBoundingClientRect());
          return {
            items: items.length,
            rows: new Set(positions.map(({ top }) => top)).size,
            fits: positions.every(({ right }) => right <= grid.getBoundingClientRect().right + 1),
          };
        });
      assert.equal(grid.items, 4, `${adapter}: Grid shows four panels`);
      assert(grid.fits, `${adapter}: Grid fits its panels inside the preview`);
      assert(page.viewportSize().width < 400 ? grid.rows === 4 : grid.rows < 4, `${adapter}: Grid reflows its panels`);

      const stack = exampleDemo(page, 'stack-article').locator('article.cm-stack');
      await stack.waitFor();
      assert.equal(
        await stack.locator(':scope > .cm-section--surface').count(),
        3,
        `${adapter}: Stack composes surfaces`,
      );
    }
    if (route === 'core/') {
      const links = page.locator('#demo-link .showcase-variant .cm-link');
      const tops = await links.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
      assert.equal(tops.length, 5);
      if (page.viewportSize().width < 400)
        assert(tops.at(-1) > tops[0], `${adapter}: Link examples wrap in the narrow preview`);

      await page.evaluate(() => document.fonts.ready);
      const headings = page.locator('#demo-link .showcase-variant > legend > h4');
      assert.equal(await headings.count(), tops.length, `${adapter}: each Link example has a heading`);
      const unfitHeadings = await headings.evaluateAll((items) =>
        items
          .filter((heading) => {
            const range = document.createRange();
            range.selectNodeContents(heading);
            const text = range.getBoundingClientRect();
            const frame = heading.closest('fieldset').getBoundingClientRect();
            return range.getClientRects().length !== 1 || text.left < frame.left || text.right > frame.right;
          })
          .map((heading) => heading.textContent),
      );
      assert.deepEqual(unfitHeadings, [], `${adapter}: Link example headings fit on one line at default text size`);
    }
    for (const slug of slugs) {
      if (!prepared.has(slug) || slug === 'icon') continue; // Composed examples have dedicated checks.
      const previews = await page
        .locator(`[data-showcase-component="${slug}"] .showcase-demo:visible`)
        .evaluateAll((demos) =>
          demos.filter((demo) => demo.firstElementChild).map((demo) => [demo.dataset.showcaseExample, demo.innerHTML]),
        );
      assert.deepEqual(
        previews.map(([id]) => id),
        showcasePanelExamples(slug, (component) => prepared.get(component)).map(({ id }) => id),
        `${adapter}: ordered examples for ${slug}`,
      );
      const distinct = new Map();
      for (const [id, html] of previews) {
        const markup = html.replaceAll(`${showcaseExamplePrefix(id)}-`, 'example-');
        const key = JSON.stringify(normalizeSignificantDom(markup, { normalizeGeneratedIds: true }));
        assert(!distinct.has(key), `${adapter}: ${id} duplicates ${distinct.get(key)}`);
        distinct.set(key, id);
      }
    }
    assert.equal(
      await sections.locator('.showcase-variants iframe').count(),
      0,
      `${adapter}: inline examples on ${route}`,
    );
    const duplicateIds = await sections
      .locator('.showcase-demo [id]')
      .evaluateAll((items) =>
        items.filter(({ id }) => document.querySelectorAll(`#${CSS.escape(id)}`).length > 1).map(({ id }) => id),
      );
    assert.deepEqual(duplicateIds, [], `${adapter}: example identifiers are unique on ${route}`);
    if (route === 'icons/') {
      for (const name of ['System', 'Brands']) {
        await page.locator('#icon-catalog').getByRole('heading', { name, exact: true }).waitFor();
      }
    }
  }
  await page.goto(url(base, 'core/'), { waitUntil: 'domcontentloaded' });
  const widths = [];
  for (const size of ['sm', 'md', 'lg']) {
    const demo = exampleDemo(page, size === 'md' ? 'dialog-default' : 'dialog-default--size-' + size);
    await demo.locator('[data-showcase-open].cm-button--secondary').press('Enter');
    const modal = demo.locator(`dialog.cm-dialog--${size}:modal`);
    await modal.waitFor();
    widths.push(await modal.evaluate((element) => element.offsetWidth));
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
  }
  if (page.viewportSize().width >= 1440) {
    assert(widths[0] < widths[1] && widths[1] < widths[2], `${adapter}: dialog widths are distinguishable`);
  }
  const dialogDemo = exampleDemo(page, 'dialog-default');
  const dialogLauncher = dialogDemo.getByRole('button', { name: 'md (Dialog)', exact: true });
  const dialogModal = dialogDemo.locator('dialog:modal');
  await dialogLauncher.click();
  await dialogModal.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogModal.waitFor({ state: 'hidden' });
  assert(
    await dialogLauncher.evaluate((button) => document.activeElement === button),
    `${adapter}: Dialog returns focus to the pointer-activated launcher`,
  );
  for (const [id, selector] of [
    ['data-table-default--loadingVariant-mask', '.cm-data-table__loading-mask svg'],
    ['data-table-default--loadingVariant-skeleton', 'tbody[aria-busy] .cm-data-table__skeleton'],
  ]) {
    await exampleDemo(page, id).locator(selector).first().waitFor();
  }
}

async function checkConfirmDialogExamples(page, base, adapter) {
  await page.goto(url(base, 'core/'));
  const dialog = page.locator('.cm-confirm-dialog:modal');
  const result = page.locator('#demo-confirm-dialog [data-confirm-result]');
  await result.waitFor({ state: 'attached' });
  assert.equal(await result.textContent(), '');
  const launchers = page.locator('#demo-confirm-dialog .showcase-demo > .cm-button--secondary');
  assert.deepEqual(
    (await launchers.allTextContents()).map((label) => label.trim()),
    ['sm', 'md', 'lg', 'Custom confirm', 'Disabled confirm', 'Loading', 'Stay open', 'Custom footer'],
  );
  const open = async (id) => {
    const example = exampleDemo(page, `confirm-dialog-${id}`);
    const launcher = example.getByRole('button').and(example.locator('.cm-button--secondary'));
    await launcher.press('Enter');
    await dialog.waitFor();
    return launcher;
  };
  const cancel = async () => {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  };
  const focus = async (locator) => locator.evaluate((element) => element === document.activeElement);

  const defaults = await open('default');
  assert(await focus(dialog.getByRole('button', { name: 'Cancel', exact: true })));
  assert(await dialog.locator('.cm-button--danger').isVisible());
  if (adapter === 'vue') assert(await dialog.evaluate((element) => element.parentElement === document.body));
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await result.getByText('sm · Confirmed', { exact: true }).waitFor();
  assert(await focus(defaults));

  await open('labels');
  assert.equal(await result.textContent(), 'sm · Confirmed');
  await dialog.getByRole('heading', { name: 'Archive project?' }).waitFor();
  await dialog.getByText('The project will move to the archive.').waitFor();
  const archive = dialog.getByRole('button', { name: 'Archive', exact: true });
  assert(await focus(archive));
  assert(await archive.evaluate((button) => button.classList.contains('cm-button--primary')));
  assert.equal(await dialog.evaluate((element) => element.classList.contains('cm-dialog--dividers')), false);
  await dialog.getByRole('button', { name: 'Keep project' }).click();
  await result.getByText('Custom confirm · Cancelled', { exact: true }).waitFor();
  for (const [id, size] of [
    ['default', 'sm'],
    ['medium', 'md'],
    ['large', 'lg'],
  ]) {
    await open(id);
    assert(await dialog.evaluate((element, size) => element.classList.contains(`cm-dialog--${size}`), size));
    await cancel();
  }
  await open('disabled');
  assert(await focus(dialog.locator('.cm-dialog__surface')));
  assert(await dialog.getByRole('button', { name: 'Confirm' }).isDisabled());
  await cancel();
  await open('loading');
  await page.keyboard.press('Escape');
  assert(await dialog.isVisible());
  assert(await dialog.getByRole('button', { name: 'Confirm' }).isDisabled());
  assert(await dialog.getByRole('button', { name: 'Cancel' }).isDisabled());
  await dialog.getByRole('button', { name: 'Finish loading' }).click();
  assert(await focus(dialog.getByRole('button', { name: 'Cancel' })));
  await cancel();

  await open('loading');
  assert.equal(await dialog.getByRole('button', { name: 'Confirm' }).getAttribute('aria-busy'), 'true');
  await page.mouse.click(2, 2);
  assert(await dialog.isVisible());
  await dialog.getByRole('button', { name: 'Finish loading' }).click();
  await page.mouse.click(2, 2);
  await result.getByText('Loading · Cancelled', { exact: true }).waitFor();

  await open('keep-open');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  assert.equal(await result.textContent(), 'Stay open · Confirmed');
  assert(await dialog.isVisible());
  await cancel();
  await result.getByText('Stay open · Cancelled', { exact: true }).waitFor();

  await open('footer');
  await dialog.getByRole('button', { name: 'Apply change' }).click();
  await result.getByText('Custom footer · Confirmed', { exact: true }).waitFor();
  await open('footer');
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await result.getByText('Custom footer · Cancelled', { exact: true }).waitFor();
  assert.equal(await result.getAttribute('role'), 'status');
  assert.equal(await result.locator('[data-confirm-message]').count(), 1);

  const viewport = page.viewportSize();
  const html = page.locator('html');
  await page.setViewportSize({ ...viewport, width: 320 });
  await html.evaluate((root) => root.style.setProperty('font-size', '200%'));
  try {
    const withinViewport = (element) => {
      const { clientWidth, scrollWidth } = document.documentElement;
      const { left, right } = element.getBoundingClientRect();
      return (
        scrollWidth === clientWidth && left >= 0 && right <= clientWidth && element.scrollWidth <= element.clientWidth
      );
    };
    for (const [text, finish] of [
      ['Custom confirm · Cancelled', cancel],
      ['Custom confirm · Confirmed', () => dialog.getByRole('button', { name: 'Archive', exact: true }).press('Enter')],
    ]) {
      await open('labels');
      await finish();
      const message = result.getByText(text, { exact: true });
      await message.waitFor();
      assert(await message.evaluate(withinViewport), `${adapter}: ${text} fits at 320 px and 200% text size`);
    }
  } finally {
    await html.evaluate((root) => root.style.removeProperty('font-size'));
    await page.setViewportSize(viewport);
  }

  const exampleIds = () =>
    page
      .locator('#demo-confirm-dialog [data-showcase-example]')
      .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-showcase-example')).sort());
  const overviewIds = await exampleIds();
  await page.goto(url(base, 'components/confirm-dialog/'));
  await page.locator('#demo-confirm-dialog [data-showcase-example]').first().waitFor();
  assert.deepEqual(await exampleIds(), overviewIds, `${adapter}: dedicated groups keep every Confirm Dialog example`);
  for (const [label, count] of [
    ['Sizes', 3],
    ['States', 2],
    ['Customization', 2],
  ]) {
    const group = page.getByRole('group', { name: label, exact: true });
    await checkExampleGroupFrame(group, `${adapter}: Confirm Dialog ${label}`);
    assert.equal(await group.locator(':scope > legend > h3').count(), 1);
    assert.equal(await group.locator('[data-showcase-example]').count(), count);
  }
}

async function checkColors(page, adapter) {
  for (const family of families.keys()) {
    const title = family[0].toUpperCase() + family.slice(1);
    const group = page.getByRole('group', { name: title, exact: true });
    await checkExampleGroupFrame(group, `${adapter}: ${title} palette`);
    assert.equal(await group.locator(':scope > legend > h3').getAttribute('id'), `palette-${family}`);
  }
  const palette = await page.locator('[data-palette-token]').evaluateAll((swatches) =>
    swatches.map((swatch) => {
      const token = swatch.dataset.paletteToken;
      const actual = swatch.querySelector('.color-system__primitive-color rect');
      if (!actual) return [token, null, null];
      const probe = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      probe.style.fill = `var(${token})`;
      actual.parentElement.append(probe);
      const row = [token, getComputedStyle(actual).fill, getComputedStyle(probe).fill];
      probe.remove();
      return row;
    }),
  );
  const names = [...families.values()].flat().map(({ variable }) => variable);
  assert.deepEqual(
    palette.map(([token]) => token),
    names,
    `${adapter}: public token inventory`,
  );
  for (const [token, actual, expected] of palette) {
    assert(actual, `${adapter}: ${token} contains a painted swatch`);
    assert.equal(actual, expected, `${adapter}: ${token} painted fill`);
  }

  const themes = page.locator('.color-system__theme');
  const canvases = await themes.evaluateAll((samples) =>
    samples.map((sample) => {
      const frame = getComputedStyle(sample.parentElement);
      return {
        color: getComputedStyle(sample).backgroundColor,
        borderStyle: frame.borderTopStyle,
        borderWidth: parseFloat(frame.borderTopWidth),
      };
    }),
  );
  assert.equal(
    new Set(canvases.map(({ color }) => color)).size,
    2,
    `${adapter}: light and dark use different canvas colors`,
  );
  assert(
    canvases.every(({ borderStyle, borderWidth }) => borderStyle === 'solid' && borderWidth > 0),
    `${adapter}: a solid perimeter separates both Theme Preview canvases`,
  );
  for (const theme of await themes.all()) {
    const link = theme.getByRole('link', { name: 'View ratios', exact: true });
    assert(
      await link.evaluate((node) => node.href === new URL('#contrast-matrix', location.href).href),
      `${adapter}: View ratios links to the contrast heading on the current page`,
    );
    const selected = await theme
      .locator('.color-system__selected rect')
      .evaluateAll((samples) => samples.map((sample) => getComputedStyle(sample).fill));
    assert.equal(new Set(selected).size, 3, `${adapter}: selected states use distinct fills`);
  }

  const ratios = page.locator('[data-contrast-foreground]');
  await ratios.first().filter({ hasText: /:1$/u }).waitFor();
  assert.equal(await ratios.count(), 22);
  assert((await ratios.allTextContents()).every((ratio) => /^\d+\.\d{2}:1$/u.test(ratio)));
}

async function captureShowcaseContent(root) {
  return root.evaluate(async (element) => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const visible = (item) =>
      item.getClientRects().length > 0 &&
      getComputedStyle(item).visibility !== 'hidden' &&
      !item.closest('[aria-hidden="true"]');
    const text = (value) => value.replace(/\s+/gu, ' ').trim();
    return {
      headings: [...element.querySelectorAll('h1, h2, h3, h4')].filter(visible).map((item) => text(item.innerText)),
      examples: [...element.querySelectorAll('[data-showcase-example]')].map((item) => item.dataset.showcaseExample),
      icons: [...element.querySelectorAll('[data-icon-group] [data-icon-name]')].map((item) => item.dataset.iconName),
      text: text(element.innerText),
      controls: [...element.querySelectorAll('button, input, textarea, select, a[href]')]
        .filter(visible)
        .map((item) => [
          item.tagName,
          text(item.getAttribute('aria-label') ?? item.innerText),
          item.value ?? null,
          item.disabled ?? null,
          item.checked ?? null,
          item.indeterminate ?? null,
          ...['aria-expanded', 'aria-current', 'aria-selected', 'aria-pressed', 'aria-invalid', 'aria-busy'].map(
            (attribute) => item.getAttribute(attribute),
          ),
        ]),
    };
  });
}

async function checkPageParity() {
  for (const [width, theme] of [
    [360, 'dark'],
    [1440, 'light'],
  ]) {
    const [vue, vanilla] = await Promise.all(
      Object.values(adapters).map(() =>
        browser.newPage({
          viewport: { width, height: viewports.get(width) },
          colorScheme: theme,
          reducedMotion: 'reduce',
        }),
      ),
    );
    try {
      for (const [name, path, ready] of routes.filter(([name]) => name !== 'core-alias')) {
        await Promise.all(
          [
            [vue, adapters.vue],
            [vanilla, adapters.vanilla],
          ].map(async ([page, base]) => {
            await page.goto(url(base, path));
            await page.locator(ready).first().waitFor();
            // Vanilla reveals the theme control after starting its component controllers.
            await page.locator('.showcase-theme').waitFor({ state: 'visible' });
            if (name === 'colors')
              await page.locator('[data-contrast-foreground]').first().filter({ hasText: /:1$/u }).waitFor();
          }),
        );
        if (name === 'layouts') {
          for (const { slug } of layoutExamples) {
            const capture = async (page) => {
              const frame = page.locator(`#demo-${slug} iframe.layout-preview__frame`);
              await frame.scrollIntoViewIfNeeded();
              await frame.and(page.locator('[data-preview-ready]')).waitFor({ state: 'visible' });
              const preview = frame.contentFrame();
              await preview.locator(`.cm-${slug}`).first().waitFor();
              const content = await captureShowcaseContent(preview.locator('body'));
              assert(content.text.length > 0, `${slug}: ready preview exposes text at ${width} px in ${theme}`);
              return content;
            };
            assert.deepEqual(await capture(vue), await capture(vanilla), `${slug}: matching preview at ${width} px`);
          }
        }
        assert.deepEqual(
          await captureShowcaseContent(vue.locator('#showcase-main')),
          await captureShowcaseContent(vanilla.locator('#showcase-main')),
          `${name}: matching content and initial controls at ${width} px in ${theme}`,
        );
      }
    } finally {
      await Promise.all([vue.close(), vanilla.close()]);
    }
  }
  console.log('Four showcase pages and seven Layouts previews match at 360 and 1440 px.');
}

async function checkAdapter([adapter, base]) {
  for (const [width, height] of viewports) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: 'reduce',
        hasTouch: width < 600,
      });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('requestfailed', (request) => {
        const reason = request.failure()?.errorText;
        if (reason === 'net::ERR_INSUFFICIENT_RESOURCES') errors.push(`${reason} ${request.url()}`);
      });
      page.on('response', (response) => {
        if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
      });
      page.setDefaultTimeout(10000);
      page.setDefaultNavigationTimeout(30000);
      try {
        await page.addInitScript((mode) => {
          if (window === window.top && !localStorage.getItem('cm-showcase-theme'))
            localStorage.setItem('cm-showcase-theme', mode);
        }, theme);
        for (const [name, path, ready] of routes) {
          await page.goto(url(base, path), { waitUntil: 'domcontentloaded' });
          await page.locator(ready).first().waitFor();
          await page
            .locator(`html[data-cm-theme="${theme}"]`)
            .waitFor({ state: 'attached' })
            .catch((cause) => {
              throw new Error(`${adapter} ${name} ${width} ${theme}: did not initialize theme (${errors.join(', ')})`, {
                cause,
              });
            });
          if (name === 'core' || name === 'core-alias') {
            assert.equal(await page.locator('main .showcase-intro, #component-catalog, #showcase-projects').count(), 0);
            await page.getByRole('heading', { level: 1, name: 'Core', exact: true }).waitFor({ state: 'attached' });
            assert.equal(await page.getByRole('heading', { name: 'Component states', exact: true }).count(), 0);
            await page.getByRole('heading', { level: 2, name: 'Theme', exact: true }).waitFor();
          }
          const breadcrumb = page.getByRole('navigation', { name: 'Catalog breadcrumb', exact: true });
          assert.equal(await breadcrumb.count(), 1, `${adapter} ${name}: one breadcrumb trail`);
          const title = await page.locator('.showcase-page-heading h1').textContent();
          assert.deepEqual(await breadcrumb.locator('[aria-current="page"]').allTextContents(), [title]);
          if (name === 'core' || name === 'core-alias' || name === 'layouts') {
            const labels = breadcrumb.locator('.cm-breadcrumbs__item > :first-child');
            assert.deepEqual(await labels.allTextContents(), ['Catalog', title]);
            assert.equal(await breadcrumb.getByRole('link').count(), name === 'layouts' ? 1 : 0);
          }
          await checkViewport(page, `${adapter} ${name} ${width} ${theme}`);
          if (name === 'colors' || name === 'icons')
            await checkShowcaseSidebar(page, `${adapter} ${name} ${width} ${theme}`);
          if (width === 320 && theme === 'dark') await checkPublicShowcaseStyles(page, `${adapter} ${name}`);
          visited++;
          const file = `${name}--${width}--${theme}`;
          if (output && representative.has(file)) {
            if (name === 'layouts') await page.locator('#demo-admin-shell iframe[data-preview-ready]').waitFor();
            await screenshot(page, `${adapter}--${file}`);
          }
          if (
            (name === 'core' || name === 'layouts' || name === 'colors') &&
            ((width === 360 && theme === 'dark') || (width === 1440 && theme === 'light'))
          ) {
            if (name === 'colors') await checkColors(page, adapter);
            await checkAccessibility(page, `${adapter} ${file}`);
          }
          if (width <= 360 && theme === 'dark') {
            const scale = await doubleTextSize(page, `${adapter} ${name}`);
            await checkViewport(page, `${adapter} ${name} at 200% text size`);
            await scale.evaluate((style) => style.remove());
          }
        }
        if ((width === 320 && theme === 'dark') || (width === 1440 && theme === 'light')) {
          await page.goto(url(base, 'core/'));
          await page.locator('#demo-button').waitFor();
          await checkButtonVariants(page, adapter);
        }
        if (width === 360 && theme === 'dark') {
          await checkDatePickerContrast(page, base, adapter);
        }
        if ((width === 360 && theme === 'dark') || (width === 1440 && theme === 'light')) {
          await checkExampleInteractions(page, base, adapter);
          await checkInlineExamples(page, base, adapter);
          await checkTypographyExamples(page, base, adapter);
        }
        if (width === 1440 && theme === 'light') {
          await checkInitialExampleLayout(page, base, adapter);
          await checkConfirmDialogExamples(page, base, adapter);
        }
        if ((width === 390 && theme === 'dark') || (width === 1440 && theme === 'light')) {
          await checkLayoutPreviewFirstPaint(page, base, adapter);
        }
        if (width === 1440) {
          await checkSetupLayout(page, base);
          await checkDocumentLayout(page, base, adapter, theme);
          await checkAuthForm(page, base, adapter);
          await checkErrorLayout(page, base, adapter, theme);
        }
        if ((width <= 360 || width === 1440) && theme === 'dark') await checkNavigation(page, base, adapter, width);
        if (width === 1440 && theme === 'dark') {
          await checkLayoutViewport(page, base, adapter);
          await checkWarehouse(page, base, adapter);
          await checkLayoutReload(page, base);
          await checkIconSearch(page, base);
          await checkThemePreference(page, base);
          await checkEnlargedTextReflow(page, base, adapter);
        }
        assert.deepEqual(errors, [], `${adapter} ${width} ${theme}: network/runtime errors`);
      } finally {
        await page.close();
      }
    }
  }
  console.log(
    `${adapter}: ${viewports.size} widths, two themes, ${routes.length} routes, and keyboard / touch navigation passed`,
  );
}

try {
  checkShowcaseContent();
  checkMatrixCombinations();
  if (output) await mkdir(output, { recursive: true });
  console.log(`${browserName} ${browser.version()}`);
  if (process.env.SHOWCASE_VUE_DEV_URL) await checkDevelopmentPreviews(process.env.SHOWCASE_VUE_DEV_URL);
  await checkPageParity();
  // Keep each adapter's iframe keyboard and resize checks in the foreground.
  for (const entry of Object.entries(adapters)) await checkAdapter(entry);
  console.log(
    `${visited} route/width/theme combinations; ${accessibilityScans} page axe scans; ${calendarContrastScans} dark calendar contrast scans.`,
  );
} catch (error) {
  console.error(
    JSON.stringify(
      scans.filter(([, violations]) => violations.length),
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
}
