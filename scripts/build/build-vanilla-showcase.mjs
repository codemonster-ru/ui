import {
  renderShowcaseSectionRedirect,
  resolveShowcaseRoute,
  showcasePagePaths,
  showcaseSectionRedirects,
} from '../../examples/shared/showcase-catalog.mts';
import { showcaseRecipeBody, showcaseRecipes } from '../../examples/shared/showcase-recipes.mts';
import { coreShowcaseGroups } from '../../examples/shared/showcase-navigation.mts';
import { ShowcaseGroup, ShowcaseShell } from '../../examples/shared/showcase-shell.mts';
import { ShowcaseExampleGroup } from '../../examples/shared/ShowcaseExampleGroup.mts';
import { scopeShowcaseAttribute, showcaseExamplePrefix } from '../../examples/shared/showcase-inline.mjs';
import {
  confirmDialogExampleSections,
  showcaseComponentCases,
  showcasePanelExamples,
} from '../../examples/shared/showcase-cases.mts';
import {
  renderLayoutContractFrame,
  renderShowcaseCanonicalCase,
  renderShowcasePanel,
  selectShowcaseCanonicalCase,
  showcaseComponentTitle,
  showcaseExampleSections,
} from '../../examples/shared/showcase-render.mts';
import { renderToString } from 'vue/server-renderer';
import { createSSRApp, createStaticVNode, h } from 'vue';
import { CmButton, CmFieldset, CmIcon, CmRadio } from '@codemonster-ru/ui-vue';
import { moon, sun } from '@codemonster-ru/ui-icons';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { renderShowcaseTypography, typographyShowcaseSections } from '../../examples/shared/showcase-typography.mts';
import { parseFragment, serialize } from 'parse5';
import { LayoutRecipe, LayoutRecipeSources } from '../../examples/shared/showcase-layout-source.mts';
import {
  initialShellLayout,
  layoutExamples,
  layoutPreviewChoices,
  setupAsideChoices,
} from '../../examples/shared/showcase-layout-data.mts';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { collectComponentCases } from '../contracts/component-cases.mjs';
import { collectComponentManifests } from '../contracts/component-manifests.mjs';

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function page(title, content, script, { base = '', restoreScroll = true, documentation = false, recipe = null } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  ${restoreScroll ? '' : "<script>history.scrollRestoration = 'manual';</script>"}
  ${base ? `<base href="${base}" />` : ''}
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  ${documentation ? '<link rel="icon" type="image/svg+xml" href="./codemonster-logo-icon.svg" />' : '<link rel="icon" href="data:," />'}
  <link rel="stylesheet" href="./css/preview.css" />
  ${documentation ? '<link rel="stylesheet" href="./showcase-documentation.css" />' : ''}
  <script type="module" src="./${script}"></script>
</head>
<body>
  ${content}
  ${
    recipe
      ? `<script type="module">
    import { ${recipe.connector} } from './${recipe.file}.mjs';

    ${recipe.connector}(document.querySelector('${recipe.target}'));
  </script>`
      : ''
  }
</body>
</html>
`;
}

function scopeMarkup(node, prefix) {
  for (const attribute of node.attrs ?? []) {
    if (attribute.name === 'autofocus') attribute.name = 'data-autofocus';
    attribute.value = scopeShowcaseAttribute(attribute.name, attribute.value, prefix);
  }
  for (const child of node.childNodes ?? []) scopeMarkup(child, prefix);
  if (node.content) scopeMarkup(node.content, prefix);
}

const renderOptions = {
  avatar: './avatar.png',
  staticPreview: true,
  staticContent(html, prefix) {
    const fragment = parseFragment(html);
    scopeMarkup(fragment, prefix);
    return createStaticVNode(serialize(fragment), fragment.childNodes.length);
  },
};

function renderMarkup(render, idPrefix) {
  const app = createSSRApp({ render });
  if (idPrefix) app.config.idPrefix = idPrefix;
  return renderToString(app);
}

function findElement(node, matches) {
  if (matches(node)) return node;
  for (const child of node.childNodes ?? []) {
    const result = findElement(child, matches);
    if (result) return result;
  }
}

const attr = (node, name) => node.attrs?.find((attribute) => attribute.name === name);
const hasClass = (node, name) => attr(node, 'class')?.value.split(' ').includes(name);
const hide = (node) => node.attrs.push({ name: 'hidden', value: '' });

function hideOverflowTableRows(table) {
  const body = findElement(table, (node) => node.tagName === 'tbody');
  const pageSize = Number(attr(table, 'data-cm-data-table-page-size').value);
  body.childNodes
    .filter((node) => attr(node, 'data-cm-data-table-row'))
    .slice(pageSize)
    .forEach(hide);
  return pageSize;
}

async function renderLayoutExample(slug, renderView) {
  const fragment = await renderView('LayoutExample', { slug });
  const shell = findElement(fragment, (node) => attr(node, 'data-preview-shell'));
  if (shell) {
    for (const key of ['subheader', 'content-subheader']) {
      hide(findElement(shell, (node) => hasClass(node, `cm-${slug}__${key}`)));
    }
    const initialLayout = attr(shell, 'data-preview-shell').value;
    if (initialLayout === 'content') {
      const classes = attr(shell, 'class');
      classes.value = classes.value.replace(`cm-${slug}--sidebar-content-aside`, `cm-${slug}--${initialLayout}`);
      for (const key of ['sidebar', 'aside']) {
        hide(findElement(shell, (node) => hasClass(node, `cm-${slug}__${key}`)));
      }
    }
  }

  if (slug === 'admin-shell') {
    const table = findElement(fragment, (node) => attr(node, 'id')?.value === 'showcase-warehouse');
    const pageSize = hideOverflowTableRows(table);
    const totalRows = Number(attr(table, 'data-cm-data-table-total-rows').value);
    const summary = findElement(table, (node) => hasClass(node, 'cm-data-table__pagination-summary'));
    summary.childNodes[0].value = `1-${Math.min(pageSize, totalRows)} of ${totalRows}`;
  }
  return serialize(fragment);
}

export async function buildVanillaShowcase(contractsDirectory, output, includeContractFixtures) {
  const server = await createServer({
    root: resolve(import.meta.dirname, '../..'),
    configFile: false,
    plugins: [vue()],
    server: { middlewareMode: true, watch: null, ws: false },
  });
  try {
    await writeShowcase(contractsDirectory, output, includeContractFixtures, async (view, props = {}) => {
      const { default: component } = await server.ssrLoadModule(`/examples/ui-showcase/src/${view}.vue`);
      const markup = await renderMarkup(() => h(component, { staticPreview: true, ...props }), `showcase-${view}`);
      return parseFragment(markup);
    });
  } finally {
    await server.close();
  }
}

async function writeShowcase(contractsDirectory, output, includeContractFixtures, renderView) {
  const { cases, errors } = collectComponentCases(contractsDirectory);
  if (errors.length > 0) throw new Error(errors.join('\n'));

  const components = collectComponentManifests(contractsDirectory);
  const groups = JSON.parse(
    await readFile(new URL('../../examples/shared/showcase-groups.json', import.meta.url), 'utf8'),
  );
  const typography = await renderMarkup(() => renderShowcaseTypography('./core/'), 'showcase-typography');
  const bySlug = new Map(components.map(({ slug, manifest }) => [slug, manifest]));
  // Column Chooser and legacy Icon Button fixtures are rendered in their parent panels.
  const assigned = [...groups.flatMap(({ components }) => components), 'column-chooser'];
  if (
    new Set(assigned).size !== components.length ||
    assigned.length !== components.length ||
    assigned.some((slug) => !bySlug.has(slug))
  )
    throw new Error('Showcase groups must cover every component once.');

  const casesByComponent = Map.groupBy(cases, ({ componentSlug }) => componentSlug);
  const examples = new Map(
    assigned
      .filter((slug) => slug !== 'icon')
      .map((slug) => [
        slug,
        showcaseComponentCases(
          slug,
          casesByComponent.get(slug).map(({ data }) => data),
          bySlug.get(slug),
        ),
      ]),
  );
  const canonicalFixture = (slug) => selectShowcaseCanonicalCase(slug, casesByComponent.get(slug));
  const renderCanonicalSample = (slug) => {
    const { id, canonicalHtml } = canonicalFixture(slug);
    const html = canonicalHtml.replace('src="/avatar.png"', 'src="./avatar.png"');
    const content = renderOptions.staticContent(html, showcaseExamplePrefix(`canonical-${id}`));
    return renderShowcaseCanonicalCase(slug, id, content);
  };
  const renderContractFixture = (slug) => (includeContractFixtures ? renderCanonicalSample(slug) : null);
  const panelExamples = (slug) => showcasePanelExamples(slug, (component) => examples.get(component));
  const renderExamples = async (slug, heading = 'h3', before) => {
    const staticExamples = panelExamples(slug).map((example) => {
      if (example.id !== 'data-table-expansion') return example;
      // Vanilla needs the detail rows in the HTML even when they start collapsed.
      const defaultExpandedRowKeys = example.props.rows.map(({ id }) => id);
      return { ...example, props: { ...example.props, defaultExpandedRowKeys } };
    });
    const frame =
      before && includeContractFixtures
        ? page(
            `${showcaseComponentTitle(slug)} component example`,
            await renderMarkup(() => renderCanonicalSample(slug)),
            'layout-contract.js',
          )
        : null;
    const html = await renderMarkup(
      () =>
        renderShowcasePanel(slug, heading, staticExamples, renderOptions, before, () => [
          frame
            ? renderLayoutContractFrame(slug, canonicalFixture(slug).id, { srcdoc: frame })
            : renderContractFixture(slug),
          slug === 'data-table' ? renderContractFixture('column-chooser') : null,
        ]),
      `showcase-${slug}`,
    );
    if (slug !== 'data-table') return html;
    const fragment = parseFragment(html);
    const table = findElement(fragment, (node) => attr(node, 'data-showcase-client-pagination'));
    hideOverflowTableRows(table);
    const expansion = findElement(
      fragment,
      (node) => attr(node, 'data-showcase-example')?.value === 'data-table-expansion',
    );
    const expansionBody = findElement(expansion, (node) => node.tagName === 'tbody');
    for (const row of expansionBody.childNodes) {
      if (hasClass(row, 'cm-data-table__expanded-row')) hide(row);
      const button = findElement(row, (node) => attr(node, 'data-cm-data-table-expand'));
      if (!button) continue;
      attr(button, 'aria-expanded').value = 'false';
      attr(button, 'aria-label').value = attr(button, 'data-cm-data-table-expand-label').value;
    }
    return serialize(fragment);
  };
  const renderGroup = (id, title, children, { grid = false, divider = true } = {}) =>
    renderMarkup(() =>
      h(ShowcaseGroup, { id, title, grid, divider }, () => createStaticVNode(children.join('\n'), children.length)),
    );
  const layoutPreviews = new Map();
  await mkdir(join(output, 'recipe-source'), { recursive: true });
  await Promise.all(
    layoutExamples.map(async ({ slug, title, previewHeight, ...limits }) => {
      const content = await renderLayoutExample(slug, renderView);
      const frame = page(title, `<div data-layout-example="${slug}">${content}</div>`, 'layout-example.js');
      await writeFile(join(output, 'recipe-source', `${slug}.html.txt`), frame);
      const controls =
        slug === 'app-shell' || slug === 'document-layout'
          ? await renderView('LayoutRegionControls', { slug, layout: initialShellLayout, options: [] })
          : null;
      const renderPreview = () =>
        h(LayoutRecipe, { slug, showRenderedHtml: includeContractFixtures }, () => [
          h(
            CmFieldset,
            { id: `${slug}-preview-width`, label: 'Width', class: 'layout-preview__sizes', hidden: true },
            () =>
              h(
                'div',
                {
                  class:
                    'layout-preview__width-options cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4',
                },
                layoutPreviewChoices.map(({ value, label }) =>
                  h(CmRadio, {
                    name: `${slug}-width`,
                    value,
                    label,
                    size: 'sm',
                    modelValue: 'fit',
                    'data-preview-width': value,
                  }),
                ),
              ),
          ),
          slug === 'setup-layout'
            ? h(CmFieldset, { id: 'setup-preview-aside', label: 'Aside position', hidden: true }, () =>
                h(
                  'div',
                  { class: 'cm-flex cm-flex-wrap cm-items-center cm-justify-center cm-gap-4' },
                  setupAsideChoices.map(({ value, label }) =>
                    h(CmRadio, {
                      name: 'setup-preview-aside',
                      value,
                      label,
                      size: 'sm',
                      modelValue: 'left',
                      'data-setup-aside-control': '',
                    }),
                  ),
                ),
              )
            : null,
          controls && createStaticVNode(serialize(controls), controls.childNodes.length),
          h(
            'div',
            {
              class: 'layout-preview__viewport cm-table__scroll cm-surface cm-surface--subtle cm-focus-within-ring',
              role: 'region',
              'aria-label': `${title} preview viewport`,
              tabindex: 0,
            },
            [
              h('iframe', {
                class: 'layout-preview__frame cm-block cm-border-0 cm-focus-ring cm-w-full',
                title: `${title} preview`,
                height: previewHeight,
                'data-preview-max-height': 'maxPreviewHeight' in limits ? limits.maxPreviewHeight : undefined,
                loading: slug === 'admin-shell' ? 'eager' : 'lazy',
                'data-fit': '',
                'data-setup-preview-aside': slug === 'setup-layout' ? 'left' : undefined,
                'data-shell-preview-layout': controls ? initialShellLayout : undefined,
                'data-shell-preview-options': controls ? '' : undefined,
                srcdoc: frame,
              }),
            ],
          ),
        ]);
      layoutPreviews.set(slug, renderPreview);
    }),
  );
  const sections = new Map(
    await Promise.all(
      groups.map(async ({ id, title, components: slugs }) => {
        if (id === 'layouts') {
          const shellSlugs = new Set(layoutExamples.map(({ slug }) => slug));
          const primitives = slugs.filter((slug) => !shellSlugs.has(slug) && !slug.endsWith('-area'));
          const regions = slugs.filter((slug) => slug.endsWith('-area'));
          const shellPreviews = await Promise.all(
            layoutExamples.map(({ slug }) => renderExamples(slug, 'h3', layoutPreviews.get(slug))),
          );
          const [shellGroup, primitiveGroup, regionGroup, recipeSources] = await Promise.all([
            renderGroup('layout-shells', 'Application shells', shellPreviews, { divider: false }),
            Promise.all(primitives.map((slug) => renderExamples(slug))).then((items) =>
              renderGroup('layout-primitives', 'Layout primitives', items),
            ),
            Promise.all(regions.map((slug) => renderExamples(slug))).then((items) =>
              renderGroup('layout-components', 'Layout regions', items, { grid: true }),
            ),
            includeContractFixtures ? renderMarkup(() => h(LayoutRecipeSources, { adapter: 'vanilla' })) : '',
          ]);
          return [
            id,
            await renderMarkup(() =>
              h(
                'div',
                { class: 'layout-guide cm-flex cm-flex-col cm-gap-6' },
                createStaticVNode(`${shellGroup}${primitiveGroup}${regionGroup}${recipeSources}`, 4),
              ),
            ),
          ];
        }
        if (id === 'icons') {
          const gallery = serialize(await renderView('IconsShowcase', { staticPreview: undefined }));
          return [
            id,
            includeContractFixtures ? gallery + (await renderMarkup(() => renderContractFixture('icon'))) : gallery,
          ];
        }
        const typeSamples = id === 'actions' ? typography : '';
        const samples = await Promise.all(slugs.map((slug) => renderExamples(slug)));
        if (id === 'modals') samples.push(serialize(await renderView('ConfirmDialogExamples')));
        const componentGroup = await renderGroup(id, title, samples, { divider: id !== coreShowcaseGroups[0].id });
        return [id, `${typeSamples}${componentGroup}`];
      }),
    ),
  );

  const pages = {
    core: coreShowcaseGroups.map(({ id }) => sections.get(id)).join('\n'),
    colors: serialize(await renderView('ColorsShowcase', { path: './colors/' })),
    layouts: sections.get('layouts'),
    icons: sections.get('icons'),
  };
  async function renderPage(route, base, path = route.path) {
    const { kind, label, slug } = route;
    const layoutComponent = kind === 'component' && route.path.startsWith('/layouts/');
    const current = layoutComponent ? 'layouts' : kind;
    const recipe = kind === 'recipe' ? showcaseRecipes[slug] : null;
    let body = pages[kind];
    let sections;
    if (kind === 'typography') {
      body = await renderMarkup(() => renderShowcaseTypography(`.${path}`, true), 'showcase-typography');
      sections = typographyShowcaseSections;
    } else if (recipe) {
      sections = recipe.sections;
      const source = await readFile(new URL(`../../examples/vanilla/${recipe.file}.html`, import.meta.url), 'utf8');
      const example = showcaseRecipeBody(source);
      body = await renderMarkup(() =>
        h('section', { 'aria-labelledby': 'recipe-example', class: 'cm-min-w-0' }, [
          h(
            ShowcaseExampleGroup,
            { title: 'Example', heading: 'h2', headingId: 'recipe-example', focusHeading: true },
            () =>
              h('div', { class: 'cm-min-w-0', ...(slug === 'playground' && { 'data-playground-editor': '' }) }, [
                createStaticVNode(example, parseFragment(example).childNodes.length),
              ]),
          ),
        ]),
      );
    } else if (slug === 'confirm-dialog') {
      body = serialize(await renderView('ConfirmDialogExamples', { heading: 'h2' }));
      sections = confirmDialogExampleSections;
    } else if (kind === 'component') {
      body = await renderExamples(slug, 'h2', layoutPreviews.get(slug));
      sections = showcaseExampleSections(slug, panelExamples(slug), layoutPreviews.has(slug));
    }
    if (!body) throw new Error(`Missing showcase content for ${path}`);
    const content = await renderMarkup(
      () =>
        h(
          ShowcaseShell,
          {
            adapter: 'Vanilla',
            current,
            path: `.${path}`,
            base: '.',
            label,
            sections,
          },
          {
            theme: () =>
              h(
                CmButton,
                {
                  id: 'showcase-theme',
                  iconOnly: true,
                  class: 'showcase-theme',
                  label: 'Switch to dark theme',
                  variant: 'ghost',
                  size: 'md',
                  hidden: true,
                },
                () => [
                  h(CmIcon, { icon: sun, 'data-showcase-theme-icon': 'sun' }),
                  h(CmIcon, { icon: moon, 'data-showcase-theme-icon': 'moon', hidden: true }),
                ],
              ),
            default: () => createStaticVNode(body, 1),
          },
        ),
      'showcase-page',
    );
    return page(`${label} · CodeMonster UI Vanilla`, content, 'showcase.js', {
      base,
      restoreScroll: current !== 'layouts',
      documentation: true,
      recipe,
    });
  }

  await Promise.all([
    renderPage(resolveShowcaseRoute('/'), './', '/').then((html) => writeFile(join(output, 'index.html'), html)),
    ...showcaseSectionRedirects.map(async ({ section, route }) => {
      const directory = join(output, section);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, 'index.html'), renderShowcaseSectionRedirect(route, section));
    }),
    ...showcasePagePaths.map(async (path) => {
      const directory = join(output, path);
      await mkdir(directory, { recursive: true });
      const base = '../'.repeat(path.split('/').length);
      await writeFile(join(directory, 'index.html'), await renderPage(resolveShowcaseRoute(`/${path}/`), base));
    }),
  ]);
  console.log(
    `Vanilla showcase: ${components.length} components, ${[...examples.values()].flat().length} contract examples and variants.`,
  );
}
