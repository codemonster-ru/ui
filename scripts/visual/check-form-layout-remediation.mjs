import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test, { after, before } from 'node:test';

// Run against visual:cross-platform:serve with the built package CSS.
const require = createRequire(import.meta.url);
const browserName = process.env.SHOWCASE_BROWSER || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(browserName), `Unsupported browser: ${browserName}`);
const playwright = require(process.env.SHOWCASE_PLAYWRIGHT || 'playwright');
const origin = process.env.CM_FORM_VISUAL_ORIGIN || 'http://127.0.0.1:5176/';
const screenshots = process.env.CM_FORM_LAYOUT_SCREENSHOTS;
const tabKey = process.platform === 'darwin' && browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
const enlarged = 'html:root { font-size: 200%; }';
const narrowFixture = '#visual-root { inline-size: 100%; padding: 16px; }';
const textSpacing =
  '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }';

let browser;
before(async () => {
  browser = await playwright[browserName].launch();
  if (screenshots) await mkdir(screenshots, { recursive: true });
});
after(async () => browser?.close());

async function forProfiles(t, check, options = {}) {
  t.diagnostic(`${browserName} ${browser.version()}`);
  for (const platform of ['vue', 'vanilla']) {
    for (const theme of ['light', 'dark']) {
      for (const dir of options.directions ?? ['ltr', 'rtl']) {
        await t.test(`${platform}, ${theme}, ${dir}`, async (subtest) => {
          const page = await browser.newPage({
            viewport: { width: 320, height: 740 },
            colorScheme: theme,
            reducedMotion: 'reduce',
            hasTouch: Boolean(options.touch),
          });
          subtest.after(() => page.close());
          await check(page, { platform, theme, dir }, subtest);
        });
      }
    }
  }
}

async function openFixture(page, profile, caseId) {
  const url = new URL(caseId ? './' : './confirm.html', origin);
  url.search = new URLSearchParams(caseId ? { ...profile, case: caseId, catalog: 'all', behavior: 'true' } : profile);
  await page.goto(url.href);
  await page.locator(caseId ? '[data-visual-ready="true"]' : '#confirmation[data-fixture-ready="true"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page, { platform, theme, dir }, state) {
  if (!screenshots) return;
  const file = `${browserName}--${platform}--${theme}--${dir}--${state}.png`;
  await page.screenshot({ path: resolve(screenshots, file), caret: 'initial' });
}

function hasFocus(locator) {
  return locator.evaluate((element) => document.activeElement === element);
}

function readInputGeometry(input) {
  return input.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const reserved = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce(
      (total, property) => total + parseFloat(style[property]),
      0,
    );
    return { width, height, textWidth: width - reserved, fontSize: parseFloat(style.fontSize) };
  });
}

