import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import { transform } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright';
import { PNG } from 'pngjs';
import config from '../../contracts/visual.config.json' with { type: 'json' };
import { collectComponentCases } from '../contracts/component-cases.mjs';
import { preparePackedVisualConsumer, serveVisualOutput } from './packed-visual-consumer.mjs';
import {
  componentSnapshot,
  inheritedProperties,
  measuredProperties,
  probeShowcaseCascade,
} from './showcase-cascade-probe.mjs';

const run = promisify(execFileCallback);
const repository = resolve(import.meta.dirname, '../..');
const output = resolve(process.env.CM_SHOWCASE_PARITY_REPORT || 'artifacts/showcase-consumer-parity/report.json');
const artifactDirectory = resolve(process.env.CM_SHOWCASE_PARITY_ARTIFACTS || dirname(output));
const engines = { chromium, firefox, webkit };
const selectedEngines = process.env.SHOWCASE_BROWSER ? [process.env.SHOWCASE_BROWSER] : Object.keys(engines);
assert(
  selectedEngines.every((engine) => Object.hasOwn(engines, engine)),
  'Choose chromium, firefox, or webkit.',
);
const { cases, errors } = collectComponentCases(join(repository, 'contracts'));
assert.deepEqual(errors, []);
const temporary = await mkdtemp(join(tmpdir(), 'cm-showcase-consumer-'));
const start = performance.now();
const reports = { timingsMs: {}, engines: [], findings: [] };
const services = [];

const prioritySlugs = new Set([
  'accordion',
  'badge',
  'button',
  'input',
  'switch',
  'nav-menu',
  'admin-layout',
  'admin-shell',
  'data-table',
]);
const knownSlugs = [...new Set(cases.map(({ componentSlug }) => componentSlug))].sort();
const casesById = new Map(cases.map((entry) => [entry.id, entry]));
const layoutRecipes = [
  'admin-layout',
  'admin-shell',
  'app-shell',
  'auth-layout',
  'document-layout',
  'error-layout',
  'setup-layout',
];

const interactionCases = [
  { id: 'accordion-default', target: '.cm-accordion__trigger', attribute: 'aria-expanded', expected: 'true' },
  { id: 'select-default', target: 'button[role="combobox"]', attribute: 'aria-expanded', expected: 'true' },
  { id: 'popover-default', target: '.cm-popover__trigger', attribute: 'aria-expanded', expected: 'true' },
];

async function timed(name, action) {
  const started = performance.now();
  try {
    return await action();
  } finally {
    reports.timingsMs[name] = Math.round(performance.now() - started);
  }
}

function differingPixels(before, after, inset = { inline: 0, block: 0 }) {
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height)
    return {
      sizes: [
        [a.width, a.height],
        [b.width, b.height],
      ],
    };
  const { inline, block } = inset;
  assert(a.width > 2 * inline && a.height > 2 * block, 'The measured image has no interior');
  let count = 0;
  for (let y = block; y < a.height - block; y++) {
    for (let x = inline; x < a.width - inline; x++) {
      const offset = 4 * (y * a.width + x);
      if ([0, 1, 2, 3].some((channel) => Math.abs(a.data[offset + channel] - b.data[offset + channel]) > 2)) count++;
    }
  }
  return { count, area: (a.width - 2 * inline) * (a.height - 2 * block), inset };
}

async function readPrivateStyles() {
  const css = [];
  const { stdout } = await run(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'examples/**/*.css'],
    { cwd: repository },
  );
  for (const file of new Set(stdout.split('\0').filter(Boolean))) {
    const source = await readFile(join(repository, file), 'utf8');
    css.push(source);
    css.push((await transform(source, { loader: 'css', minify: true })).code);
  }
  return css;
}

