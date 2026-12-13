import assert from 'node:assert/strict';

const previews = [
  ['admin-shell', '.cm-admin-shell'],
  ['setup-layout', '.cm-setup-layout'],
  ['auth-layout', '.cm-auth-layout'],
  ['error-layout', '.cm-error-layout'],
];

export async function checkLayoutPreviewFirstPaint(page, base, adapter) {
  const { promise: hold, resolve: release } = Promise.withResolvers();
  const previewRequest = /\/layout-example\.(?:html|js)(?:\?.*)?$/u;
  const holdPreview = async (route) => {
    await hold;
    await route.continue();
  };
  const label = `${adapter} Layouts at ${page.viewportSize().width}px`;
  const viewport = (slug) => page.locator(`#demo-${slug} .layout-preview__viewport`);

  await page.route(previewRequest, holdPreview);
  try {
    await Promise.all([
      page.waitForRequest(previewRequest),
      page.goto(new URL('layouts/', base).href, { waitUntil: 'commit' }),
    ]);
    for (const [slug] of previews) {
      const frame = viewport(slug).locator('iframe');
      await frame.waitFor({ state: 'attached' });
      assert(
        await frame.evaluate((iframe) => {
          const bounds = iframe.getBoundingClientRect();
          return bounds.height > 0 && bounds.width > 0 && Number(iframe.getAttribute('height')) > 0;
        }),
        `${label}: ${slug} reserves preview space with native dimensions`,
      );
    }

    release();
    for (const [slug, selector] of previews) {
      const region = viewport(slug);
      const frame = region.locator('iframe');
      const context = `${label}: ${slug}`;
      await region.scrollIntoViewIfNeeded();
      await region.locator('iframe[data-preview-ready]').waitFor();
      const content = frame.contentFrame().locator(selector);
      await content.waitFor({ state: 'visible' });
      const layout = await content.evaluate((element) => ({
        contentHeight: Math.ceil(element.getBoundingClientRect().height),
        height: innerHeight,
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        inlineStylesheets: document.querySelectorAll('style').length,
      }));
      assert(layout.height > 0 && layout.height <= layout.contentHeight, `${context} has a sized viewport and content`);
      assert(layout.scrollWidth <= layout.width + 1, `${context} fits its layout width`);
      assert.equal(layout.inlineStylesheets, 0, `${context} loads its CSS from public package stylesheets`);
    }
  } finally {
    release();
    await page.unroute(previewRequest, holdPreview);
  }
}