test('Enhanced password remains editable at 190px and 200% text', async (t) => {
  await forProfiles(
    t,
    async (page, profile, subtest) => {
      await openFixture(page, profile, 'input-enhanced');
      const input = page.locator('.cm-input');
      const reveal = page.locator('[data-cm-input-password]');
      const clear = page.locator('[data-cm-input-clear]');
      const sizes = [
        ['sm', 28],
        ['md', 36],
        ['lg', browserName === 'firefox' ? 41 : 40],
      ];
      for (const [size, height] of sizes) {
        await input.evaluate((element, size) => (element.className = `cm-input cm-input--${size}`), size);
        assert.equal((await readInputGeometry(input)).height, height);
      }
      await input.evaluate((element) => (element.className = 'cm-input cm-input--md'));
      await page.addStyleTag({ content: `${enlarged} ${narrowFixture} .cm-input-wrap { max-inline-size: 190px; }` });
      assert.equal(await page.locator('html').evaluate((element) => getComputedStyle(element).fontSize), '32px');

      for (const [size] of sizes) {
        await input.evaluate((element, size) => (element.className = `cm-input cm-input--${size}`), size);
        const { width, textWidth, fontSize } = await readInputGeometry(input);
        assert.equal(width, 190);
        assert(textWidth >= 2 * fontSize, `${size} editable width is ${textWidth}px at a ${fontSize}px font`);
        subtest.diagnostic(`${size} editable width: ${textWidth}px`);
      }
      await input.evaluate((element) => (element.className = 'cm-input cm-input--md'));
      const [field, leading, trailing, revealBox, clearBox] = await Promise.all(
        [input, page.locator('.cm-input__leading'), page.locator('.cm-input__trailing'), reveal, clear].map((locator) =>
          locator.boundingBox(),
        ),
      );
      assert(leading.y >= field.y && leading.y + leading.height <= field.y + field.height);
      for (const { x, y, width, height } of [revealBox, clearBox]) {
        assert(x >= field.x && x + width <= field.x + field.width);
        assert(y >= field.y + field.height && y + height <= trailing.y);
        assert(width >= 24 && height >= 24);
      }
      assert(
        profile.dir === 'rtl' ? clearBox.x + clearBox.width < revealBox.x : revealBox.x + revealBox.width < clearBox.x,
      );

      await input.fill('test');
      await input.press('End');
      await input.press('KeyX');
      assert.equal(await input.inputValue(), 'testx');
      assert.equal(await input.getAttribute('type'), 'password');
      await capture(page, profile, 'password-masked');
      await input.evaluate((element) => element.setSelectionRange(1, 3));
      await page.keyboard.press(tabKey);
      assert(await hasFocus(reveal), 'Tab reaches the reveal action');
      await page.keyboard.press('Space');
      assert.equal(await input.getAttribute('type'), 'text');
      assert.deepEqual(await input.evaluate((element) => [element.selectionStart, element.selectionEnd]), [1, 3]);
      assert(await hasFocus(input), 'reveal restores focus to the Input');
      await input.press('End');
      await capture(page, profile, 'password-revealed');

      await reveal.tap();
      assert.equal(await input.getAttribute('type'), 'password');
      await clear.tap();
      assert.equal(await input.inputValue(), '');
      assert(await hasFocus(input), 'clear restores focus to the Input');
      assert.equal(await clear.isVisible(), false);

      await input.fill('unchanged');
      await input.evaluate((element) => (element.readOnly = true));
      assert.equal(await input.isEditable(), false);
      assert.equal(await clear.isVisible(), false);
      assert((await readInputGeometry(input)).textWidth >= 64);
      await input.evaluate((element) => {
        element.readOnly = false;
        element.disabled = true;
        element.setAttribute('aria-invalid', 'true');
      });
      assert.equal(await input.isEnabled(), false);
      assert.equal(await clear.isVisible(), false);
      assert.equal(await input.inputValue(), 'unchanged');
    },
    { touch: true },
  );
});

async function assertStackedLabel(label) {
  const layout = await label.evaluate((element) => {
    const { left, right, bottom } = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return {
      labelBottom: bottom,
      inputTop: element.control.getBoundingClientRect().top,
      rects: [...range.getClientRects()].map((rect) => [rect.left, rect.right]),
      bounds: [left, right],
      overflow: element.scrollWidth - element.clientWidth,
    };
  });
  assert(layout.labelBottom < layout.inputTop, 'the complete label sits above the control');
  assert(layout.overflow <= 1, 'the label fits its available inline size');
  assert(layout.rects.length > 1, 'the long label wraps onto multiple lines');
  for (const [left, right] of layout.rects) {
    assert(left >= layout.bounds[0] - 1 && right <= layout.bounds[1] + 1, 'every label fragment is visible');
  }
}

