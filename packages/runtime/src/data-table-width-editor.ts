import {
  measureDataTableResizeBoundary,
  observeDataTableResizeGuide,
  type CmDataTableResizeBoundary,
} from './data-table-resize.js';

interface WidthEditorLabels {
  trigger?: string;
  column?: string;
  width?: string;
  apply?: string;
}

export function mountDataTableWidthEditor(
  table: HTMLTableElement,
  commit: (handle: HTMLElement, boundary: CmDataTableResizeBoundary, delta: number) => void,
  labels: WidthEditorLabels = {},
): () => void {
  const resizer = ':scope > tr > th > [data-cm-data-table-resize]';
  const head = table.tHead;
  if (!head || !head.querySelector(resizer)) return () => {};

  const create = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag) => table.ownerDocument.createElement(tag);
  const editor = create('details');
  const summary = create('summary');
  const select = create('select');
  const bounds = create('span');
  const label = create('label');
  const input = create('input');
  const apply = create('button');
  editor.className = 'cm-data-table__width-editor';
  summary.className = 'cm-button cm-button--ghost cm-button--sm';
  summary.textContent = labels.trigger?.trim() || 'Column widths';
  select.className = 'cm-select cm-select--sm';
  select.ariaLabel = labels.column?.trim() || 'Column';
  input.className = 'cm-input cm-input--sm';
  input.inputMode = 'numeric';
  apply.className = 'cm-button cm-button--secondary cm-button--sm';
  apply.type = 'button';
  apply.textContent = labels.apply?.trim() || 'Apply';
  label.append(bounds, input);
  editor.append(summary, select, label, apply);
  (table.closest('.cm-data-table__scroll') ?? table).before(editor);
  const stopGuide = observeDataTableResizeGuide(table);

  const widthLabel = labels.width?.trim() || 'Width (px)';
  let handles: HTMLElement[] = [];
  function close(): void {
    editor.open = false;
    summary.focus();
  }

  function updateWidth(save = false): void {
    const handle = handles[select.selectedIndex];
    const boundary = handle?.closest('table') === table ? measureDataTableResizeBoundary(handle) : null;
    bounds.textContent = boundary ? `${widthLabel} (${boundary.minimum}–${boundary.maximum})` : widthLabel;
    input.ariaInvalid = null;
    if (!save) {
      input.value = boundary ? String(boundary.value) : '';
      return;
    }
    const value = Number(input.value.trim() || NaN);
    if (!boundary || !Number.isInteger(value)) {
      input.ariaInvalid = 'true';
      input.focus();
      return;
    }
    close();
    commit(handle, boundary, value - boundary.value);
  }

  summary.addEventListener('click', () => {
    if (editor.open) return;
    handles = [...head.querySelectorAll<HTMLElement>(resizer)];
    select.length = 0;
    for (const handle of handles) {
      const option = create('option');
      option.text = handle.ariaLabel ?? '';
      select.add(option);
    }
    updateWidth();
  });
  select.addEventListener('change', () => updateWidth());
  apply.addEventListener('click', () => updateWidth(true));
  editor.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && editor.open) {
      event.stopPropagation();
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && event.target === input && !event.isComposing) event.preventDefault();
  });
  return () => {
    stopGuide();
    editor.remove();
  };
}