async function ready(page, url, selector) {
  const response = await page.goto(url);
  assert(response?.ok(), `Unable to open ${url}: ${response?.status()}`);
  await page.locator(selector).first().waitFor({ state: 'attached', timeout: 10_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function fixture(page, consumer, adapter, profile, id, extra = {}) {
  const url = new URL(consumer);
  url.search = new URLSearchParams({
    case: id,
    platform: adapter,
    theme: profile.theme,
    dir: profile.dir,
    catalog: 'all',
    ...extra,
  });
  await ready(page, url.href, '#visual-root[data-visual-ready]');
  return page.locator('#visual-root');
}

async function mirrorPlacement(source, target) {
  const layout = await source.evaluate(async (region) => {
    region.scrollIntoView({ block: 'start', inline: 'nearest' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const computed = getComputedStyle(region);
    const wrapper = Object.fromEntries(
      ['display', 'position', 'justify-content', 'align-items', 'gap', 'isolation', 'min-height'].map((property) => [
        property,
        computed.getPropertyValue(property),
      ]),
    );
    for (let ancestor = region; ancestor; ancestor = ancestor.parentElement) {
      const color = getComputedStyle(ancestor).backgroundColor;
      if (!['transparent', 'rgba(0, 0, 0, 0)'].includes(color)) {
        wrapper['background-color'] = color;
        break;
      }
    }
    const { x, y, width } = region.getBoundingClientRect();
    return { wrapper: { ...wrapper, width: `${width}px` }, x, y };
  });
  await target.evaluate(async (region, { wrapper, x, y }) => {
    region.classList.remove('cm-visual-adapter-root');
    for (const [name, value] of Object.entries(wrapper)) region.style.setProperty(name, value);
    // Body margins position the fixture in viewport coordinates without making the fixture a
    // containing block for positioned descendants. The preview shell stays outside the region.
    document.body.style.marginTop = `${y}px`;
    document.body.style.marginLeft = `${x}px`;
    region.style.marginLeft = '0';
    region.style.marginRight = 'auto';
    window.dispatchEvent(new Event('resize'));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, layout);
}

// Align both captures to the device lattice before rasterising. A Showcase example can sit at a
// fractional coordinate inside a grid or be scrolled into view by the browser.
async function captureComponent(locator) {
  await locator.scrollIntoViewIfNeeded();
  const translate = await locator.evaluate((element) => {
    const previous = element.style.translate;
    const { x, y } = element.getBoundingClientRect();
    element.style.translate = `${Math.round(x) - x}px ${Math.round(y) - y}px`;
    return previous;
  });
  try {
    return await locator.screenshot({ animations: 'disabled', caret: 'hide' });
  } finally {
    await locator.evaluate((element, previous) => {
      element.style.translate = previous;
    }, translate);
  }
}

async function compareDirect(page, packed, consumer, adapter, profile, id, pixelName) {
  const example = page.locator(`[data-showcase-canonical="${id}"]`);
  const rendered = example.locator(':scope > :not(template)').first();
  assert(await rendered.count(), `Missing Showcase region for matched case ${id}`);
  const canonical = await fixture(packed, consumer, adapter, profile, id, { comparison: 'true' });
  await mirrorPlacement(example, canonical);
  const packaged = canonical.locator(':scope > :not(template)').first();
  await Promise.all([page.mouse.move(1, 1), packed.mouse.move(1, 1)]);
  const [actual, expected] = await Promise.all([
    rendered.evaluate(componentSnapshot, measuredProperties),
    packaged.evaluate(componentSnapshot, measuredProperties),
  ]);
  const mismatches = [];
  for (let index = 0; index < Math.max(actual.length, expected.length); index++) {
    const left = actual[index];
    const right = expected[index];
    if (!left || !right || left.tag !== right.tag || left.text !== right.text) {
      mismatches.push({ index, type: 'markup', actual: left?.text, expected: right?.text });
      continue;
    }
    if (
      left.geometry?.some((value, offset) => Math.abs(value - right.geometry?.[offset]) > 0.125) ||
      Boolean(left.geometry) !== Boolean(right.geometry)
    ) {
      mismatches.push({ index, type: 'geometry', actual: left.geometry, expected: right.geometry });
    }
    const styles = measuredProperties.flatMap((key, i) =>
      left.styles[i] === right.styles[i] ? [] : [[key, left.styles[i], right.styles[i]]],
    );
    if (styles.length) mismatches.push({ index, type: 'styles', styles });
  }
  let pixels;
  if (pixelName && !mismatches.some(({ type }) => type === 'markup')) {
    // Rounded input outlines can land on different device pixels inside a grid. The computed and
    // geometry probes check its complete border box. Compare the painted interior and retain full
    // PNGs for inspection. The existing full-frame canonical threshold is applied separately.
    const before = await captureComponent(rendered);
    const after = await captureComponent(packaged);
    pixels = differingPixels(before, after, { inline: 12, block: 6 });
    if (pixels.count || pixels.sizes || profile.theme === 'light') {
      await Promise.all([
        writeFile(join(artifactDirectory, `${pixelName}-showcase.png`), before),
        writeFile(join(artifactDirectory, `${pixelName}-packed.png`), after),
      ]);
    }
  }
  return { id, slug: casesById.get(id).componentSlug, nodes: actual.length, mismatches, ...(pixels ? { pixels } : {}) };
}

async function compareInteraction(page, packed, consumer, adapter, profile, contract) {
  const { id, target, attribute, expected } = contract;
  const showcase = page.locator(`[data-showcase-example="${id}"]`);
  const canonical = await fixture(packed, consumer, adapter, profile, id, { behavior: 'true' });
  const tests = [];
  for (const root of [showcase, canonical]) {
    const trigger = root.locator(target).first();
    const initial = await trigger.getAttribute(attribute);
    await trigger.click();
    const active = await trigger.getAttribute(attribute);
    if (id !== 'accordion-default') await trigger.press('Escape');
    else await trigger.click();
    const restored = await trigger.getAttribute(attribute);
    tests.push({ initial, active, restored });
  }
  return {
    id,
    expected,
    tests,
    passed: tests.every(
      ({ initial, active, restored }) => active === expected && initial !== expected && restored === initial,
    ),
  };
}

async function compareConfirm(page, packed, consumer, adapter, profile) {
  const url = new URL('confirm.html', consumer);
  url.search = new URLSearchParams({ ...profile, platform: adapter });
  await ready(packed, url.href, '#confirmation[data-fixture-ready]');
  const checks = [];
  for (const [side, launcher] of [
    [page, page.locator('[data-showcase-example="confirm-dialog-labels"] button').first()],
    [packed, packed.locator('#confirmation > button')],
  ]) {
    const dialog = side.getByRole('dialog', { name: 'Archive project?' });
    await launcher.focus();
    await launcher.press('Enter');
    await dialog.waitFor({ state: 'visible' });
    const focused = await dialog.evaluate((panel) =>
      panel.contains(document.activeElement) ? document.activeElement.textContent.trim() : '',
    );
    await dialog.getByRole('button', { name: 'Archive', exact: true }).press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    const restored = await launcher.evaluate((node) => node === document.activeElement);
    checks.push({ focused, restored });
  }
  return {
    recipe: 'confirm-dialog',
    checks,
    passed: checks.every(({ focused, restored }) => focused === 'Archive' && restored),
  };
}

async function compareTheme(page, packed, consumer, adapter, profile) {
  const canonical = await fixture(packed, consumer, adapter, profile, 'theme-switch-default', {
    'theme-provider': 'true',
  });
  const showcase = page.locator('[data-showcase-example="theme-switch-default"]');
  const expected = profile.theme === 'light' ? 'dark' : 'light';
  const themes = [];
  for (const [side, region] of [
    [page, showcase],
    [packed, canonical],
  ]) {
    await region
      .getByText(expected === 'dark' ? 'Dark' : 'Light', { exact: true })
      .first()
      .click();
    themes.push(await side.locator('html').getAttribute('data-cm-theme'));
  }
  return { recipe: 'theme-switch', expected, themes, passed: themes.every((theme) => theme === expected) };
}

async function negativeControls(page, packed, consumer, adapter, profile, privateStyles) {
  const mutation = await page.evaluate(probeShowcaseCascade, {
    sourceStyles: privateStyles,
    properties: measuredProperties,
    inherited: inheritedProperties,
    negative: true,
  });
  const inherited = mutation.mismatches.some(({ sample }) =>
    sample.some(({ styleChanges }) => styleChanges.some(([name]) => name === 'font-family' || name === 'color')),
  );
  const geometry = mutation.mismatches.some(({ sample }) => sample.some((entry) => entry.geometry));
  const button = page.locator('[data-showcase-example="button-default"] .cm-button').first();
  const before = await captureComponent(button);
  await button.evaluate((el) => {
    el.style.background = 'magenta';
  });
  const after = await captureComponent(button);
  await button.evaluate((el) => {
    el.style.removeProperty('background');
  });
  const visual = (differingPixels(before, after).count ?? 0) > 0;
  const trigger = page.locator('[data-showcase-example="accordion-default"] .cm-accordion__trigger').first();
  await trigger.evaluate((el) =>
    el.addEventListener('click', (event) => event.stopImmediatePropagation(), { capture: true, once: true }),
  );
  await trigger.click();
  const behavior = (await trigger.getAttribute('aria-expanded')) === 'false';
  const canonical = await fixture(packed, consumer, adapter, profile, 'button-default');
  const missingPublicCss = await canonical.locator('.cm-button').evaluate((control) => {
    const before = getComputedStyle(control).borderTopWidth;
    const sheet = [...document.styleSheets].find((candidate) =>
      [...candidate.cssRules].some((rule) => rule.cssText.includes('.cm-button')),
    );
    if (!sheet) return false;
    sheet.disabled = true;
    try {
      return getComputedStyle(control).borderTopWidth !== before;
    } finally {
      sheet.disabled = false;
    }
  });
  return { inherited, geometry, visual, behavior, missingPublicCss };
}

async function checkEngine(engine, consumer, showcases, privateStyles) {
  const browser = await engines[engine].launch({
    executablePath: engine === 'chromium' ? process.env.SHOWCASE_CHROME || undefined : undefined,
  });
  const result = { name: engine, version: browser.version(), measurements: [], warnings: [] };
  reports.engines.push(result);
  try {
    for (const { name, width, height } of config.viewports) {
      for (const { name: theme } of config.themes) {
        for (const dir of ['ltr', 'rtl']) {
          const profile = { viewport: name, width, height, theme, dir };
          for (const [adapter, origin] of Object.entries(showcases)) {
            const context = await browser.newContext({
              viewport: { width, height },
              colorScheme: theme,
              reducedMotion: 'reduce',
              deviceScaleFactor: 2,
              locale: 'en-US',
            });
            await context.addInitScript(({ theme, dir }) => {
              try {
                localStorage.setItem('cm-showcase-theme', theme);
              } catch {}
              document.addEventListener(
                'DOMContentLoaded',
                () => {
                  document.documentElement.dir = dir;
                },
                { once: true },
              );
            }, profile);
            try {
              const page = await context.newPage();
              const packed = await context.newPage();
              page.setDefaultTimeout(5000);
              packed.setDefaultTimeout(5000);
              const row = { ...profile, adapter };
              result.measurements.push(row);
              const identity = `${engine}/${adapter}/${name}/${theme}/${dir}`;
              console.log(`[showcase-consumer-parity] ${identity}`);
              const pageErrors = [];
              const collectWarning = (error) => pageErrors.push(error.message);
              const collectConsole = (message) => {
                if (['warning', 'error'].includes(message.type())) {
                  result.warnings.push({
                    identity,
                    type: message.type(),
                    warning: message.text(),
                    location: message.location(),
                  });
                }
              };
              page.on('pageerror', collectWarning);
              packed.on('pageerror', collectWarning);
              page.on('console', collectConsole);
              packed.on('console', collectConsole);
              try {
                await ready(page, origin, '[data-showcase-example]');
                const selected = await page.locator('html').getAttribute('data-cm-theme');
                assert.equal(selected, theme, 'Showcase did not use the measured theme');
                row.core = await page.evaluate(probeShowcaseCascade, {
                  sourceStyles: privateStyles,
                  properties: measuredProperties,
                  inherited: inheritedProperties,
                });
                assert(row.core.compared.length > 200, 'Showcase core example inventory is incomplete');
                row.direct = [];
                const observed = new Set();
                const compareCatalogue = async () => {
                  const caseIds = await page.locator('[data-showcase-canonical]').evaluateAll((markers) => {
                    for (const marker of markers) {
                      const enclosing = marker.closest('details');
                      if (enclosing) enclosing.open = true;
                    }
                    return markers.map((marker) => marker.dataset.showcaseCanonical);
                  });
                  for (const id of caseIds) {
                    const slug = casesById.get(id)?.componentSlug;
                    assert(slug, `Showcase canonical marker references unknown case ${id}`);
                    assert(!observed.has(slug), `Showcase has multiple designated canonical samples for ${slug}`);
                    observed.add(slug);
                    const fullCatalogProfile = name === 'desktop' && theme === 'light' && dir === 'ltr';
                    if (!fullCatalogProfile && !prioritySlugs.has(slug)) continue;
                    const capture = slug === 'input' && dir === 'ltr';
                    try {
                      row.direct.push(
                        await compareDirect(
                          page,
                          packed,
                          consumer,
                          adapter,
                          profile,
                          id,
                          capture ? identity.replaceAll('/', '-') + '-' + id : undefined,
                        ),
                      );
                    } catch (error) {
                      row.direct.push({ id, slug, error: error.message, mismatches: [] });
                    }
                  }
                };
                await compareCatalogue();
                if (dir === 'ltr' && name === 'desktop') {
                  row.interactions = [];
                  for (const contract of interactionCases) {
                    row.interactions.push(await compareInteraction(page, packed, consumer, adapter, profile, contract));
                  }
                  if (theme === 'light' && adapter === 'vue') {
                    row.controls = await negativeControls(page, packed, consumer, adapter, profile, privateStyles);
                  }
                  row.documentedRecipes = [];
                  for (const recipe of [compareConfirm, compareTheme]) {
                    try {
                      row.documentedRecipes.push(await recipe(page, packed, consumer, adapter, profile));
                    } catch (error) {
                      row.documentedRecipes.push({ recipe: recipe.name, error: error.message, passed: false });
                    }
                  }
                }
                await ready(page, new URL('layouts/', origin).href, 'iframe.layout-preview__frame');
                await compareCatalogue();
                row.layouts = await page.evaluate(probeShowcaseCascade, {
                  sourceStyles: privateStyles,
                  properties: measuredProperties,
                  inherited: inheritedProperties,
                });
                row.recipes = await page.locator('iframe.layout-preview__frame').evaluateAll((frames) =>
                  frames.map((frame) => ({
                    title: frame.title,
                    recipe: frame.closest('[data-showcase-recipe]')?.dataset.showcaseRecipe,
                    source: frame.getAttribute('src'),
                  })),
                );
                assert.deepEqual(
                  row.recipes.map(({ recipe }) => recipe).sort(),
                  layoutRecipes,
                  'Layout recipe exemptions must match documented, separately identified application examples',
                );
                assert.equal(
                  row.core.excluded.length + row.layouts.excluded.length,
                  0,
                  'Public component examples cannot be inside an application recipe',
                );
                await ready(page, new URL('colors/', origin).href, '#contrast-matrix');
                row.colors = await page
                  .locator('[data-contrast-foreground][data-contrast-background]')
                  .evaluateAll((samples) =>
                    samples.map((sample) => {
                      const style = getComputedStyle(sample);
                      return [
                        sample.dataset.contrastForeground,
                        sample.dataset.contrastBackground,
                        style.getPropertyValue(sample.dataset.contrastForeground).trim(),
                        style.getPropertyValue(sample.dataset.contrastBackground).trim(),
                      ];
                    }),
                  );
                assert(
                  row.colors.length > 0 && row.colors.every(([, , foreground, background]) => foreground && background),
                  'Showcase color-reference samples must resolve public token values',
                );
                await ready(page, new URL('icons/', origin).href, '[data-icon-name]');
                await compareCatalogue();
                row.icons = await page.evaluate(probeShowcaseCascade, {
                  sourceStyles: privateStyles,
                  properties: measuredProperties,
                  inherited: inheritedProperties,
                });
                row.catalogue = {
                  matched: [...observed].sort(),
                  missing: knownSlugs.filter((slug) => !observed.has(slug)),
                };
              } catch (error) {
                row.error = error.message;
              } finally {
                page.off('pageerror', collectWarning);
                packed.off('pageerror', collectWarning);
                page.off('console', collectConsole);
                packed.off('console', collectConsole);
                for (const warning of new Set(pageErrors))
                  result.warnings.push({ identity, type: 'pageerror', warning });
                row.pageErrors = [...new Set(pageErrors)].filter(
                  (error) =>
                    !/^ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)\.?$/u.test(
                      error,
                    ),
                );
              }
              if (
                row.error ||
                row.pageErrors?.length ||
                row.core?.mismatches.length ||
                row.layouts?.mismatches.length ||
                row.icons?.mismatches.length ||
                row.catalogue?.missing.length ||
                row.direct?.some(
                  ({ mismatches, pixels, error }) => error || mismatches.length || pixels?.count || pixels?.sizes,
                ) ||
                row.interactions?.some(({ passed }) => !passed) ||
                row.documentedRecipes?.some(({ passed }) => !passed) ||
                (row.controls && Object.values(row.controls).some((observed) => !observed))
              ) {
                reports.findings.push(identity);
              }
            } finally {
              await context.close();
            }
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  await mkdir(dirname(output), { recursive: true });
  await mkdir(artifactDirectory, { recursive: true });
  const candidate = await run('git', ['rev-parse', 'HEAD'], { cwd: repository });
  reports.commit = candidate.stdout.trim();
  reports.tree = (await run('git', ['rev-parse', 'HEAD^{tree}'], { cwd: repository })).stdout.trim();
  reports.status = (await run('git', ['status', '--porcelain=v1'], { cwd: repository })).stdout.trim();
  reports.node = process.version;
  reports.npm = (await run('npm', ['--version'], { cwd: repository })).stdout.trim();

  const privateStyles = await readPrivateStyles();
  const consumer = await timed('packedConsumer', () => preparePackedVisualConsumer(repository, temporary, cases));
  services.push(consumer);
  reports.tarballs = consumer.artifacts;
  await writeFile(join(artifactDirectory, 'consumer-package-lock.json'), JSON.stringify(consumer.lock, null, 2) + '\n');
  const packedChrome =
    process.env.CM_SHOWCASE_PARITY_PACKED_CHROME ||
    process.env.SHOWCASE_CHROME ||
    (selectedEngines.includes('chromium') ? chromium.executablePath() : '');
  if (packedChrome) {
    const chromeResults = await timed('canonicalPackedChrome', () =>
      Promise.allSettled(
        [false, true].map(async (behavior) => {
          const file = join(artifactDirectory, `packed-${behavior ? 'behavior' : 'visual'}.json`);
          const { stdout } = await run(process.execPath, [join(import.meta.dirname, 'check-vanilla-parity.mjs')], {
            cwd: repository,
            env: {
              ...process.env,
              CM_PARITY_ORIGIN: consumer.url,
              CM_PARITY_REPORT: file,
              CHROME_PATH: packedChrome,
              CM_PARITY_BEHAVIOR: behavior ? '1' : '0',
            },
            maxBuffer: 8 * 1024 * 1024,
          });
          return { file, summary: stdout.trim().split('\n').at(-1) };
        }),
      ),
    );
    reports.canonicalPackedChrome = chromeResults.map((run) =>
      run.status === 'fulfilled' ? run.value : { failure: run.reason.message.split('\n')[0] },
    );
    if (chromeResults.some(({ status }) => status === 'rejected')) reports.findings.push('canonicalPackedChrome');
  }
  if (process.env.CM_SHOWCASE_PARITY_USE_BUILT !== '1') {
    await timed('showcaseBuilds', () =>
      Promise.all([
        run('npm', ['run', 'build', '-w', '@codemonster-ru/ui-showcase-example'], { cwd: repository }),
        run(process.execPath, ['scripts/build/build-vanilla.mjs'], { cwd: repository }),
      ]),
    );
  }
  const vue = await serveVisualOutput(join(repository, 'examples/ui-showcase/dist'));
  services.push(vue);
  const vanilla = await serveVisualOutput(join(repository, 'examples/vanilla/dist'));
  services.push(vanilla);
  for (const engine of selectedEngines) {
    await timed(engine, () => checkEngine(engine, consumer.url, { vue: vue.url, vanilla: vanilla.url }, privateStyles));
  }
  if (reports.findings.length) process.exitCode = 1;
} catch (error) {
  reports.error = error.stack;
  reports.findings.push('setup');
  console.error(error);
  process.exitCode = 1;
} finally {
  reports.timingsMs.total = Math.round(performance.now() - start);
  await writeFile(output, JSON.stringify(reports, null, 2) + '\n');
  await Promise.all(services.map(({ close }) => close()));
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  console.log(`[showcase-consumer-parity] ${reports.findings.length} failed profiles. Report: ${output}`);
}
