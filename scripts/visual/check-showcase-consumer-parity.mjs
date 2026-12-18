import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
import recipeSources from '../../examples/shared/showcase-layout-source.json' with { type: 'json' };
import { collectComponentCases } from '../contracts/component-cases.mjs';
import { checkDocumentLayoutFocus, checkDocumentLayoutWheel } from './check-document-layout.mjs';
import { preparePackedVisualConsumer, serveVisualOutput } from './packed-visual-consumer.mjs';
import {
  comparePublishedLayout,
  initializeRecipeDirection,
  preparePublishedLayoutReplay,
} from './published-layout-replay.mjs';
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
const layoutRecipes = {
  'admin-layout': '.cm-admin-layout .cm-admin-layout__content',
  'admin-shell': '.cm-admin-shell .cm-data-table',
  'app-shell': '.cm-app-shell main',
  'auth-layout': '.cm-auth-layout form',
  'document-layout': '.cm-document-layout main',
  'error-layout': '.cm-error-layout h1',
  'setup-layout': '.cm-setup-layout [data-preview-next]',
};
const painted = new Set(['input', 'button', 'badge']);
const colorComponents = '.color-system__theme :is(.cm-button, .cm-input, .cm-alert, .cm-badge, .cm-link)';
const iconComponents = '[data-icon-name] .cm-icon';

const interactionCases = [
  { id: 'accordion-default', target: '.cm-accordion__trigger', attribute: 'aria-expanded', expected: 'true' },
  { id: 'select-default', target: 'button[role="combobox"]', attribute: 'aria-expanded', expected: 'true' },
  { id: 'popover-default', target: '.cm-popover__trigger', attribute: 'aria-expanded', expected: 'true' },
];

async function timed(name, action, timings = reports.timingsMs) {
  const started = performance.now();
  try {
    return await action();
  } finally {
    timings[name] = (timings[name] ?? 0) + Math.round(performance.now() - started);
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
    const source = await readFile(join(repository, file), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (source === null) continue;
    css.push(source);
    css.push((await transform(source, { loader: 'css', minify: true })).code);
  }
  return css;
}

function readinessUrl(value) {
  const url = URL.parse(value);
  if (!url) return null;
  return url.hostname === '127.0.0.1' ? url.origin + url.pathname : url.protocol;
}

function readinessFingerprint(bytes) {
  return { bytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function readinessObservation(observe) {
  let timer;
  try {
    return await Promise.race([
      observe(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ unavailable: 'diagnostic deadline' }), 1_500);
      }),
    ]);
  } catch (error) {
    return { unavailable: error.name };
  } finally {
    clearTimeout(timer);
  }
}

async function captureReadinessFailure(page, url, selector, response) {
  const [browserResponse, document, serverReplay] = await Promise.all([
    response
      ? readinessObservation(async () => readinessFingerprint(await response.body())).then((body) => ({
          url: readinessUrl(response.url()),
          status: response.status(),
          contentType: response.headers()['content-type'],
          ...body,
        }))
      : null,
    readinessObservation(async () => {
      const state = await page.evaluate(
        (marker) => ({
          url: location.href,
          state: document.readyState,
          markers: document.querySelectorAll(marker).length,
          iframes: document.querySelectorAll('iframe').length,
          theme: document.documentElement.getAttribute('data-cm-theme'),
        }),
        selector,
      );
      return { ...state, url: readinessUrl(state.url) };
    }),
    readinessObservation(async () => {
      const target = new URL(url);
      if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') return null;
      const replay = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1_500) });
      return {
        url: readinessUrl(replay.url),
        status: replay.status,
        contentType: replay.headers.get('content-type'),
        ...readinessFingerprint(Buffer.from(await replay.arrayBuffer())),
      };
    }),
  ]);
  return { browserResponse, document, serverReplay };
}

async function ready(page, url, selector) {
  const timeout = 10_000;
  const stylesheetErrors = [];
  const unfinished = new Set();
  const networkFailures = [];
  const navigations = [];
  const started = performance.now();
  let phase = 'navigation';
  let response;
  let latestDocumentResponse;
  let crashed = false;
  const isPageStylesheet = (request) => request.resourceType() === 'stylesheet' && request.frame() === page.mainFrame();
  const isPageAsset = (request) => {
    if (!['document', 'script', 'stylesheet'].includes(request.resourceType())) return false;
    try {
      return request.frame() === page.mainFrame();
    } catch {
      // Service-worker and very early navigation requests can have no frame.
      return false;
    }
  };
  const describeRequest = (request) => ({ type: request.resourceType(), url: readinessUrl(request.url()) });
  const onCrash = () => {
    crashed = true;
  };
  const onNavigation = (frame) => {
    if (frame !== page.mainFrame()) return;
    if (navigations.length === 8) navigations.shift();
    navigations.push({ url: readinessUrl(frame.url()), ms: Math.round(performance.now() - started) });
  };
  const onRequest = (request) => {
    if (isPageAsset(request)) unfinished.add(request);
  };
  const onFinished = (request) => unfinished.delete(request);
  const onFailedRequest = (request) => {
    unfinished.delete(request);
    if (isPageAsset(request) && networkFailures.length < 12) {
      networkFailures.push({ ...describeRequest(request), failed: true });
    }
    if (isPageStylesheet(request)) stylesheetErrors.push(request.url());
  };
  const onResponse = (result) => {
    const request = result.request();
    if (result.status() >= 400 && isPageStylesheet(request)) {
      stylesheetErrors.push(`${result.status()} ${result.url()}`);
    }
    if (isPageAsset(request)) {
      if (request.resourceType() === 'document') latestDocumentResponse = result;
      if (result.status() >= 400 && networkFailures.length < 12) {
        networkFailures.push({ ...describeRequest(request), status: result.status() });
      }
    }
  };
  page.on('crash', onCrash);
  page.on('framenavigated', onNavigation);
  page.on('request', onRequest);
  page.on('requestfinished', onFinished);
  page.on('requestfailed', onFailedRequest);
  page.on('response', onResponse);
  try {
    // The outer page can be ready while its independently measured iframe previews are loading.
    response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    assert(response?.ok(), `Unable to open ${url}: ${response?.status()}`);
    phase = 'marker';
    await page.locator(selector).first().waitFor({ state: 'attached', timeout });
    phase = 'styles-and-fonts';
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('link[rel~="stylesheet"]:not([disabled])')).every((link) => link.sheet) &&
        document.fonts.status === 'loaded',
      undefined,
      { timeout },
    );
    assert.deepEqual(stylesheetErrors, [], `Unable to load stylesheets for ${url}`);
    phase = 'render';
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  } catch (error) {
    const diagnostic = {
      phase,
      elapsedMs: Math.round(performance.now() - started),
      requested: readinessUrl(url),
      requestedMarker: selector,
      pageUrl: readinessUrl(page.url()),
      closed: page.isClosed(),
      crashed,
      navigations: [...navigations],
      unfinished: [...unfinished].slice(0, 12).map(describeRequest),
      networkFailures: [...networkFailures],
    };
    error.readiness = {
      ...diagnostic,
      ...(await captureReadinessFailure(page, url, selector, latestDocumentResponse ?? response)),
    };
    throw error;
  } finally {
    page.off('crash', onCrash);
    page.off('framenavigated', onNavigation);
    page.off('request', onRequest);
    page.off('requestfinished', onFinished);
    page.off('requestfailed', onFailedRequest);
    page.off('response', onResponse);
  }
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

