export const showcaseRecipes = {
  'code-block': {
    file: 'code-block-example',
    connector: 'connectCodeBlock',
    target: '[data-code-block]',
    sections: [{ id: 'recipe-example', label: 'Example' }],
  },
  playground: {
    file: 'playground-example',
    connector: 'connectPlayground',
    target: '[data-playground-editor]',
    sections: [
      { id: 'recipe-example', label: 'Example' },
      { id: 'playground-preview-title', label: 'Preview' },
    ],
  },
} as const;

export type ShowcaseRecipeSlug = keyof typeof showcaseRecipes;

export function showcaseRecipeBody(html: string) {
  const body = /<main\b[^>]*>\s*<h1>[^<]*<\/h1>([\s\S]*?)<\/main>/u.exec(html)?.[1];
  if (!body?.trim()) throw new Error('Expected a recipe main element with a page heading and example content.');
  return body.trim();
}