test('Floating labels stay readable at 340px and 360px', async (t) => {
  await forProfiles(t, async (page, profile) => {
    const longLabel =
      profile.dir === 'rtl'
        ? 'البريد الإلكتروني للمشروع Email address for project updates'
        : 'Email address for project updates';
    for (const mode of ['in', 'on', 'over']) {
      await page.setViewportSize({ width: 800, height: 740 });
      await openFixture(page, profile, `field-floating-${mode}`);
      const label = page.locator('.cm-field__label');
      assert.equal(
        await label.evaluate((element) => getComputedStyle(element).position),
        'absolute',
        'short label still floats',
      );

      for (const [width, accessibilityStyles] of [
        [340, textSpacing],
        [360, `${enlarged} ${textSpacing}`],
      ]) {
        await page.setViewportSize({ width, height: 740 });
        await openFixture(page, profile, `field-floating-${mode}`);
        await label.evaluate((element, name) => (element.textContent = name), longLabel);
        await page.addStyleTag({ content: `${narrowFixture} ${accessibilityStyles}` });
        await assertStackedLabel(label);
        const input = page.getByLabel(longLabel, { exact: true });
        await label.click();
        assert(await hasFocus(input), 'the wrapping label still activates the control');
        await assertStackedLabel(label);
        await input.fill('team@example.com');
        await input.blur();
        await assertStackedLabel(label);

        await input.evaluate((element) => {
          const field = element.closest('.cm-field');
          field.classList.add('cm-field--invalid');
          element.setAttribute('aria-invalid', 'true');
          const messages = [
            ['description', 'We use this address for project updates.'],
            ['error', 'Choose a different address.'],
          ];
          for (const [type, message] of messages) {
            const region = document.createElement('p');
            region.className = `cm-field__${type}`;
            region.id = `${element.id}-${type}`;
            region.textContent = message;
            field.append(region);
          }
          element.setAttribute('aria-describedby', messages.map(([type]) => `${element.id}-${type}`).join(' '));
        });
        await assertStackedLabel(label);
        const support = await input.evaluate((element) => {
          const regions = element
            .getAttribute('aria-describedby')
            .split(' ')
            .map((id) => document.getElementById(id));
          return [element, ...regions].map((node) => node.getBoundingClientRect().top);
        });
        assert(support[0] < support[1] && support[1] < support[2], 'supporting text stays beneath the control');
        await capture(page, profile, `field-${mode}-${width}`);
      }
    }

    await openFixture(page, profile, 'field-floating-date-picker');
    await page.addStyleTag({ content: `${narrowFixture} ${enlarged}` });
    const dateLabel = page.locator('.cm-field__label');
    await dateLabel.evaluate((element, name) => (element.textContent = name), longLabel);
    const datePicker = page.getByRole('combobox', { name: longLabel });
    await assertStackedLabel(dateLabel);
    assert(await datePicker.getByText('Choose a date').isVisible());
    await datePicker.press('ArrowDown');
    const calendar = page.getByRole('dialog', { name: 'Choose date' });
    await calendar.waitFor();
    await assertStackedLabel(dateLabel);
    await page.keyboard.press('Escape');
    await calendar.waitFor({ state: 'hidden' });
    assert(await hasFocus(datePicker), 'the calendar returns focus to the same labeled trigger');
  });
});