function readPlacement(source) {
  return source.evaluate(async (region) => {
    region.scrollIntoView({ block: 'start', inline: 'nearest' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const computed = getComputedStyle(region);
    const wrapper = Object.fromEntries(
      ['display', 'justify-content', 'align-items', 'gap', 'min-height'].map((property) => [
        property,
        computed.getPropertyValue(property),
      ]),
    );
    const { x, y, width } = region.getBoundingClientRect();
    return { wrapper: { ...wrapper, width: `${width}px` }, x, y };
  });
}

function applyPlacement(target, layout) {
  return target.evaluate(async (region, { wrapper, x, y }) => {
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

// Align in layout coordinates. Transforming an already rasterized control leaves its
// text and border snapped to the original fractional layout origin in some engines.
async function captureComponent(locator) {
  const page = locator.page();
  const viewport = page.viewportSize();
  assert(viewport, 'The component screenshot requires a fixed viewport');
  const style = await locator.getAttribute('style');
  try {
    await locator.evaluate(async (element) => {
      if (!['static', 'relative'].includes(getComputedStyle(element).position)) {
        throw new Error('The component screenshot requires a static or relative layout box');
      }
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      element.style.position = 'relative';
      element.style.inset = 'auto';
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    const box = await locator.boundingBox();
    assert(box && box.width > 0 && box.height > 0, 'The component screenshot requires a visible layout box');
    const x = Math.max(0, Math.min(Math.round(box.x), Math.floor(viewport.width - box.width)));
    const y = Math.max(0, Math.min(Math.round(box.y), Math.floor(viewport.height - box.height)));
    await locator.evaluate(
      async (element, { left, top }) => {
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      },
      { left: x - box.x, top: y - box.y },
    );
    const aligned = await locator.boundingBox();
    assert(aligned && aligned.width > 0 && aligned.height > 0, 'The aligned component must have a visible layout box');
    // Scrolling can settle at a different viewport coordinate while retaining the same raster phase.
    const clipX = Math.round(aligned.x);
    const clipY = Math.round(aligned.y);
    assert(
      Math.abs(aligned.x - clipX) < 1 / 16 && Math.abs(aligned.y - clipY) < 1 / 16,
      `The component did not settle on a whole-pixel layout origin: ${JSON.stringify(aligned)}`,
    );
    const scale = await page.evaluate(() => window.devicePixelRatio);
    const clip = {
      x: clipX,
      y: clipY,
      width: Math.ceil(aligned.width * scale) / scale,
      height: Math.ceil(aligned.height * scale) / scale,
    };
    assert(
      clip.x >= 0 && clip.y >= 0 && clip.x + clip.width <= viewport.width && clip.y + clip.height <= viewport.height,
      'The aligned component must fit within the screenshot viewport',
    );
    return await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
  } finally {
    await locator.evaluate((element, previous) => {
      if (previous === null) element.removeAttribute('style');
      else element.setAttribute('style', previous);
    }, style);
  }
}

async function compareDirect(page, packed, consumer, adapter, profile, id, { frame, pixelName, changePacked } = {}) {
  const example = (frame ?? page).locator(`[data-showcase-canonical="${id}"]`);
  const rendered = example.locator(':scope > :not(template)').first();
  assert(await rendered.count(), `Missing Showcase region for matched case ${id}`);
  const [canonical, placement] = await Promise.all([
    fixture(packed, consumer, adapter, profile, id, { comparison: 'true' }),
    readPlacement(example),
  ]);
  await applyPlacement(canonical, placement);
  if (changePacked) await changePacked(canonical);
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

async function layoutContractFrames(page) {
  const frames = new Map();
  for (const locator of await page.locator('iframe[data-showcase-contract-frame]').all()) {
    const id = await locator.getAttribute('data-showcase-contract-frame');
    const handle = await locator.elementHandle();
    const frame = await handle.contentFrame();
    await handle.dispose();
    assert(frame && !frames.has(id), `Missing or duplicate layout contract frame for ${id}`);
    await frame.locator(`[data-showcase-canonical="${id}"]`).waitFor({ state: 'visible' });
    await frame.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    frames.set(id, frame);
  }
  assert.equal(frames.size, Object.keys(layoutRecipes).length, 'Layout contract frame inventory');
  return frames;
}

function cascadeFailed({ mismatches, stacking, inlinePaint, privateOffsets }) {
  return Boolean(mismatches.length || stacking.length || inlinePaint.length || privateOffsets.length);
}

function directFailed({ mismatches, pixels, error }) {
  return Boolean(error || mismatches.length || pixels?.count || pixels?.sizes);
}

async function compareInteraction(page, packed, consumer, adapter, profile, contract, privateStyles) {
  const { id, target, attribute, expected } = contract;
  const showcase = page.locator(`[data-showcase-example="${id}"]`);
  const canonical = await fixture(packed, consumer, adapter, profile, id, { behavior: 'true' });
  const tests = [];
  for (const root of [showcase, canonical]) {
    const side = root === showcase ? page : packed;
    const trigger = root.locator(target).first();
    const initial = await trigger.getAttribute(attribute);
    await trigger.press('Enter');
    const active = await trigger.getAttribute(attribute);
    let hit;
    let cascade;
    if (id !== 'accordion-default' && active === expected) {
      const panelId = await trigger.getAttribute('aria-controls');
      assert(panelId, `${id}: opened control must name its panel`);
      const panel = side.locator(`[id="${panelId}"]`);
      hit = await panel.evaluate((element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        const x = (Math.max(left, 0) + Math.min(right, innerWidth)) / 2;
        const y = (Math.max(top, 0) + Math.min(bottom, innerHeight)) / 2;
        return element.contains(document.elementFromPoint(x, y));
      });
      if (root === showcase && privateStyles) {
        cascade = await side.evaluate(probeShowcaseCascade, {
          adapter,
          sourceStyles: privateStyles,
          properties: measuredProperties,
          inherited: inheritedProperties,
          openOverlay: id,
        });
      }
    }
    if (id !== 'accordion-default') await side.keyboard.press('Escape');
    else await trigger.press('Enter');
    const restored = await trigger.getAttribute(attribute);
    tests.push({ initial, active, restored, hit, cascade });
  }
  return {
    id,
    expected,
    tests,
    passed: tests.every(
      ({ initial, active, restored, hit, cascade }) =>
        active === expected &&
        initial !== expected &&
        restored === initial &&
        hit !== false &&
        (!cascade || !cascadeFailed(cascade)),
    ),
  };
}

async function checkButtonStates(page, adapter, sourceStyles, negative = false) {
  const id = 'button-default';
  const example = page.locator(`[data-showcase-example="${id}"]`);
  const button = example.locator('.cm-button').first();
  let injected;
  if (negative) {
    const css = `[data-showcase-example="${id}"] .cm-button:is(:hover, :focus-visible) { text-shadow: 1px 1px magenta; }`;
    injected = await page.addStyleTag({ content: css });
    await button.evaluate((node) => {
      node.style.backgroundColor = 'magenta';
    });
    await example.evaluate((node) => node.style.setProperty('--cm-button-padding-md', '73px'));
    sourceStyles = [...sourceStyles, css];
  }
  const probe = () =>
    page.evaluate(probeShowcaseCascade, {
      adapter,
      sourceStyles,
      properties: measuredProperties,
      inherited: inheritedProperties,
      caseId: id,
    });
  try {
    await button.hover();
    const hover = await probe();
    await page.mouse.move(1, 1);
    await page.keyboard.press('Tab');
    await button.focus();
    assert(await button.evaluate((node) => node.matches(':focus-visible')), 'Button keyboard focus was not observable');
    return { hover, focus: await probe() };
  } finally {
    await button.evaluate((node) => node.blur());
    if (negative) {
      await button.evaluate((node) => node.style.removeProperty('background-color'));
      await example.evaluate((node) => node.style.removeProperty('--cm-button-padding-md'));
      await injected.evaluate((node) => node.remove());
    }
  }
}

async function checkReferenceCascade(page, adapter, sourceStyles, reference, negative) {
  const probe = (sources) =>
    page.evaluate(probeShowcaseCascade, {
      adapter,
      sourceStyles: sources,
      properties: measuredProperties,
      inherited: inheritedProperties,
      reference,
    });
  const result = await probe(sourceStyles);
  assert(
    result.compared.some(([id]) => id?.startsWith('reference:')),
    'Reference page must expose public component regions',
  );
  if (negative) {
    const css = `${reference} { filter: opacity(.4); }`;
    const injected = await page.addStyleTag({ content: css });
    try {
      result.control = cascadeFailed(await probe([...sourceStyles, css]));
    } finally {
      await injected.evaluate((node) => node.remove());
    }
  }
  return result;
}

async function compareDataTable(page, packed, consumer, adapter, profile) {
  const id = 'data-table-raw-rows';
  const gallery = page.locator(`[data-showcase-example="${id}"]`);
  const canonical = await fixture(packed, consumer, adapter, profile, id, { behavior: 'true' });
  const observed = [];
  for (const root of [gallery, canonical]) {
    const sort = root.locator('button[data-cm-data-table-sort="profile.name"]');
    const header = sort.locator('xpath=ancestor::th');
    const names = root.locator('tbody td[data-cm-data-table-column="profile.name"]');
    const before = await names.allTextContents();
    await sort.press('Enter');
    const ascending = await names.allTextContents();
    const direction = await header.getAttribute('aria-sort');
    const focused = await sort.evaluate((button) => button === document.activeElement);
    observed.push({ before, ascending, direction, focused });
  }
  const expected = {
    before: ['Zephyr', 'Apollo', 'Luna'],
    ascending: ['Apollo', 'Luna', 'Zephyr'],
    direction: 'ascending',
    focused: true,
  };
  return {
    id,
    observed,
    expected,
    passed: observed.every((entry) => JSON.stringify(entry) === JSON.stringify(expected)),
  };
}

async function checkPublicCssModes(page, consumer) {
  const checks = [];
  for (const mode of ['linked', 'component', 'historical']) {
    await ready(page, new URL(`${mode}.html`, consumer).href, `#${mode}[data-fixture-ready]`);
    const result = await page.evaluate((mode) => {
      const root = document.getElementById(mode);
      const button = getComputedStyle(root.querySelector('.cm-button'));
      const layout = getComputedStyle(root.querySelector('.cm-container'));
      const hasPalette = (rules) =>
        [...rules].some(
          (rule) =>
            rule.selectorText?.includes('.cm-command-palette') ||
            (rule.styleSheet && hasPalette(rule.styleSheet.cssRules)) ||
            (rule.cssRules && hasPalette(rule.cssRules)),
        );
      const tokens = getComputedStyle(document.documentElement);
      return {
        mode,
        buttonDisplay: button.display,
        border: button.borderTopWidth,
        buttonPadding: button.paddingInlineStart,
        buttonFont: button.fontFamily,
        containerMaxSize: layout.maxInlineSize,
        publicToken: tokens.getPropertyValue('--cm-space-4').trim(),
        completeStyles: [...document.styleSheets].some((sheet) => hasPalette(sheet.cssRules)),
      };
    }, mode);
    assert.equal(result.buttonDisplay, 'inline-flex', `${mode}: published Button CSS`);
    assert(Number.parseFloat(result.border) > 0 && Number.parseFloat(result.buttonPadding) > 0, `${mode}: Button box`);
    if (mode === 'component') {
      assert.equal(result.containerMaxSize, 'none', 'Button subpath must not include Layouts Container CSS');
    } else {
      assert(Number.parseFloat(result.containerMaxSize) > 0, `${mode}: Layouts Container CSS`);
    }
    assert(result.publicToken, `${mode}: public token stylesheet`);
    assert.equal(
      result.completeStyles,
      mode === 'linked',
      `${mode}: full CSS must stay isolated from the single-component and historical routes`,
    );
    checks.push(result);
  }
  return checks;
}

async function checkLayoutRecipes(page, replay, replayOrigin, adapter, origin, sources, profile) {
  const commonLinks = await page
    .locator('[data-showcase-recipe-sources] .showcase-recipe-source-link')
    .evaluateAll((links) => links.map((link) => link.href));
  const entries = await page.locator('[data-showcase-recipe]').evaluateAll((regions) =>
    regions.map((region) => {
      const frame = region.querySelector('iframe.layout-preview__frame');
      if (frame) frame.loading = 'eager';
      return {
        recipe: region.dataset.showcaseRecipe,
        frame: frame?.getAttribute('src'),
        html: frame?.getAttribute('srcdoc'),
        title: frame?.title,
        links: [...region.querySelectorAll('.showcase-recipe-source-link')].map((link) => link.href),
      };
    }),
  );
  assert.deepEqual(entries.map(({ recipe }) => recipe).sort(), Object.keys(layoutRecipes).sort());
  const records = [];
  for (const { recipe, frame, html, title, links } of entries) {
    assert(title, `${recipe}: documented iframe title is missing`);
    if (adapter === 'vue') {
      const url = new URL(frame, origin);
      assert.equal(url.origin, new URL(origin).origin);
      assert.equal(url.pathname, '/layout-example.html');
      assert.equal(url.searchParams.get('layout'), recipe);
    } else {
      assert(html, `${recipe}: inline HTML is missing`);
    }
    const linksByPath = new Map(
      [...commonLinks, ...links].map((link) => {
        const url = new URL(link);
        assert.equal(url.origin, new URL(origin).origin);
        assert(url.pathname.startsWith('/recipe-source/'), `Unexpected recipe source URL ${link}`);
        return [url.pathname.slice('/recipe-source/'.length), url.href];
      }),
    );
    const files = [...recipeSources.shared, ...recipeSources[adapter]].map((source) => `${source}.txt`);
    if (adapter === 'vanilla') files.push(`${recipe}.html.txt`);
    assert.equal(commonLinks.length + links.length, files.length, `${recipe}: duplicate or missing recipe source link`);
    assert.deepEqual([...linksByPath.keys()].sort(), files.sort(), `${recipe}: recipe source files`);
    for (const [path, url] of linksByPath) {
      if (!sources.has(url)) {
        const response = await page.request.get(url);
        try {
          assert(response.ok(), `Unable to read recipe source ${url}: ${response.status()}`);
          const expected =
            path === `${recipe}.html.txt` ? html : await readFile(join(repository, path.slice(0, -4)), 'utf8');
          assert.equal(await response.text(), expected, `Published recipe source must match ${path}`);
          sources.add(url);
        } finally {
          await response.dispose();
        }
      }
    }
    const preview = page.locator(`[data-showcase-recipe="${recipe}"] iframe.layout-preview__frame`);
    await preview.scrollIntoViewIfNeeded();
    const document = preview.contentFrame();
    const component = document.locator(layoutRecipes[recipe]).first();
    await component.waitFor({ state: 'visible' });
    await preview.locator('xpath=self::iframe[@data-preview-ready]').waitFor({ state: 'attached' });
    assert.equal(
      await document.locator('html').getAttribute('data-cm-theme'),
      profile.theme,
      `${recipe}: preview theme`,
    );
    const observed = await component.evaluate(async (element) => {
      await element.ownerDocument.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return {
        viewport: [innerWidth, innerHeight],
        content: element.textContent.trim().replace(/\s+/gu, ' ').slice(0, 160),
      };
    });
    assert(observed.content.length > 0, `${recipe}: component did not render meaningful content`);
    const record = { recipe, title, source: frame, sourceFiles: files, ...observed };
    const control =
      recipe === 'error-layout' && profile.viewport === 'desktop' && profile.theme === 'light' && profile.dir === 'ltr';
    record.replay = await comparePublishedLayout(replay, replayOrigin, adapter, recipe, profile, document, control);
    record.viewport = record.replay.viewport;
    if (recipe === 'admin-shell' && profile.dir === 'ltr') {
      const table = document.getByRole('table', { name: 'Warehouse availability' });
      const pagination = document.getByRole('navigation', { name: 'Table pagination' });
      const items = table.locator('tbody tr:visible td:nth-child(4)');
      const first = await items.allTextContents();
      assert.deepEqual(first, ['24', '0', '7', '31', '16', '4', '12', '18', '22', '9']);
      const viewport = table.locator('..');
      assert.equal(await viewport.getAttribute('tabindex'), '0');
      if (profile.viewport === 'mobile') {
        const position = () =>
          viewport.evaluate((element) => ({
            left: element.scrollLeft,
            width: element.scrollWidth - element.clientWidth,
            frameX: window.scrollX,
            pageX: window.parent.scrollX,
            focused: document.activeElement === element,
          }));
        const initial = await position();
        assert(initial.width > 0, 'Warehouse table needs horizontal scrolling in the narrow recipe');
        await viewport.press('ArrowRight');
        const right = await position();
        assert(right.left > initial.left, 'Warehouse ArrowRight scrolls the table');
        assert.deepEqual(right, { ...initial, left: right.left, focused: true });
        await viewport.press('ArrowLeft');
        assert.deepEqual(await position(), { ...initial, focused: true });
      }
      await pagination.getByRole('button', { name: 'Next page' }).press('Enter');
      await pagination.getByText('11-15 of 15', { exact: true }).waitFor();
      const second = await items.allTextContents();
      assert.deepEqual(second, ['14', '36', '5', '27', '48']);
      await pagination.getByRole('button', { name: 'Previous page' }).press('Enter');
      await pagination.getByText('1-10 of 15', { exact: true }).waitFor();
      assert.deepEqual(await items.allTextContents(), first);
      assert(await pagination.locator('[aria-current="page"]').evaluate((node) => node === document.activeElement));
      record.warehouse = { first, second, caption: await table.locator('caption').textContent() };
    }
    if (recipe === 'document-layout' && profile.viewport === 'desktop' && profile.dir === 'ltr') {
      const frameDocument = await (await preview.elementHandle()).contentFrame();
      const label = `${adapter} ${recipe}`;
      record.wheel = await checkDocumentLayoutWheel(page, preview, frameDocument, label);
      if (profile.theme === 'light' && record.wheel.keyboard.forwardEntry) {
        const transparentAncestor = await page.addStyleTag({
          content:
            '#demo-document-layout:has(.layout-preview__viewport[data-cm-focus-within]) { opacity: 0 !important; }',
        });
        try {
          await assert.rejects(
            checkDocumentLayoutFocus(page, preview, frameDocument, label),
            /the iframe entry stop has a visible keyboard focus indicator \(Tab\)/,
          );
          record.wheel.rejectedTransparentFrameEntry = true;
        } finally {
          await transparentAncestor.evaluate((node) => node.remove());
        }
      }
      if (profile.theme === 'light') {
        const content = document.getByRole('region', { name: 'Document content', exact: true });
        const tabindex = await content.getAttribute('tabindex');
        const style = await content.getAttribute('style');
        try {
          await content.evaluate((node) => node.style.setProperty('outline', 'none'));
          await assert.rejects(
            checkDocumentLayoutFocus(page, preview, frameDocument, label),
            /document content has a visible keyboard focus indicator/,
          );
          await content.evaluate((node, previous) => {
            if (previous === null) node.removeAttribute('style');
            else node.setAttribute('style', previous);
            node.tabIndex = -1;
          }, style);
          await assert.rejects(
            checkDocumentLayoutFocus(page, preview, frameDocument, label),
            /Tab reaches Document content within two steps|the iframe entry stop has a visible keyboard focus indicator/,
          );
          record.wheel.rejectedHiddenIndicator = true;
          record.wheel.rejectedUnreachableContent = true;
        } finally {
          await content.evaluate(
            (node, previous) => {
              if (previous.style === null) node.removeAttribute('style');
              else node.setAttribute('style', previous.style);
              if (previous.tabindex === null) node.removeAttribute('tabindex');
              else node.setAttribute('tabindex', previous.tabindex);
            },
            { style, tabindex },
          );
        }
      }
    }
    record.errors = await document.locator('html').evaluate(() => window.showcaseParityFrameErrors);
    assert.deepEqual(record.errors, [], `${recipe}: uncaught browser errors`);
    records.push(record);
  }
  return records;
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
    // WebKit can activate a button with the pointer without giving it DOM focus.
    await launcher.evaluate((node) => node.blur());
    await launcher.click();
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: 'Keep project', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    const restoredAfterPointer = await launcher.evaluate((node) => node === document.activeElement);
    checks.push({ focused, restored, restoredAfterPointer });
  }
  return {
    recipe: 'confirm-dialog',
    checks,
    passed: checks.every(
      ({ focused, restored, restoredAfterPointer }) => focused === 'Archive' && restored && restoredAfterPointer,
    ),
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

async function checkShellOffsetControls(page, adapter, sourceStyles) {
  const shell = page.locator('.cm-app-shell[data-cm-controller~="shell-metrics"]').first();
  const other = page.locator('.showcase-content');
  const offset = '--cm-sticky-header-offset';
  const actual = await shell.evaluate((node, name) => node.style.getPropertyValue(name).trim(), offset);
  assert(actual, 'The shell offset negative controls require an existing metric');
  const probe = (styles = sourceStyles) =>
    page.evaluate(probeShowcaseCascade, {
      adapter,
      sourceStyles: styles,
      properties: measuredProperties,
      inherited: inheritedProperties,
      caseId: 'button-default',
    });
  const baseline = await probe();
  assert(!cascadeFailed(baseline) && baseline.shellMetrics.length === 1, 'Expected one validated Showcase shell');
  const results = {};
  for (const [key, target, value] of [
    ['invalidOwnerOffset', shell, '901px'],
    ['misplacedInlineOffset', other, actual],
  ]) {
    const style = await target.getAttribute('style');
    try {
      await target.evaluate((node, [name, value]) => node.style.setProperty(name, value), [offset, value]);
      const measurement = await probe();
      results[key] =
        cascadeFailed(measurement) && measurement.inlinePaint.some(({ properties }) => properties.includes(offset));
    } finally {
      await target.evaluate((node, previous) => {
        if (previous === null) node.removeAttribute('style');
        else node.setAttribute('style', previous);
      }, style);
    }
  }
  const selectors = ['.cm-app-shell[data-cm-controller~="shell-metrics"]', '.showcase-content'];
  const css = selectors.map((selector) => `${selector} { ${offset}: ${actual}; }`).join('\n');
  const injected = await page.addStyleTag({ content: css });
  try {
    const measurement = await probe([...sourceStyles, css]);
    results.importedOffsets = cascadeFailed(measurement) && measurement.privateOffsets.length === selectors.length;
  } finally {
    await injected.evaluate((node) => node.remove());
  }
  return results;
}

async function negativeControls(page, packed, consumer, adapter, profile, privateStyles, engine) {
  const mutation = await page.evaluate(probeShowcaseCascade, {
    adapter,
    sourceStyles: privateStyles,
    properties: measuredProperties,
    inherited: inheritedProperties,
    negative: true,
  });
  const inherited = mutation.mismatches.some(({ sample }) =>
    sample.some(({ styleChanges }) => styleChanges.some(([name]) => name === 'font-family' || name === 'color')),
  );
  const geometry = mutation.mismatches.some(({ sample }) => sample.some((entry) => entry.geometry));
  const paint = await compareDirect(page, packed, consumer, adapter, profile, 'button-default', {
    pixelName: `${engine}-negative-painted-button`,
    changePacked: (root) =>
      root.locator('.cm-button').evaluate((button) => {
        button.style.backgroundColor = 'magenta';
      }),
  });
  const visual = directFailed(paint) && paint.pixels?.count > 0;
  const trigger = page.locator('[data-showcase-example="accordion-default"] .cm-accordion__trigger').first();
  await trigger.evaluate((el) =>
    el.addEventListener('click', (event) => event.stopImmediatePropagation(), { capture: true, once: true }),
  );
  const behavior = !(await compareInteraction(page, packed, consumer, adapter, profile, interactionCases[0])).passed;
  const missingPublicCss = directFailed(
    await compareDirect(page, packed, consumer, adapter, profile, 'button-default', {
      changePacked: (root) =>
        root.evaluate(() => {
          const sheet = [...document.styleSheets].find((candidate) =>
            [...candidate.cssRules].some((rule) => rule.cssText.includes('.cm-button')),
          );
          if (!sheet) throw new Error('Packed Button stylesheet not present at the start of the negative control');
          sheet.disabled = true;
        }),
    }),
  );
  const states = await checkButtonStates(page, adapter, privateStyles, true);
  const interactivePaint = Object.values(states).every(
    (state) =>
      cascadeFailed(state) &&
      state.inlinePaint.some(({ properties }) => properties.includes('background-color')) &&
      state.inlinePaint.some(({ properties }) => properties.includes('--cm-button-padding-md')) &&
      state.mismatches.some(({ sample }) =>
        sample.some(({ styleChanges }) => styleChanges.some(([property]) => property === 'text-shadow')),
      ),
  );
  const opacityCss = '[data-showcase-example="popover-default"] { opacity: .4; }';
  const injected = await page.addStyleTag({ content: opacityCss });
  let overlayCompositing;
  try {
    const state = await compareInteraction(page, packed, consumer, adapter, profile, interactionCases[2], [
      ...privateStyles,
      opacityCss,
    ]);
    overlayCompositing = !state.passed && state.tests[0]?.cascade?.stacking.length > 0;
  } finally {
    await injected.evaluate((node) => node.remove());
  }
  return { inherited, geometry, visual, behavior, missingPublicCss, interactivePaint, overlayCompositing };
}

async function checkEngine(engine, consumer, showcases, replayOrigin, privateStyles, publicIcons) {
  const browser = await engines[engine].launch({
    executablePath: engine === 'chromium' ? process.env.SHOWCASE_CHROME || undefined : undefined,
  });
  const result = { name: engine, version: browser.version(), measurements: [], warnings: [], timingsMs: {} };
  const measure = (stage, action) => timed(stage, action, result.timingsMs);
  reports.engines.push(result);
  const disclosedSources = new Set();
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
              window.showcaseParityFrameErrors = [];
              window.addEventListener('error', (event) => {
                if (event.message) window.showcaseParityFrameErrors.push(event.message);
              });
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
                if (/ResizeObserver loop/iu.test(message.text())) pageErrors.push(message.text());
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
                await measure('openCore', () => ready(page, origin, '[data-showcase-example]'));
                const selected = await page.locator('html').getAttribute('data-cm-theme');
                assert.equal(selected, theme, 'Showcase did not use the measured theme');
                row.core = await measure('coreCascade', async () => {
                  const widthEditor = page.locator('details[data-showcase-width-controls]');
                  const wasOpen = await widthEditor.evaluate((details) => details.open);
                  // Measure the editor in its rendered state. Firefox can resolve used grid tracks
                  // during a style flush even when the containing disclosure is closed.
                  await widthEditor.evaluate((details) => {
                    details.open = true;
                  });
                  try {
                    return await page.evaluate(probeShowcaseCascade, {
                      adapter,
                      sourceStyles: privateStyles,
                      properties: measuredProperties,
                      inherited: inheritedProperties,
                    });
                  } finally {
                    await widthEditor.evaluate((details, open) => {
                      details.open = open;
                    }, wasOpen);
                  }
                });
                assert(row.core.compared.length > 200, 'Showcase core example inventory is incomplete');
                row.direct = [];
                const observed = new Set();
                const compareCatalogue = async (frames = new Map()) => {
                  const caseIds = await page
                    .locator('[data-showcase-canonical]')
                    .evaluateAll((markers) => markers.map((marker) => marker.dataset.showcaseCanonical));
                  for (const id of [...caseIds, ...frames.keys()]) {
                    const slug = casesById.get(id)?.componentSlug;
                    assert(slug, `Showcase canonical marker references unknown case ${id}`);
                    assert(!observed.has(slug), `Showcase has multiple designated canonical samples for ${slug}`);
                    observed.add(slug);
                    const fullCatalogProfile = name === 'desktop' && dir === 'ltr';
                    if (!fullCatalogProfile && !prioritySlugs.has(slug)) continue;
                    const capture = (slug === 'input' && dir === 'ltr') || (fullCatalogProfile && painted.has(slug));
                    const frame = frames.get(id);
                    const outerViewport = frame ? packed.viewportSize() : null;
                    try {
                      if (frame) {
                        const viewport = await frame.evaluate(() => ({ width: innerWidth, height: innerHeight }));
                        await packed.setViewportSize(viewport);
                      }
                      row.direct.push(
                        await compareDirect(page, packed, consumer, adapter, profile, id, {
                          frame,
                          pixelName: capture ? identity.replaceAll('/', '-') + '-' + id : undefined,
                        }),
                      );
                    } catch (error) {
                      row.direct.push({ id, slug, error: error.message, mismatches: [] });
                    } finally {
                      if (outerViewport) await packed.setViewportSize(outerViewport);
                    }
                  }
                };
                await measure('directComponents', compareCatalogue);
                if (dir === 'ltr' && name === 'desktop') {
                  row.buttonStates = await checkButtonStates(page, adapter, privateStyles);
                  row.interactions = [];
                  for (const contract of interactionCases) {
                    row.interactions.push(
                      await compareInteraction(page, packed, consumer, adapter, profile, contract, privateStyles),
                    );
                  }
                  try {
                    row.interactions.push(await compareDataTable(page, packed, consumer, adapter, profile));
                  } catch (error) {
                    row.interactions.push({ id: 'data-table-raw-rows', error: error.message, passed: false });
                  }
                  if (theme === 'light')
                    row.shellControls = await checkShellOffsetControls(page, adapter, privateStyles);
                  if (theme === 'light' && adapter === 'vue') {
                    row.controls = await negativeControls(
                      page,
                      packed,
                      consumer,
                      adapter,
                      profile,
                      privateStyles,
                      engine,
                    );
                    row.cssModes = await checkPublicCssModes(packed, consumer);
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
                await Promise.all([page, packed].map((target) => target.addInitScript(initializeRecipeDirection, dir)));
                await measure('openLayouts', () =>
                  ready(page, new URL('layouts/', origin).href, 'iframe.layout-preview__frame'),
                );
                const frames = await layoutContractFrames(page);
                await measure('directComponents', () => compareCatalogue(frames));
                await measure('layoutCascade', async () => {
                  const options = {
                    adapter,
                    sourceStyles: privateStyles,
                    properties: measuredProperties,
                    inherited: inheritedProperties,
                  };
                  row.layouts = await page.evaluate(probeShowcaseCascade, options);
                  row.layoutComponents = [];
                  for (const [id, frame] of frames) {
                    const probe = await frame.evaluate(probeShowcaseCascade, options);
                    assert.deepEqual(
                      probe.compared.map(([name]) => name),
                      [`canonical:${id}`],
                    );
                    row.layoutComponents.push(probe);
                  }
                });
                const outerViewport = packed.viewportSize();
                try {
                  row.recipes = await measure('layoutRecipes', () =>
                    checkLayoutRecipes(page, packed, replayOrigin, adapter, origin, disclosedSources, profile),
                  );
                } finally {
                  await packed.setViewportSize(outerViewport);
                }
                assert.equal(
                  row.core.excluded.length + row.layouts.excluded.length,
                  0,
                  'Public component examples cannot be inside an application recipe',
                );
                assert.equal(await page.locator('[data-showcase-recipe] [data-showcase-contract-frame]').count(), 0);
                await ready(page, new URL('colors/', origin).href, '#contrast-matrix');
                row.colorComponents = await checkReferenceCascade(
                  page,
                  adapter,
                  privateStyles,
                  colorComponents,
                  Boolean(row.controls),
                );
                row.colors = await page
                  .locator('[data-contrast-foreground][data-contrast-background]')
                  .evaluateAll((samples) =>
                    samples.map((sample) => {
                      const { contrastForeground: foreground, contrastBackground: background } = sample.dataset;
                      const tokens = getComputedStyle(sample);
                      const probe = document.createElement('span');
                      probe.style.color = `var(${foreground})`;
                      probe.style.backgroundColor = `var(${background})`;
                      sample.append(probe);
                      try {
                        const color = getComputedStyle(probe);
                        return [
                          foreground,
                          background,
                          tokens.getPropertyValue(foreground).trim() ? color.color : '',
                          tokens.getPropertyValue(background).trim() ? color.backgroundColor : '',
                          sample.closest('[data-cm-theme]').dataset.cmTheme,
                        ];
                      } finally {
                        probe.remove();
                      }
                    }),
                  );
                assert(
                  row.colors.length > 0 && row.colors.every(([, , foreground, background]) => foreground && background),
                  'Showcase color-reference samples must resolve public token values',
                );
                await ready(packed, new URL('linked.html', consumer).href, '#linked[data-fixture-ready]');
                const tokens = await packed.evaluate(
                  (samples) =>
                    samples.map(([foreground, background, , , theme]) => {
                      const target = document.createElement('div');
                      target.dataset.cmTheme = theme;
                      target.style.color = `var(${foreground})`;
                      target.style.backgroundColor = `var(${background})`;
                      document.body.append(target);
                      try {
                        const style = getComputedStyle(target);
                        return [
                          style.getPropertyValue(foreground).trim() ? style.color : '',
                          style.getPropertyValue(background).trim() ? style.backgroundColor : '',
                        ];
                      } finally {
                        target.remove();
                      }
                    }),
                  row.colors,
                );
                assert.deepEqual(
                  row.colors.map(([, , foreground, background]) => [foreground, background]),
                  tokens,
                  'Showcase color reference must agree with installed public CSS',
                );
                await ready(page, new URL('icons/', origin).href, '[data-icon-name]');
                await measure('directComponents', compareCatalogue);
                row.iconNames = await page.locator('[data-icon-name]').evaluateAll((entries) =>
                  entries.map((entry) => ({
                    name: entry.dataset.iconName,
                    hasGeometry: Boolean(
                      entry.querySelector('svg :is(path, circle, rect, polygon, polyline, line, use)'),
                    ),
                  })),
                );
                assert(
                  row.iconNames.every(({ hasGeometry }) => hasGeometry),
                  'Every public icon row must render SVG geometry',
                );
                assert.deepEqual(
                  row.iconNames.map(({ name }) => name).sort(),
                  publicIcons,
                  'Installed public icon names',
                );
                row.icons = await measure('iconCascade', () =>
                  checkReferenceCascade(page, adapter, privateStyles, iconComponents, Boolean(row.controls)),
                );
                row.catalogue = {
                  matched: [...observed].sort(),
                  missing: knownSlugs.filter((slug) => !observed.has(slug)),
                };
              } catch (error) {
                row.error = error.message;
                if (error.readiness) row.readinessFailure = error.readiness;
                console.error(`[showcase-consumer-parity] ${identity}: ${error.message}`);
              } finally {
                page.off('pageerror', collectWarning);
                packed.off('pageerror', collectWarning);
                page.off('console', collectConsole);
                packed.off('console', collectConsole);
                for (const warning of new Set(pageErrors))
                  result.warnings.push({ identity, type: 'pageerror', warning });
                row.pageErrors = [...new Set(pageErrors)];
              }
              if (
                row.error ||
                row.pageErrors?.length ||
                [
                  row.core,
                  row.layouts,
                  row.colorComponents,
                  row.icons,
                  ...(row.layoutComponents ?? []),
                  ...Object.values(row.buttonStates ?? {}),
                ].some((probe) => probe && cascadeFailed(probe)) ||
                row.colorComponents?.control === false ||
                row.icons?.control === false ||
                row.recipes?.some(
                  ({ replay }) =>
                    replay.count > 0 ||
                    (replay.control && (!replay.control.colorDriftDetected || !replay.control.restored)),
                ) ||
                row.catalogue?.missing.length ||
                row.direct?.some(directFailed) ||
                row.interactions?.some(({ passed }) => !passed) ||
                row.documentedRecipes?.some(({ passed }) => !passed) ||
                (row.shellControls && Object.values(row.shellControls).some((observed) => !observed)) ||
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
    reports.canonicalPackedChrome = await timed('canonicalPackedChrome', async () => {
      const results = [];
      for (const behavior of [false, true]) {
        const file = join(artifactDirectory, `packed-${behavior ? 'behavior' : 'visual'}.json`);
        try {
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
          results.push({ file, summary: stdout.trim().split('\n').at(-1) });
        } catch (error) {
          results.push({
            file,
            failure: error.message.split('\n')[0],
            code: error.code ?? null,
            signal: error.signal ?? null,
            stderr: error.stderr?.trim().slice(-4096) ?? '',
          });
        }
      }
      return results;
    });
    if (reports.canonicalPackedChrome.some(({ failure }) => failure)) reports.findings.push('canonicalPackedChrome');
  }
  const vueOutput = join(temporary, 'showcase-vue');
  const vanillaOutput = join(temporary, 'showcase-vanilla');
  await timed('showcaseBuilds', () =>
    Promise.all([
      run(
        'npm',
        [
          'run',
          'build',
          '-w',
          '@codemonster-ru/ui-showcase-example',
          '--',
          '--mode',
          'consumer-parity',
          '--outDir',
          vueOutput,
        ],
        { cwd: repository },
      ),
      run(process.execPath, ['scripts/build/build-vanilla.mjs', '--contract-fixtures', vanillaOutput], {
        cwd: repository,
      }),
    ]),
  );
  const publicIcons = await fetch(new URL('linked/icons.json', consumer.url)).then((response) => response.json());
  const vue = await serveVisualOutput(vueOutput);
  services.push(vue);
  const vanilla = await serveVisualOutput(vanillaOutput);
  services.push(vanilla);
  const showcases = { vue: vue.url, vanilla: vanilla.url };
  const recipeReplay = await timed('publishedRecipeReplay', () =>
    preparePublishedLayoutReplay(consumer.installation, showcases, Object.keys(layoutRecipes)),
  );
  services.push(recipeReplay);
  reports.publishedRecipeSources = recipeReplay.sources;
  await timed('liveBrowsers', async () => {
    for (const engine of selectedEngines) {
      await timed(engine, () =>
        checkEngine(engine, consumer.url, showcases, recipeReplay.url, privateStyles, publicIcons),
      );
    }
  });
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
