/** @param {HTMLElement} root */
export function mountLayoutRecipes(root) {
  const value = root.querySelector('[data-layout-value]');
  if (!value) return () => {};

  const breakpoint = root.querySelector('[data-layout-breakpoint]');
  const entries = [...root.querySelectorAll('.layout-breakpoints .layout-breakpoint-entry')].map((entry) => [
    entry.querySelector('dt').textContent,
    Number.parseInt(entry.querySelector('dd').textContent, 10),
  ]);
  function resize() {
    const name = entries.findLast(([, minimum]) => innerWidth >= minimum)?.[0];
    breakpoint.textContent = name ?? 'Below xs';
    const layout = ['sm', 'md', 'lg', 'xl'].includes(name) ? name : name === '2xl' ? 'xl' : 'base';
    value.textContent = `${layout} layout`;
  }
  resize();
  window.addEventListener('resize', resize);

  return () => window.removeEventListener('resize', resize);
}

/** @param {WheelEvent} event */
function keepWheelInPreview(event) {
  if (!event.deltaY || event.ctrlKey || event.shiftKey) return;
  const page = document.scrollingElement;
  const scrolls = [...event.composedPath(), page].some((element) => {
    if (!(element instanceof HTMLElement)) return false;
    if (element !== page && !['auto', 'scroll'].includes(getComputedStyle(element).overflowY)) return false;
    return event.deltaY < 0
      ? element.scrollTop > 0
      : element.scrollTop + element.clientHeight + 1 < element.scrollHeight;
  });
  if (!scrolls) event.preventDefault();
}

/** @param {Element | null} content
 * @param {boolean} [containScroll]
 */
export async function revealLayoutPreview(content, containScroll = false) {
  const frame = window.frameElement;
  if (!frame?.matches('iframe.layout-preview__frame')) return;

  // Trigger layout so fonts used by the preview are included in the first measurement.
  document.body.getBoundingClientRect();
  await document.fonts.ready;

  // Firefox can focus the embedded document itself, including when Shift+Tab enters from below.
  const viewport = frame.parentElement;
  function reflectWindowFocus() {
    const active = document.activeElement;
    viewport?.toggleAttribute(
      'data-cm-focus-within',
      document.hasFocus() && (active === document.body || active === document.documentElement),
    );
  }
  const updateFocus = () => queueMicrotask(reflectWindowFocus);
  window.addEventListener('focus', updateFocus, true);
  window.addEventListener('blur', updateFocus, true);
  window.addEventListener('pagehide', () => viewport?.removeAttribute('data-cm-focus-within'));
  window.addEventListener('pageshow', reflectWindowFocus);
  reflectWindowFocus();

  if (content) {
    const host = frame.ownerDocument.defaultView;
    function fit() {
      const max = Number.parseInt(frame.getAttribute('data-preview-max-height') ?? '', 10);
      const height = Math.min(Math.ceil(content.getBoundingClientRect().height), Number.isFinite(max) ? max : Infinity);
      if (height > 0 && frame.getAttribute('height') !== String(height)) frame.setAttribute('height', String(height));
    }

    let pending = 0;
    const observer = new ResizeObserver(() => {
      // Resizing the host iframe here can invalidate a child observer in the same delivery cycle.
      if (pending) return;
      pending = host.requestAnimationFrame(() => {
        pending = 0;
        fit();
      });
    });
    const observe = () => {
      fit();
      // Let the child finish its initial observer delivery after the initial host fit.
      pending = host.requestAnimationFrame(() => {
        pending = 0;
        observer.observe(content, { box: 'border-box' });
      });
    };

    observe();
    window.addEventListener('pagehide', () => {
      observer.disconnect();
      host.cancelAnimationFrame(pending);
      pending = 0;
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) observe();
    });
  }
  if (containScroll) window.addEventListener('wheel', keepWheelInPreview, { passive: false });
  frame.setAttribute('data-preview-ready', '');
}

/** @param {HTMLFormElement | null} form */
export function enableAuthPreview(form) {
  const layout = form?.closest('.cm-auth-layout');
  if (!form || !layout) return;

  function enable() {
    form.inert = false;
    observer.disconnect();
    layout.removeEventListener('focusin', enable);
  }

  // A lazy iframe can load below the fold. Expose the fields once the form is in view
  // or keyboard navigation enters the preview through its sign-up link.
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) enable();
  });
  layout.addEventListener('focusin', enable);
  observer.observe(form);
}

const revealAsideAttribute = 'data-shell-preview-reveal-aside';

/** @param {HTMLIFrameElement} frame
 * @param {string} layout
 * @param {(width: string) => void} selectWidth
 */
export function fitShellPreviewForLayout(frame, layout, selectWidth) {
  const viewport = frame.parentElement;
  if (!viewport) return;

  if (layout !== 'sidebar-content-aside') {
    viewport.scrollLeft = 0;
    return;
  }
  if (!frame.hasAttribute('data-fit')) return;

  const styles = getComputedStyle(frame);
  const xl = Number.parseInt(styles.getPropertyValue('--cm-breakpoint-xl'), 10);
  if (!Number.isFinite(xl) || frame.clientWidth >= xl) return;

  selectWidth(String(xl));
  const lg = Number.parseInt(styles.getPropertyValue('--cm-breakpoint-lg'), 10);
  if (viewport.clientWidth < lg) frame.setAttribute(revealAsideAttribute, String(xl));
}

/** @param {'app-shell' | 'document-layout'} slug
 * @param {(layout: string, options: string[]) => void} update
 */
