const placement = ['padding', 'margin', 'gap', 'position', 'display', 'overflow-x', 'overflow-y'];
const appearance = [
  'background-color',
  'background-image',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'box-shadow',
  'outline',
  'opacity',
  'visibility',
  'color-scheme',
  'transform',
  'z-index',
  'fill',
  'stroke',
  'stroke-width',
  'appearance',
  'animation-name',
  'animation-duration',
];
const inherited = [
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant-numeric',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'overflow-wrap',
  'white-space',
  'word-break',
  'text-wrap',
  'text-align',
  'text-transform',
  'text-decoration-line',
  'direction',
  'writing-mode',
  'cursor',
  'pointer-events',
];
const dimensions = [
  'min-inline-size',
  'max-inline-size',
  'min-block-size',
  'max-block-size',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'grid-template-columns',
];

export const measuredProperties = [...placement, ...appearance, ...inherited, ...dimensions];
export const inheritedProperties = inherited;

// Runs in the browser with the real Showcase DOM, app state and production styles unchanged at
// capture time. The second snapshot removes only Showcase declarations that can style a protected
// node or inherit into it, keeping application layout/placement on ancestors.
export function probeShowcaseCascade({ sourceStyles, properties, inherited, negative = false }) {
  const candidateSelector = ':is([data-showcase-example], [data-showcase-canonical])';
  const examples = [...document.querySelectorAll(candidateSelector)];
  const excluded = examples.filter((node) => node.closest('[data-showcase-recipe]'));
  const activeExamples = examples.filter((node) => !node.closest('[data-showcase-recipe]'));
  const regionId = ({ dataset }) =>
    dataset.showcaseCanonical ? 'canonical:' + dataset.showcaseCanonical : dataset.showcaseExample;
  const protectedChildren = new Set(activeExamples.flatMap((region) => [...region.querySelectorAll('*')]));
  const ancestors = new Set(activeExamples);
  for (const example of activeExamples) {
    for (let node = example.parentElement; node; node = node.parentElement) ancestors.add(node);
  }
  const box = (rect, reference) =>
    [rect.x - reference.x, rect.y - reference.y, rect.width, rect.height].map((value) => Math.round(value * 16) / 16);

  const snapshot = () =>
    new Map(
      activeExamples.map((region) => {
        const anchor = region.getBoundingClientRect();
        const nodes = [...region.querySelectorAll('*')];
        const computed = nodes.map((node) => {
          const style = getComputedStyle(node);
          const geometry = node.getClientRects().length ? box(node.getBoundingClientRect(), anchor) : null;
          const signature = properties.map((key) => style.getPropertyValue(key));
          const pseudo = [];
          for (const name of ['::before', '::after', '::backdrop']) {
            if (name === '::backdrop' && !node.matches('dialog[open]')) continue;
            const computedStyle = getComputedStyle(node, name);
            if (name !== '::backdrop' && ['none', 'normal'].includes(computedStyle.content)) continue;
            pseudo.push([name, computedStyle.content, ...properties.map((key) => computedStyle.getPropertyValue(key))]);
          }
          return { label: node.getAttribute('class') || node.localName, geometry, signature, pseudo };
        });
        return [regionId(region), computed];
      }),
    );

  function walkRules(sheet, callback) {
    for (const rule of sheet.cssRules) {
      if (rule.selectorText) callback(rule);
      if (rule.cssRules) walkRules(rule, callback);
      if (rule.styleSheet) walkRules(rule.styleSheet, callback);
    }
  }

  const privateSelectors = new Set();
  for (const source of sourceStyles) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(source);
    walkRules(sheet, (rule) => privateSelectors.add(rule.selectorText));
  }
  let injected;
  if (negative) {
    const privateRule = `${candidateSelector} { --cm-color-text-primary: magenta; font-family: monospace; }
      ${candidateSelector} :is(button, .cm-button) { background: magenta; padding-inline: 73px; }`;
    injected = document.createElement('style');
    injected.textContent = privateRule;
    document.head.append(injected);
    walkRules(injected.sheet, (rule) => privateSelectors.add(rule.selectorText));
  }

  const before = snapshot();
  const changedRules = [];
  const restore = [];
  for (const sheet of document.styleSheets) {
    walkRules(sheet, (rule) => {
      if (!privateSelectors.has(rule.selectorText)) return;
      // querySelectorAll reports the element of an originating pseudo-element via its selector.
      const elementSelector = rule.selectorText.replace(/::[\w-]+(?:\([^)]*\))?/gu, '');
      const targets = [...document.querySelectorAll(elementSelector)];
      const affectsComponent = targets.some((node) => protectedChildren.has(node));
      const affectsAncestors = targets.some((node) => ancestors.has(node));
      if (!affectsComponent && !affectsAncestors) return;
      const declarations = Array.from(rule.style).filter(
        (property) =>
          affectsComponent ||
          (affectsAncestors &&
            (inherited.includes(property) ||
              (property.startsWith('--') && property !== '--showcase-variant-width') ||
              property === 'font')),
      );
      if (!declarations.length) return;
      changedRules.push({ selector: rule.selectorText, declarations });
      const previous = rule.style.cssText;
      restore.push(() => {
        rule.style.cssText = previous;
      });
      for (const property of declarations) rule.style.removeProperty(property);
    });
  }
  const after = snapshot();
  for (const reset of restore.reverse()) reset();
  injected?.remove();
  const mismatches = [];
  for (const [id, rows] of before) {
    const differing = [];
    rows.forEach((row, index) => {
      const next = after.get(id)[index];
      const styleChanges = properties.flatMap((key, i) =>
        row.signature[i] === next.signature[i] ? [] : [[key, row.signature[i], next.signature[i]]],
      );
      const geometry =
        JSON.stringify(row.geometry) === JSON.stringify(next.geometry) ? undefined : [row.geometry, next.geometry];
      const pseudo = JSON.stringify(row.pseudo) === JSON.stringify(next.pseudo) ? undefined : [row.pseudo, next.pseudo];
      if (styleChanges.length || geometry || pseudo)
        differing.push({ node: row.label, index, styleChanges, geometry, pseudo });
    });
    if (differing.length) mismatches.push({ id, count: differing.length, sample: differing.slice(0, 8) });
  }
  return {
    compared: [...before].map(([id, nodes]) => [id, nodes.length]),
    excluded: excluded.map(regionId),
    changedRules,
    mismatches,
  };
}

export function componentSnapshot(element, properties) {
  const anchor = element.getBoundingClientRect();
  return [element, ...element.querySelectorAll('*')].map((node) => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    let offset = anchor;
    for (let parent = node; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).position === 'fixed') {
        offset = { x: 0, y: 0 };
        break;
      }
      if (parent === element) break;
    }
    return {
      tag: node.localName,
      text: [...node.childNodes]
        .filter((child) => child.nodeType === Node.TEXT_NODE)
        .map(({ textContent }) => textContent.trim())
        .filter(Boolean)
        .join(' '),
      styles: properties.map((key) => style.getPropertyValue(key)),
      geometry: node.getClientRects().length
        ? [rect.x - offset.x, rect.y - offset.y, rect.width, rect.height].map((value) => Math.round(value * 16) / 16)
        : null,
    };
  });
}
