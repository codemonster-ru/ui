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
  'text-shadow',
  'filter',
  'backdrop-filter',
  'clip-path',
  'mask-image',
  'mask-mode',
  'mask-position',
  'mask-size',
  'caret-color',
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
export function probeShowcaseCascade({
  adapter,
  sourceStyles,
  properties,
  inherited,
  negative = false,
  openOverlay,
  caseId,
  reference,
}) {
  const candidateSelector = ':is([data-showcase-example], [data-showcase-canonical])';
  const references = new Map(
    [...document.querySelectorAll(reference ?? ':not(*)')].map((node, index) => [node, `reference:${index + 1}`]),
  );
  const examples = [...document.querySelectorAll(candidateSelector), ...references.keys()];
  const excluded = examples.filter((node) => node.closest('[data-showcase-recipe]'));
  const activeExamples = examples.filter(
    (node) =>
      !node.closest('[data-showcase-recipe]') &&
      (!(openOverlay || caseId) || node.dataset.showcaseExample === (openOverlay || caseId)),
  );
  const regionId = (region) => {
    const { showcaseCanonical, showcaseExample } = region?.dataset ?? {};
    return (
      references.get(region) ??
      (showcaseCanonical ? 'canonical:' + showcaseCanonical : (showcaseExample ?? openOverlay))
    );
  };
  function regionChildren(region) {
    const nodes = [...region.querySelectorAll('*')];
    if (references.has(region)) nodes.unshift(region);
    if (openOverlay) {
      for (const trigger of region.querySelectorAll('[aria-expanded="true"][aria-controls]')) {
        const panel = document.getElementById(trigger.getAttribute('aria-controls'));
        if (panel) nodes.push(panel, ...panel.querySelectorAll('*'));
      }
    }
    return [...new Set(nodes)];
  }
  // The before and after captures change CSS declarations without changing this DOM membership.
  const registeredRegions = activeExamples.map((region) => ({
    region,
    nodes: regionChildren(region),
    // Text alignment inherited by a vector-only icon does not move or paint any glyphs.
    vectorOnly: references.has(region) && region.localName === 'svg' && !region.querySelector('text, foreignObject'),
  }));
  const protectedChildren = new Set(registeredRegions.flatMap(({ nodes }) => nodes));
  // Published gallery variants use props, data and the canonical markup. Reject direct paint
  // declarations on their library elements. Native slot content and library sizing/position
  // properties have separate ownership and retain their inline values.
  const ancestors = new Set(activeExamples);
  for (const example of activeExamples) {
    for (let node = example.parentElement; node; node = node.parentElement) ancestors.add(node);
  }
  const inlinePaintProperties =
    /^(?:background(?:-|$)|color$|(?:text|box)-shadow$|mask(?:-|$)|(?:backdrop-)?filter$|clip-path$|appearance$|caret-color$|stroke(?:-|$)|fill$|opacity$)/u;
  const stickyHeader = '--cm-sticky-header-offset';
  const stickySubheader = '--cm-sticky-subheader-offset';
  const stickyTop = '--cm-sticky-top-offset';
  const stickyProperties = [stickyHeader, stickySubheader, stickyTop];
  const shellMetrics = [];
  function verifyShellMetrics(node) {
    const kind = node.matches('.cm-app-shell[data-cm-controller~="app-shell"][data-cm-controller~="shell-metrics"]')
      ? 'app-shell'
      : node.matches('.cm-document-layout[data-cm-controller="shell-metrics"]')
        ? 'document-layout'
        : null;
    if (!kind) return false;
    const rootClass = `cm-${kind}`;
    const bodyClass = kind === 'app-shell' ? 'body' : 'content';
    if (!node.querySelector(`:scope > .${rootClass}__${bodyClass}`)) return false;
    // Vanilla starts the runtime inside the catalog, leaving the outer SSR shell's declarations in
    // place. Its canonical frames start at the document and its recipe frames at the recipe root.
    const runtime =
      adapter === 'vanilla' &&
      (node.closest('.showcase-catalog, [data-layout-example]') ||
        window.frameElement?.hasAttribute('data-showcase-contract-frame'));
    const measure = runtime || !node.classList.contains(`${rootClass}--header-static`);
    const offset = (name) => {
      const child = node.querySelector(`:scope > .${rootClass}__${name}[data-cm-sticky-${name}]`);
      if (!child || (runtime && child.hidden)) return '0px';
      const measured = measure ? Math.round(child.getBoundingClientRect().height) : 0;
      return measured > 0 ? `${measured}px` : `var(--cm-layout-${name}-height)`;
    };
    const header = offset('header');
    const subheader = offset('subheader');
    const expected = {
      [stickyHeader]: header,
      [stickySubheader]: subheader,
      [stickyTop]: `calc(${header} + ${subheader})`,
    };
    const verified = Object.entries(expected).every(
      ([name, value]) => node.style.getPropertyValue(name).trim() === value && !node.style.getPropertyPriority(name),
    );
    if (verified) {
      shellMetrics.push({
        owner: rootClass,
        source: runtime ? 'runtime' : adapter === 'vue' ? 'vue' : 'ssr',
        offsets: expected,
      });
    }
    return verified;
  }
  const inlinePaint = [...new Set([...protectedChildren, ...ancestors])].flatMap((node) => {
    const declarations = Array.from(node.style ?? []);
    if (!declarations.length) return [];
    const outsideComponent = ancestors.has(node) && !protectedChildren.has(node);
    const component = protectedChildren.has(node) && [...node.classList].some((name) => name.startsWith('cm-'));
    const validShellMetrics =
      declarations.some((property) => stickyProperties.includes(property)) && verifyShellMetrics(node);
    const properties = declarations.filter((property) => {
      if (stickyProperties.includes(property)) return !validShellMetrics;
      // The size comparison grid uses the published minimum-track composition token.
      if (
        property === '--cm-grid-min-item-width' &&
        node.matches('[data-showcase-size-group] > .cm-grid') &&
        node.style.getPropertyValue(property).trim() === 'calc(16rem - var(--cm-space-2))' &&
        !node.style.getPropertyPriority(property)
      )
        return false;
      return (
        ((outsideComponent || component) && inlinePaintProperties.test(property)) ||
        (outsideComponent && property.startsWith('--cm-'))
      );
    });
    return properties.length
      ? [
          {
            id: regionId(node.closest(candidateSelector)) ?? references.get(node),
            className: node.getAttribute('class'),
            properties,
          },
        ]
      : [];
  });
  const stackingProperties = [
    'z-index',
    'isolation',
    'transform',
    'contain',
    'will-change',
    'opacity',
    'filter',
    'backdrop-filter',
    'clip-path',
    'mask-image',
    'mask-mode',
    'mask-position',
    'mask-size',
    'rotate',
    'scale',
    'translate',
  ];
  const overlayAncestors = new Set();
  if (openOverlay) {
    for (const example of activeExamples) {
      for (let node = example; node; node = node.parentElement) overlayAncestors.add(node);
    }
    for (const element of protectedChildren) {
      if (!element.matches('[role="dialog"], [role="listbox"]')) continue;
      for (let node = element.parentElement; node; node = node.parentElement) overlayAncestors.add(node);
    }
  }
  const stackingSnapshot = () =>
    [...overlayAncestors].map((node) => [
      node.getAttribute('class') || node.localName,
      ...stackingProperties.map((property) => getComputedStyle(node).getPropertyValue(property)),
    ]);
  const box = (rect, reference) =>
    [rect.x - reference.x, rect.y - reference.y, rect.width, rect.height].map((value) => Math.round(value * 16) / 16);

  function geometryOf(node, region, anchor, vectorOnly) {
    if (!node.getClientRects().length) return null;
    if (vectorOnly && node !== region && node instanceof SVGGraphicsElement) {
      const matrix = node.getCTM();
      const viewportMatrix = region.getCTM();
      if (matrix && viewportMatrix) {
        // Measure the vector's local bounds in viewport CSS pixels before applying the
        // same quantization as HTML boxes. The screen-space DOMRect includes table placement
        // rounding, which can otherwise make an unchanged SVG appear to change size.
        const { x, y, width, height } = node.getBBox();
        const points = [
          [x, y],
          [x + width, y],
          [x, y + height],
          [x + width, y + height],
        ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
        const xs = points.map(({ x }) => x);
        const ys = points.map(({ y }) => y);
        const left = Math.min(...xs);
        const top = Math.min(...ys);
        const bounds = { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
        const { a, b, c, d } = viewportMatrix.inverse().multiply(matrix);
        return [...box(bounds, { x: viewportMatrix.e, y: viewportMatrix.f }), a, b, c, d];
      }
    }
    return box(node.getBoundingClientRect(), anchor);
  }

  const snapshot = () =>
    new Map(
      registeredRegions.map(({ region, nodes, vectorOnly }) => {
        const anchor = region.getBoundingClientRect();
        const computed = nodes.map((node) => {
          const style = getComputedStyle(node);
          const geometry = geometryOf(node, region, anchor, vectorOnly);
          const signature = properties.map((key) =>
            vectorOnly && key === 'text-align' ? '' : style.getPropertyValue(key),
          );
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
  const privateOffsetDeclarations = new Map();
  for (const source of sourceStyles) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(source);
    walkRules(sheet, (rule) => {
      privateSelectors.add(rule.selectorText);
      for (const property of stickyProperties) {
        const value = rule.style.getPropertyValue(property).trim();
        if (!value) continue;
        const declarations = privateOffsetDeclarations.get(rule.selectorText) ?? [];
        declarations.push([property, value, rule.style.getPropertyPriority(property)]);
        privateOffsetDeclarations.set(rule.selectorText, declarations);
      }
    });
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
  const stackBefore = stackingSnapshot();
  const changedRules = [];
  const privateOffsets = [];
  const restore = [];
  for (const sheet of document.styleSheets) {
    walkRules(sheet, (rule) => {
      if (!privateSelectors.has(rule.selectorText)) return;
      // querySelectorAll reports the element of an originating pseudo-element via its selector.
      const elementSelector = rule.selectorText.replace(/::[\w-]+(?:\([^)]*\))?/gu, '');
      const targets = [...document.querySelectorAll(elementSelector)];
      const affectsComponent = targets.some((node) => protectedChildren.has(node));
      const affectsAncestors = targets.some((node) => ancestors.has(node));
      const affectsOverlayStack = targets.some((node) => overlayAncestors.has(node));
      if (!affectsComponent && !affectsAncestors && !affectsOverlayStack) return;
      // An imported private offset is an override even when a correct inline metric masks it.
      const offsets = (privateOffsetDeclarations.get(rule.selectorText) ?? []).filter(
        ([name, value, priority]) =>
          rule.style.getPropertyValue(name).trim() === value && rule.style.getPropertyPriority(name) === priority,
      );
      if (offsets.length) privateOffsets.push({ selector: rule.selectorText, offsets });
      const declarations = Array.from(rule.style).filter(
        (property) =>
          affectsComponent ||
          (affectsOverlayStack && stackingProperties.includes(property)) ||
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
  const stacking = stackingSnapshot().flatMap((next, i) =>
    JSON.stringify(next) === JSON.stringify(stackBefore[i]) ? [] : [{ before: stackBefore[i], after: next }],
  );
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
    stacking,
    inlinePaint,
    shellMetrics,
    privateOffsets,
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