export function followShellPreview(slug, update) {
  const frame = window.frameElement;
  const attributeFilter = ['data-shell-preview-layout', 'data-shell-preview-options'];
  if (!frame?.hasAttribute('data-shell-preview-layout')) return;

  const revealAside = () => {
    const width = frame.getAttribute(revealAsideAttribute);
    if (!width) return;
    frame.removeAttribute(revealAsideAttribute);
    if (
      frame.getAttribute('data-shell-preview-layout') !== 'sidebar-content-aside' ||
      frame.getAttribute('width') !== width
    )
      return;

    const viewport = frame.parentElement;
    const aside = document.querySelector(`.cm-${slug}__aside`);
    if (!viewport || !aside?.getClientRects().length) return;
    const asideStart = frame.getBoundingClientRect().left + aside.getBoundingClientRect().left;
    const viewportStart = viewport.getBoundingClientRect().left + viewport.clientLeft;
    viewport.scrollBy({ left: asideStart - viewportStart, behavior: 'instant' });
  };

  const sync = () => {
    const layout = frame.getAttribute('data-shell-preview-layout');
    const options = frame.getAttribute('data-shell-preview-options');
    if (layout) update(layout, options ? options.split(' ') : []);
    // Align from the parent even when the preview itself is below the visible page.
    if (frame.hasAttribute(revealAsideAttribute)) {
      frame.ownerDocument.defaultView?.requestAnimationFrame(revealAside);
    }
  };
  const observer = new MutationObserver(sync);
  const observe = () => {
    sync();
    observer.observe(frame, { attributes: true, attributeFilter });
  };
  observe();
  window.addEventListener('pagehide', () => observer.disconnect());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) observe();
  });
}

/** @param {HTMLIFrameElement} frame
 * @param {(width: string) => void} selectWidth
 * @param {(position: 'left' | 'right') => void} selectAside
 */
export function restoreLayoutPreviewControls(frame, selectWidth, selectAside) {
  const section = frame.closest('[data-showcase-recipe]');
  let pending;

  function restore() {
    window.clearTimeout(pending);
    // Browsers can restore native radios after pageshow without dispatching change.
    pending = window.setTimeout(() => {
      const width = section?.querySelector('.layout-preview__sizes input:checked')?.value;
      if (width) selectWidth(width);
      const aside = section?.querySelector('input[name="setup-preview-aside"]:checked')?.value;
      if (aside === 'left' || aside === 'right') selectAside(aside);
    }, 0);
  }

  restore();
  window.addEventListener('pageshow', restore);
  return () => {
    window.clearTimeout(pending);
    window.removeEventListener('pageshow', restore);
  };
}

/** @param {(position: 'left' | 'right') => void} update */
export function followSetupPreview(update) {
  const frame = window.frameElement;
  const attribute = 'data-setup-preview-aside';
  if (!frame?.hasAttribute(attribute)) return;

  const sync = () => update(frame.getAttribute(attribute) === 'right' ? 'right' : 'left');
  const observer = new MutationObserver(sync);
  const observe = () => {
    sync();
    observer.observe(frame, { attributeFilter: [attribute] });
  };
  observe();
  window.addEventListener('pagehide', () => observer.disconnect());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) observe();
  });
}

/** @param {KeyboardEvent} event */
export function scrollWarehouseWithArrows(event) {
  const { key, target } = event;
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
  if (!(target instanceof HTMLElement) || !target.matches('#showcase-warehouse > .cm-data-table__scroll')) return;
  if (target.ownerDocument.activeElement !== target || target.scrollWidth <= target.clientWidth) return;

  // Safari can focus the scroll region without scrolling it in response to the arrow keys.
  event.preventDefault();
  target.scrollBy({ left: key === 'ArrowRight' ? 40 : -40, behavior: 'instant' });
}

/** @param {HTMLElement} root */
export function mountWarehousePagination(root) {
  const table = root.querySelector('#showcase-warehouse');
  if (!table) return;
  const body = table.querySelector('tbody');
  const rows = [...body.rows];
  const pages = [...table.querySelectorAll('.cm-data-table__pagination-page')];
  const previous = table.querySelector('[data-cm-data-table-page-action="previous"]');
  const next = table.querySelector('[data-cm-data-table-page-action="next"]');
  let focusedArrow;

  function updatePage() {
    const page = Number(table.dataset.cmDataTablePage);
    const pageCount = Number(table.dataset.cmDataTablePageCount);
    const size = Number(table.dataset.cmDataTablePageSize);
    const start = (page - 1) * size;
    const pageRows = rows.slice(start, start + size);
    // The table adds a divider after a preceding row even when that row is hidden.
    for (const row of pageRows) row.hidden = false;
    body.replaceChildren(...pageRows);
    pages.forEach((button, index) => {
      const number = index + 1;
      button.hidden = number > pageCount;
      if (number === page) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-label', number === page ? `Page ${page} of ${pageCount}` : `Go to page ${number}`);
    });
    if (
      focusedArrow?.disabled &&
      (document.activeElement === focusedArrow || document.activeElement === document.body)
    ) {
      pages[page - 1]?.focus();
    }
    focusedArrow = undefined;
  }

  table.addEventListener('cm:data-table-page-change', updatePage);
  table.addEventListener('cm:data-table-page-size-change', updatePage);
  table.addEventListener(
    'click',
    ({ target }) => {
      const arrow = target.closest('[data-cm-data-table-page-action]');
      focusedArrow = arrow === document.activeElement ? arrow : undefined;

      const number = pages.indexOf(target.closest('.cm-data-table__pagination-page')) + 1;
      if (!number) return;
      const page = Number(table.dataset.cmDataTablePage);
      // The warehouse demo has at most two pages. Use the table's adjacent page actions.
      if (number === page + 1) next.click();
      if (number === page - 1) previous.click();
    },
    true,
  );
}
