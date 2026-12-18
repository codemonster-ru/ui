import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { build as bundle } from 'esbuild';
import { build as buildBrowserFixture } from 'vite';
import { serveVisualOutput } from './packed-visual-consumer.mjs';

const manifestPath = 'examples/shared/showcase-layout-source.json';
const vueInputs = [
  'examples/ui-showcase/layout-example.html',
  'examples/ui-showcase/src/layout-example.ts',
  'examples/ui-showcase/src/LayoutExample.vue',
];
const vanillaInputs = ['examples/vanilla/layout-example.js', 'examples/vanilla/runtime.mjs'];
const properties = [
  'display',
  'visibility',
  'color',
  'background-color',
  'background-image',
  'opacity',
  'text-shadow',
  'box-shadow',
  'filter',
  'clip-path',
  'mask-image',
  'fill',
  'stroke',
  'border-top-width',
  'border-top-color',
  'border-radius',
  'font-family',
  'font-weight',
  'font-size',
  'line-height',
  'padding',
  'margin',
  'gap',
  'align-items',
  'justify-content',
  'overflow-x',
  'white-space',
  'position',
];

export async function preparePublishedLayoutReplay(installation, showcases, slugs) {
  // The package-only consumer has already been built. This separate project adds the published
  // application recipe to the same verified installation, with its own source and output.
  const project = join(installation, 'published-recipe-replay');
  const output = join(project, 'output');
  const sources = [];
  async function fetchSource(adapter, file) {
    const url = new URL(`recipe-source/${file}.txt`, showcases[adapter]);
    const response = await fetch(url, { redirect: 'error' });
    assert(response.ok, `Unable to read published ${adapter} recipe source ${file}: HTTP ${response.status}`);
    const body = Buffer.from(await response.arrayBuffer());
    sources.push({ adapter, file, sha256: createHash('sha256').update(body).digest('hex') });
    return body;
  }
  async function stage(adapter, file, path) {
    const body = await fetchSource(adapter, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  const manifest = JSON.parse(await fetchSource('vue', manifestPath));
  assert(Array.isArray(manifest.shared) && Array.isArray(manifest.vue) && Array.isArray(manifest.vanilla));
  const shared = manifest.shared.filter((file) => file !== 'examples/ui-showcase/README.md' && file !== manifestPath);
  assert(shared.every((file) => /^examples\/shared\/[\w.-]+\.(?:css|js|mjs|mts|svg)$/u.test(file)));
  assert(
    vueInputs.every((file) => manifest.vue.includes(file)),
    'Vue replay inputs must be declared as public',
  );
  assert(
    vanillaInputs.every((file) => manifest.vanilla.includes(file)),
    'Vanilla replay inputs must be declared as public',
  );

  const vanilla = join(output, 'vanilla');
  await Promise.all([
    ...[...vueInputs, ...shared].map((file) => stage('vue', file, join(project, file))),
    ...slugs.map((slug) => stage('vanilla', `${slug}.html`, join(vanilla, `${slug}.html`))),
    ...[...shared.filter((file) => !file.endsWith('.mts')), ...vanillaInputs].map((file) =>
      stage('vanilla', file, join(vanilla, basename(file))),
    ),
  ]);

  const vueRoot = join(project, 'examples/ui-showcase');
  await Promise.all([
    buildBrowserFixture({
      configFile: false,
      root: vueRoot,
      base: './',
      plugins: [
        vue(),
        {
          name: 'published-recipe-replay-boundary',
          generateBundle() {
            for (const id of this.getModuleIds()) {
              if (
                isAbsolute(id) &&
                !id.startsWith(project + sep) &&
                !id.startsWith(join(installation, 'node_modules') + sep)
              ) {
                throw new Error(`Recipe resolved outside its published source and installed dependencies: ${id}`);
              }
            }
          },
        },
      ],
      logLevel: 'error',
      build: {
        outDir: join(output, 'vue'),
        emptyOutDir: true,
        rollupOptions: { input: join(vueRoot, 'layout-example.html') },
      },
    }),
    bundle({
      absWorkingDir: project,
      entryPoints: [join(vanilla, 'runtime.mjs')],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      outfile: join(vanilla, 'runtime.js'),
    }),
    bundle({
      absWorkingDir: project,
      stdin: {
        contents: [
          '@codemonster-ru/ui-tokens/tokens.css',
          '@codemonster-ru/ui-tokens/breakpoints.css',
          '@codemonster-ru/ui-css/fonts.css',
          '@codemonster-ru/ui-css/styles.css',
          '@codemonster-ru/ui-utilities/utilities.css',
        ]
          .map((entry) => `@import "${entry}";`)
          .join('\n'),
        resolveDir: project,
        loader: 'css',
      },
      outfile: join(vanilla, 'css/preview.css'),
      bundle: true,
      loader: { '.woff2': 'file' },
    }),
  ]);

  return {
    ...(await serveVisualOutput(output)),
    sources: sources.sort((a, b) => a.adapter.localeCompare(b.adapter) || a.file.localeCompare(b.file)),
  };
}

async function snapshot(root) {
  return root.evaluate(async (element, properties) => {
    await document.fonts.ready;
    await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode()));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const box = element.getBoundingClientRect();
    return [element, ...element.querySelectorAll('*')].flatMap((node) => {
      const style = getComputedStyle(node);
      if (!node.getClientRects().length || style.visibility === 'hidden') return [];
      const rect = node.getBoundingClientRect();
      return [
        {
          tag: node.localName,
          classes: [...node.classList].sort().join(' '),
          role: node.getAttribute('role'),
          label: node.getAttribute('aria-label'),
          current: node.getAttribute('aria-current'),
          expanded: node.getAttribute('aria-expanded'),
          text: [...node.childNodes]
            .filter((child) => child.nodeType === Node.TEXT_NODE)
            .map((child) => child.nodeValue.trim())
            .join(' ')
            .trim(),
          geometry: [rect.x - box.x, rect.y - box.y, rect.width, rect.height].map(
            (value) => Math.round(value * 16) / 16,
          ),
          paint: properties.map((property) => style.getPropertyValue(property)),
        },
      ];
    });
  }, properties);
}

