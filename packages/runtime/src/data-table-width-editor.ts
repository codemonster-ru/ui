import {
  dataTableResizeHandles,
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
) {
  let handles = dataTableResizeHandles(table);
  if (!handles.length) return;

  const create = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag) => table.ownerDocument.createElement(tag);
  const editor = create('details');
  const summary = create('summary');
  const controls = create('div');
  const select = create('select');
  const bounds = create('span');
  const label = create('label');
  const input = create('input');
  const apply = create('button');
  editor.className = 'cm-data-table__width-editor';
  summary.className = 'cm-button cm-button--ghost cm-button--sm';
  select.className = 'cm-select cm-select--sm';
  input.className = 'cm-input cm-input--sm';
  input.inputMode = 'numeric';
  apply.className = 'cm-button cm-button--secondary cm-button--sm';
  apply.type = 'button';
  label.append(bounds, input);
  controls.append(select, label);
  controls.appendChild(create('span')).append(apply);
  editor.append(summary, controls);
  (table.closest('.cm-data-table__scroll') ?? table).before(editor);
  const stopGuide = observeDataTableResizeGuide(table);

  let widthLabel: string;
  function close(): void {
    editor.open = false;
    summary.focus();
  }

  function refresh(action?: 'reset' | 'apply'): void {
    const previous = handles[select.selectedIndex];
    handles = dataTableResizeHandles(table);
    select.length = handles.length;
    handles.forEach((handle, index) => {
      select.options[index].text = handle.ariaLabel ?? '';
    });
    const selected = handles.indexOf(previous);
    select.selectedIndex = Math.max(0, selected);
    const handle = handles[select.selectedIndex];
    const boundary = handle && measureDataTableResizeBoundary(handle);
    bounds.textContent = boundary ? `${widthLabel} (${boundary.minimum}–${boundary.maximum})` : widthLabel;
    if (action === 'reset' || selected < 0) {
      input.ariaInvalid = null;
      input.value = boundary ? String(boundary.value) : '';
      return;
    }
    if (action !== 'apply') return;
    const value = Number(input.value.trim() || NaN);
    if (!boundary || !Number.isInteger(value)) {
      input.ariaInvalid = 'true';
      input.focus();
      return;
    }
    close();
    commit(handle, boundary, value - boundary.value);
  }

  const reset = () => refresh('reset');
  summary.onclick = reset;
  select.onfocus = () => refresh();
  select.onchange = reset;
  apply.onclick = () => refresh('apply');
  editor.onkeydown = (event) => {
    if (event.key === 'Escape' && editor.open) {
      event.stopPropagation();
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && event.target === input && !event.isComposing) event.preventDefault();
  };
  return {
    update(labels: WidthEditorLabels = {}) {
      summary.textContent = labels.trigger?.trim() || 'Column widths';
      select.ariaLabel = labels.column?.trim() || 'Column';
      widthLabel = labels.width?.trim() || 'Width (px)';
      apply.textContent = labels.apply?.trim() || 'Apply';
      if (editor.open) refresh();
    },
    dispose(this: void) {
      stopGuide();
      editor.remove();
    },
  };
}