test('Confirmation title and both actions fit at 320px and 200% text', async (t) => {
  await forProfiles(t, async (page, profile) => {
    await openFixture(page, profile);
    await page.addStyleTag({ content: enlarged });
    const launcher = page.getByRole('button', { name: 'Custom confirm' });
    const dialog = page.getByRole('dialog', { name: 'Archive project?' });
    const cancel = dialog.getByRole('button', { name: 'Keep project' });
    const confirm = dialog.getByRole('button', { name: 'Archive', exact: true });
    await launcher.click();
    await dialog.waitFor();
    assert(await hasFocus(confirm));
    const availability = await dialog.evaluate((element) => {
      const dialogBox = element.getBoundingClientRect();
      const footer = element.querySelector('.cm-dialog__footer');
      const title = [...element.querySelector('.cm-dialog__title').childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      const words = [...title.textContent.matchAll(/\S+/gu)].map(({ 0: word, index }) => {
        const range = document.createRange();
        range.setStart(title, index);
        range.setEnd(title, index + word.length);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      });
      const buttons = [...footer.querySelectorAll('button')].map((button) => {
        const { left, right, top, bottom } = button.getBoundingClientRect();
        const y = (top + bottom) / 2;
        return {
          x: [left, right],
          y: [top, bottom],
          hits: [left + 2, right - 2].every((x) => button.contains(document.elementFromPoint(x, y))),
        };
      });
      return { bounds: [dialogBox.left, dialogBox.right, dialogBox.top, dialogBox.bottom], words, buttons };
    });
    assert.deepEqual(availability.words, [1, 1], 'the heading wraps at the word boundary');
    const [first, second] = availability.buttons;
    assert(first.y[1] < second.y[0], 'the actions wrap to separate rows in their original order');
    for (const { x, y, hits } of availability.buttons) {
      assert(
        x[0] >= availability.bounds[0] &&
          x[1] <= availability.bounds[1] &&
          y[0] >= availability.bounds[2] &&
          y[1] <= availability.bounds[3] &&
          hits,
        'both buttons fit inside the dialog and their edges are hit-testable',
      );
    }
    await capture(page, profile, 'confirmation');
    for (let index = 0; index < 3 && !(await hasFocus(cancel)); index += 1) await page.keyboard.press(tabKey);
    assert(await hasFocus(cancel), 'Tab reaches cancellation');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert(await hasFocus(launcher), 'Escape restores focus to the opener');
    await launcher.click();
    await confirm.click();
    await dialog.waitFor({ state: 'hidden' });
    assert(await hasFocus(launcher), 'confirmation restores focus to the opener');

    await launcher.click();
    await dialog.evaluate((element) => {
      const footer = element.querySelector('.cm-dialog__footer');
      const body = element.querySelector('.cm-dialog__body') ?? document.createElement('div');
      body.className = 'cm-dialog__body';
      body.innerHTML = '<p style="min-block-size: 30rem">Long confirmation details</p><p>End of the details</p>';
      footer.before(body);
      element.scrollTop = 0;
    });
    await dialog.getByText('End of the details').scrollIntoViewIfNeeded();
    assert(await dialog.evaluate((element) => element.scrollTop > 0), 'long content can scroll inside the dialog');
    await cancel.click();
    await dialog.waitFor({ state: 'hidden' });
  });
});

function readDialogLabelContrast(label) {
  return label.evaluate((element) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const pixel = canvas.getContext('2d');
    const rgb = (color) => {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      return [...pixel.getImageData(0, 0, 1, 1).data].map((channel) => channel / 255);
    };
    const luminance = (channels) => {
      const [red, green, blue] = channels.map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const style = getComputedStyle(element);
    const backing = rgb(style.backgroundColor);
    const dialog = rgb(getComputedStyle(element.closest('dialog')).backgroundColor);
    const composite = (front, back) =>
      front.slice(0, 3).map((channel, index) => channel * front[3] + back[index] * (1 - front[3]));
    const base = composite(backing, dialog);
    const fore = luminance(composite(rgb(style.color), base));
    const back = luminance(base);
    return (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05);
  });
}

test('Floating-over caption on a native Dialog has at least 4.5:1 contrast', async (t) => {
  await forProfiles(
    t,
    async (page, profile, subtest) => {
      await page.setViewportSize({ width: 880, height: 740 });
      await openFixture(page, profile, 'field-floating-over');
      await page.locator('.cm-field').evaluate((field) => {
        const dialog = document.createElement('dialog');
        dialog.className = 'cm-dialog cm-dialog--sm';
        dialog.innerHTML =
          '<div class="cm-dialog__surface"><div class="cm-dialog__body"><button type="button">Next</button></div></div>';
        dialog.querySelector('.cm-dialog__body').prepend(field);
        document.body.append(dialog);
        dialog.showModal();
      });
      const input = page.getByLabel('Workspace name');
      const next = page.getByRole('button', { name: 'Next' });
      const label = page.locator('.cm-field__label');
      await input.fill('Application');
      assert(await hasFocus(input));
      assert((await readDialogLabelContrast(label)) >= 4.5, 'focused caption');
      await next.focus();
      assert(await hasFocus(next));
      const [caption, control] = await Promise.all([label.boundingBox(), input.boundingBox()]);
      assert(caption.y + caption.height <= control.y, 'the filled caption is painted over the Dialog surface');
      const contrast = await readDialogLabelContrast(label);
      assert(contrast >= 4.5, `filled and blurred caption contrast is ${contrast.toFixed(2)}:1`);
      subtest.diagnostic(`filled and blurred caption contrast: ${contrast.toFixed(2)}:1`);
      await capture(page, profile, 'floating-over-dialog');
      await input.evaluate((element) => (element.disabled = true));
      assert((await readDialogLabelContrast(label)) >= 4.5, 'disabled control label remains readable');
      await input.evaluate((element) => element.closest('.cm-field').classList.add('cm-field--invalid'));
      assert((await readDialogLabelContrast(label)) >= 4.5, 'invalid control label remains readable');
    },
    { directions: ['ltr'] },
  );
});