function differences(actual, expected) {
  const sample = [];
  let count = 0;
  for (let index = 0; index < Math.max(actual.length, expected.length); index++) {
    const left = actual[index];
    const right = expected[index];
    if (JSON.stringify(left) === JSON.stringify(right)) continue;
    count++;
    if (sample.length === 5) continue;
    if (!left || !right) {
      sample.push({ index, actual: left?.tag, expected: right?.tag });
      continue;
    }
    const changed = Object.keys(left).filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]));
    const difference = { index, tag: left.tag, changed };
    if (changed.includes('paint')) {
      difference.paint = properties.filter((_, i) => left.paint[i] !== right.paint[i]);
    }
    sample.push(difference);
  }
  return { count, sample };
}

export function initializeRecipeDirection(direction) {
  if (document.documentElement) {
    document.documentElement.dir = direction;
    return;
  }
  const observer = new MutationObserver(() => {
    if (document.documentElement) {
      document.documentElement.dir = direction;
      observer.disconnect();
    }
  });
  observer.observe(document, { childList: true });
}

async function setDirection(root, direction) {
  const profile = await root.evaluate(async (element, direction) => {
    if (element.dir !== direction) {
      element.dir = direction;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }
    return { viewport: [innerWidth, innerHeight], direction: getComputedStyle(element).direction };
  }, direction);
  assert.equal(profile.direction, direction, 'Recipe render direction');
  return profile.viewport;
}

async function checkVanillaDocumentWithoutModule(context, url) {
  const page = await context.newPage();
  let moduleBlocked = false;
  try {
    await page.route(new URL('layout-example.js', url).href, (route) => {
      moduleBlocked = true;
      return route.abort();
    });
    const response = await page.goto(url.href, { waitUntil: 'load' });
    assert(response?.ok(), `Unable to open the Vanilla Document Layout fallback: HTTP ${response?.status()}`);
    assert(moduleBlocked, 'Vanilla Document Layout fallback must block the published module request');
    const content = page.locator('.cm-document-layout').getByText(/^Content paragraph 1\./u);
    const contentVisible = await content.isVisible();
    assert(contentVisible, 'Vanilla Document Layout content stays visible when its module fails to load');
    return { moduleBlocked, contentVisible };
  } finally {
    await page.close();
  }
}

export async function comparePublishedLayout(page, origin, adapter, recipe, profile, actualFrame, control) {
  const url = new URL(
    adapter === 'vue' ? `vue/layout-example.html?layout=${recipe}` : `vanilla/${recipe}.html`,
    origin,
  );
  // Firefox can miss a document-start RTL callback in a same-origin lazy iframe. Set the
  // requested direction on the live document and use its resulting viewport in the replay.
  const viewport = await setDirection(actualFrame.locator('html'), profile.dir);
  const [width, height] = viewport;
  await page.setViewportSize({ width, height });
  const response = await page.goto(url.href, { waitUntil: 'load' });
  assert(response?.ok(), `Unable to open replay recipe ${recipe}: HTTP ${response?.status()}`);
  const replayDocument = page.locator('html');
  assert.equal(await replayDocument.getAttribute('data-cm-theme'), profile.theme, `${recipe}: replay theme`);
  assert.deepEqual(await setDirection(replayDocument, profile.dir), viewport, `${recipe}: replay viewport`);
  const selector = `.cm-${recipe}`;
  const actual = actualFrame.locator(selector).first();
  const expected = page.locator(selector).first();
  await expected.waitFor({ state: 'visible' });
  const [actualNodes, expectedNodes] = await Promise.all([snapshot(actual), snapshot(expected)]);
  const result = {
    viewport,
    direction: profile.dir,
    visibleNodes: [actualNodes.length, expectedNodes.length],
    ...differences(actualNodes, expectedNodes),
  };
  if (control) {
    const heading = actual.locator('h1');
    const originalStyle = await heading.evaluate((node) => {
      const previous = node.getAttribute('style');
      node.style.setProperty('color', 'magenta', 'important');
      return previous;
    });
    let changed;
    try {
      changed = differences(await snapshot(actual), expectedNodes);
    } finally {
      await heading.evaluate((node, previous) => {
        if (previous === null) node.removeAttribute('style');
        else node.setAttribute('style', previous);
      }, originalStyle);
    }
    const restored = differences(await snapshot(actual), expectedNodes);
    result.control = {
      colorDriftDetected:
        changed.count > 0 && changed.sample.some(({ tag, paint }) => tag === 'h1' && paint?.includes('color')),
      restored: restored.count === 0,
    };
  }
  if (
    adapter === 'vanilla' &&
    recipe === 'document-layout' &&
    profile.viewport === 'desktop' &&
    profile.theme === 'light' &&
    profile.dir === 'ltr'
  ) {
    result.moduleFailure = await checkVanillaDocumentWithoutModule(page.context(), url);
  }
  return result;
}
