import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import sources from '../shared/showcase-layout-source.json' with { type: 'json' };
import {
  renderShowcaseSectionRedirect,
  showcasePagePaths,
  showcaseSectionRedirects,
} from '../shared/showcase-catalog.mts';

const sourceFiles = new Map(
  [...sources.shared, ...sources.vue].map((path) => [
    `recipe-source/${path}.txt`,
    new URL(`../../${path}`, import.meta.url),
  ]),
);

const sectionPages = showcaseSectionRedirects.map(({ section, route }) => ({
  path: `/${section}`,
  source: renderShowcaseSectionRedirect(route, section),
}));

export function showcasePagesPlugin() {
  return {
    name: 'codemonster-showcase-pages',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split('?', 1)[0];
        const redirect = sectionPages.find(({ path }) => [path, `${path}/`, `${path}/index.html`].includes(pathname));
        if (redirect) {
          if (pathname === redirect.path) {
            response.writeHead(302, { Location: `./${redirect.path.split('/').at(-1)}/` }).end();
          } else {
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(redirect.source);
          }
          return;
        }
        const file = sourceFiles.get(request.url?.slice(1));
        if (!file) return next();
        try {
          const source = await readFile(file);
          response.setHeader('Content-Type', 'text/plain; charset=utf-8');
          response.end(source);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const entry = bundle['index.html'];
        if (entry?.type !== 'asset') throw new Error('Missing Vue showcase HTML entry.');

        for (const path of showcasePagePaths) {
          this.emitFile({ type: 'asset', fileName: `${path}/index.html`, source: entry.source });
        }
        for (const { path, source } of sectionPages) {
          this.emitFile({ type: 'asset', fileName: `${path.slice(1)}/index.html`, source });
        }
        for (const [fileName, file] of sourceFiles) {
          this.emitFile({ type: 'asset', fileName, source: await readFile(file) });
        }
      },
    },
  };
}
