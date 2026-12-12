import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import sources from '../shared/showcase-layout-source.json' with { type: 'json' };
import pages from '../shared/showcase-pages.json' with { type: 'json' };

const sourceFiles = new Map(
  [...sources.shared, ...sources.states, ...sources.vue].map((path) => [
    `recipe-source/${path}.txt`,
    new URL(`../../${path}`, import.meta.url),
  ]),
);

export function showcasePagesPlugin() {
  return {
    name: 'codemonster-showcase-pages',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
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

        for (const { id } of pages) {
          this.emitFile({ type: 'asset', fileName: `${id}/index.html`, source: entry.source });
        }
        for (const [fileName, file] of sourceFiles) {
          this.emitFile({ type: 'asset', fileName, source: await readFile(file) });
        }
      },
    },
  };
}
