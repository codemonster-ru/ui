import { CmRuntime, createCmDataTableController } from '@codemonster-ru/ui-runtime';
import { renderToString } from '@vue/server-renderer';
import { mount } from '@vue/test-utils';
import { createSSRApp, h, nextTick, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import CmDataTable from './data-table/CmDataTable.vue';
import VfDataTable from './data-table/VfDataTable.vue';
import type { CmDataTableCellValue, CmDataTableColumn, CmDataTableRow } from './data-table/data-table.types';
import CmTable from './table/CmTable.vue';
import { expectCmWarning } from '../internal/expect-warning';

const columns = [
  { key: 'name', header: 'Name', sortable: true },
  { key: 'status', header: 'Status' },
];
const rows = [
  { id: 'apollo', cells: { name: 'Apollo', status: 'Active' } },
  { id: 'zephyr', cells: { name: 'Zephyr', status: 'Paused' } },
];

describe('Vue data table components', () => {
  it('keeps the owned root id and classes when SSR receives mixed-case attributes', async () => {
    const host = document.createElement('div');
    host.innerHTML = await renderToString(
      h(CmDataTable, {
        id: 'ledger',
        columns,
        class: 'authored',
        ID: 'conflicting-id',
        CLASS: 'conflicting-class',
        'data-cm-controller': 'conflicting-controller',
        'data-authored': 'retained',
      }),
    );

    const root = host.firstElementChild;
    expect(root?.id).toBe('ledger');
    expect(root?.className).toBe('cm-data-table authored');
    expect(root?.getAttribute('data-cm-controller')).toBe('data-table');
    expect(root?.getAttribute('data-authored')).toBe('retained');
  });

  it('groups pins around the visible order and recomputes offsets when a pinned column is hidden', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'project-pins',
        columns: [
          { key: 'actions', header: 'Actions', pinned: 'end' },
          { key: 'status', header: 'Status' },
          { key: 'name', header: 'Name', pinned: 'start' },
          { key: 'team', header: 'Team', pinned: 'start' },
          { key: 'priority', header: 'Priority', pinned: 'end' },
        ],
        rows: [{ id: 'apollo', cells: { name: 'Apollo', team: 'Core', status: 'Open', priority: 'High' } }],
        columnOrder: ['priority', 'team', 'status', 'name', 'actions'],
      },
    });
    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toEqual([
      'Team',
      'Name',
      'Status',
      'Priority',
      'Actions',
    ]);

    const width = (key: string, value: number) => {
      wrapper.get(`thead th[data-cm-data-table-column="${key}"]`).element.getBoundingClientRect = () =>
        ({ width: value }) as DOMRect;
    };
    width('team', 72);
    width('actions', 80);
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    const offset = (key: string) =>
      wrapper
        .get<HTMLElement>(`tbody td[data-cm-data-table-column="${key}"]`)
        .element.style.getPropertyValue('--cm-data-table-pin-offset');
    expect(offset('name')).toBe('72px');
    expect(offset('priority')).toBe('80px');

    await wrapper.setProps({ visibleColumnKeys: ['name', 'status', 'priority'] });
    expect(offset('name')).toBe('0px');
    expect(offset('priority')).toBe('0px');
    wrapper.unmount();
  });

  it('resizes the adjacent pair through its labelled keyboard separator and reports final widths', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns: [
          { ...columns[0], minWidth: '90px' },
          { ...columns[1], minWidth: '72px' },
          { key: 'total', header: 'Total', resizable: false },
        ],
        rows,
        resizableColumns: true,
        defaultColumnWidths: { name: '120px', status: '80px', total: '150px' },
      },
    });
    const headers = wrapper.findAll<HTMLTableCellElement>('th[data-cm-data-table-column]');
    for (const [index, width] of [120, 80, 150].entries()) {
      headers[index].element.getBoundingClientRect = () => ({ width }) as DOMRect;
    }
    const handles = wrapper.findAll('[role="separator"]');
    expect(handles).toHaveLength(1);
    expect(handles[0].attributes('aria-label')).toBe('Resize Name column');
    expect(handles[0].attributes('aria-orientation')).toBe('vertical');
    expect(headers[0].get('button').attributes('data-cm-data-table-sort')).toBe('name');

    await handles[0].trigger('keydown', { key: 'ArrowRight' });
    const expected = { name: '128px', status: '72px', total: '150px' };
    expect(wrapper.emitted('update:columnWidths')).toEqual([[expected]]);
    expect(wrapper.emitted('column-resize-end')).toEqual([[expected]]);
    expect(headers[0].element.style.inlineSize).toBe('128px');
    expect(headers[1].element.style.inlineSize).toBe('72px');
    expect(handles[0].attributes('aria-valuenow')).toBe('128');
    expect(handles[0].attributes('aria-valuemax')).toBe('128');
    wrapper.unmount();
  });

  it('leaves controlled widths and their accessible value in place when the consumer declines resizing', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'controlled-resize',
        columns,
        rows,
        resizableColumns: true,
        columnWidths: { name: '120px', status: '80px' },
      },
    });
    const headers = wrapper.findAll<HTMLTableCellElement>('th[data-cm-data-table-column]');
    for (const header of headers) {
      header.element.getBoundingClientRect = () =>
        ({ width: Number.parseFloat(header.element.style.inlineSize) }) as DOMRect;
    }
    const handle = wrapper.get('[role="separator"]');
    await handle.trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.emitted('update:columnWidths')).toEqual([[{ name: '128px', status: '72px' }]]);
    expect(headers[0].element.style.inlineSize).toBe('120px');
    expect(handle.attributes('aria-valuenow')).toBe('120');
    wrapper.unmount();
  });

  it('takes ownership of an enhanced SSR width editor and follows visible resizable boundaries', async () => {
    const props = {
      id: 'hydrated-width-editor',
      columns: [...columns, { key: 'team', header: 'Team' }],
      defaultColumnWidths: { name: '120px', status: '80px', team: '100px' },
      resizableColumns: true,
      actionLabels: { widthEditor: { trigger: 'Column sizes' } },
    };
    const visibleColumnKeys = ref<string[] | null>(null);
    const onResize = vi.fn();
    const view = () =>
      h(CmDataTable, { ...props, visibleColumnKeys: visibleColumnKeys.value, onColumnResizeEnd: onResize });
    const app = createSSRApp(view);
    const host = document.createElement('div');
    document.body.append(host);
    host.innerHTML = await renderToString(app);
    const editor = '.cm-data-table__width-editor';
    const runtime = new CmRuntime().register('data-table', createCmDataTableController);
    expect(host.querySelector(editor)).toBeNull();

    runtime.start(host);
    const enhanced = host.querySelector(editor);
    expect(enhanced?.querySelector('summary')?.textContent).toBe('Column widths');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      app.mount(host);
      await nextTick();
      expect(warning).not.toHaveBeenCalled();
      expect(host.querySelectorAll(editor)).toHaveLength(1);
      expect(host.querySelector(editor)).not.toBe(enhanced);
      expect(host.querySelector(`${editor} summary`)?.textContent).toBe('Column sizes');

      for (const header of host.querySelectorAll<HTMLElement>('th[data-cm-data-table-column]')) {
        header.getBoundingClientRect = () => ({ width: Number.parseFloat(header.style.inlineSize) }) as DOMRect;
      }
      const disclosure = host.querySelector<HTMLDetailsElement>(editor)!;
      const summary = disclosure.querySelector('summary')!;
      const opened = new Promise((resolve) => disclosure.addEventListener('toggle', resolve, { once: true }));
      summary.click();
      await opened;
      const chooser = disclosure.querySelector('select')!;
      expect(Array.from(chooser.options, ({ text }) => text)).toEqual(['Resize Name column', 'Resize Status column']);
      chooser.selectedIndex = 1;
      chooser.dispatchEvent(new Event('change'));
      const input = disclosure.querySelector('input')!;
      expect(input.value).toBe('80');
      input.value = '107';
      disclosure.querySelector('button')?.click();
      await nextTick();
      expect(onResize).toHaveBeenCalledExactlyOnceWith({ name: '120px', status: '107px', team: '73px' });
      expect(document.activeElement).toBe(summary);

      visibleColumnKeys.value = ['name'];
      await nextTick();
      expect(host.querySelector(editor)).toBeNull();
      visibleColumnKeys.value = ['name', 'status'];
      await nextTick();
      expect(host.querySelectorAll(editor)).toHaveLength(1);
    } finally {
      warning.mockRestore();
      app.unmount();
      runtime.stop(host);
      host.remove();
    }
  });

  it.each(['current', 'historical'])(
    'updates a live %s width editor through column and label changes',
    async (adapter) => {
      const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return { width: Number.parseFloat(this.style.inlineSize) || 0 } as DOMRect;
      });
      const order = ref(['name', 'status', 'team', 'total']);
      const visible = ref([...order.value]);
      const titles = ref([
        ...columns.map((column) => ({ ...column })),
        { key: 'team', header: 'Team' },
        { key: 'total', header: 'Total' },
      ]);
      const labels = ref({
        widthEditor: { trigger: 'Column sizes', column: 'Column choice', width: 'Size', apply: 'Save' },
      });
      const resize = vi.fn();
      const wrapper = mount(
        {
          render() {
            const props = {
              id: 'live-width-editor',
              columns: titles.value,
              columnOrder: order.value,
              visibleColumnKeys: visible.value,
              defaultColumnWidths: { name: '120px', status: '80px', team: '100px', total: '90px' },
              resizableColumns: true,
              onColumnResizeEnd: resize,
            };
            return adapter === 'current'
              ? h(CmDataTable, { ...props, actionLabels: labels.value })
              : h(VfDataTable, { ...props, labels: labels.value });
          },
        },
        { attachTo: document.body },
      );
      try {
        await nextTick();
        const editor = wrapper.get<HTMLDetailsElement>('.cm-data-table__width-editor').element;
        const summary = editor.querySelector('summary')!;
        const chooser = editor.querySelector('select')!;
        const input = editor.querySelector('input')!;
        const submit = editor.querySelector('button')!;
        const options = () => Array.from(chooser.options, ({ text }) => text);
        summary.click();
        chooser.selectedIndex = 1;
        chooser.dispatchEvent(new Event('change'));
        input.value = '102';
        input.focus();

        order.value = ['team', 'total', 'status', 'name'];
        titles.value[1].header = 'Stage';
        Object.assign(labels.value.widthEditor, {
          trigger: 'Widths',
          column: 'Visible column',
          width: 'Pixels',
          apply: 'Apply now',
        });
        await nextTick();
        expect(options()).toEqual(['Resize Team column', 'Resize Total column', 'Resize Stage column']);
        expect(chooser.selectedOptions[0].text).toBe('Resize Stage column');
        expect(summary.textContent).toBe('Widths');
        expect(chooser.ariaLabel).toBe('Visible column');
        expect(input.labels?.[0].textContent).toMatch(/^Pixels /u);
        expect(submit.textContent).toBe('Apply now');
        expect(input.value).toBe('102');
        expect(document.activeElement).toBe(input);

        chooser.focus();
        visible.value = ['name', 'team', 'total'];
        await nextTick();
        expect(options()).toEqual(['Resize Team column', 'Resize Total column']);
        expect(chooser.selectedIndex).toBe(0);
        expect(input.value).toBe('100');
        expect(document.activeElement).toBe(chooser);
        expect(resize).not.toHaveBeenCalled();
        input.value = '110';
        submit.click();
        expect(resize).toHaveBeenCalledExactlyOnceWith({ name: '120px', status: '80px', team: '110px', total: '80px' });
        expect(document.activeElement).toBe(summary);
      } finally {
        wrapper.unmount();
        geometry.mockRestore();
      }
    },
  );

  it('renders authored Table groups and consumer root attributes', () => {
    const wrapper = mount(CmTable, {
      attrs: { class: 'consumer', 'aria-label': 'Invoices' },
      props: { density: 'compact', striped: true },
      slots: { default: '<tr><td>INV-42</td></tr>', header: '<tr><th>Number</th></tr>' },
    });
    expect(wrapper.classes()).toEqual(['cm-table-wrap', 'consumer']);
    expect(wrapper.get('table').classes()).toEqual(['cm-table', 'cm-table--compact', 'cm-table--striped']);
    expect(wrapper.attributes('aria-label')).toBe('Invoices');
  });

  it('preserves named table scroll viewports through hydration and removes their attributes for a blank label', async () => {
    const label = ref('  Invoice "columns" & totals  ');
    const view = () =>
      h('main', [
        h(CmTable, { scrollRegionLabel: label.value, 'aria-label': 'Invoice example' }),
        h(CmDataTable, { id: 'current', columns, scrollRegionLabel: label.value }),
        h(VfDataTable, { id: 'historical', columns, scrollRegionLabel: label.value }),
      ]);
    const app = createSSRApp(view);
    const host = document.createElement('div');
    host.innerHTML = await renderToString(app);
    const selector = '.cm-table__scroll, .cm-data-table__scroll';
    const viewports = Array.from(host.querySelectorAll(selector));
    expect(viewports).toHaveLength(3);
    for (const viewport of viewports) {
      expect(viewport.getAttribute('role')).toBe('region');
      expect(viewport.getAttribute('tabindex')).toBe('0');
      expect(viewport.getAttribute('aria-label')).toBe('Invoice "columns" & totals');
      expect(viewport.firstElementChild?.tagName).toBe('TABLE');
    }
    expect(host.querySelector('.cm-table-wrap')?.getAttribute('aria-label')).toBe('Invoice example');

    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      app.mount(host);
      await nextTick();
      expect(warning).not.toHaveBeenCalled();
      const hydratedViewports = Array.from(host.querySelectorAll(selector));
      expect(hydratedViewports).toHaveLength(viewports.length);
      hydratedViewports.forEach((viewport, index) => {
        expect(viewport).toBe(viewports[index]);
        expect(viewport.getAttribute('aria-label')).toBe('Invoice "columns" & totals');
      });

      label.value = '   ';
      await nextTick();
      for (const viewport of viewports) {
        expect(viewport.hasAttribute('role')).toBe(false);
        expect(viewport.hasAttribute('tabindex')).toBe(false);
        expect(viewport.hasAttribute('aria-label')).toBe(false);
      }
    } finally {
      app.unmount();
      warning.mockRestore();
    }
  });

  it('cycles DataTable sort without reordering application-owned rows', async () => {
    const wrapper = mount(CmDataTable, { props: { id: 'projects', columns, rows } });
    await wrapper.get('[data-cm-data-table-sort]').trigger('click');
    expect(wrapper.emitted('update:sort')).toEqual([[{ key: 'name', direction: 'ascending' }]]);
    expect(wrapper.findAll('[data-cm-data-table-row]').map((row) => row.attributes('data-cm-data-table-row'))).toEqual([
      'apollo',
      'zephyr',
    ]);
  });

  it('sorts a complete client-side data set before paging and keeps empty values last', async () => {
    const items = [
      { id: 'empty', cells: { name: null } },
      { id: 'tenth', cells: { name: 'Project 10' } },
      { id: 'second', cells: { name: 'Project 2' } },
      { id: 'first', cells: { name: 'Project 1' } },
    ];
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows: items,
        sortingMode: 'client',
        paginationMode: 'client',
        pageSize: 2,
      },
    });
    const ids = () =>
      wrapper.findAll('[data-cm-data-table-row]').map((row) => row.attributes('data-cm-data-table-row'));
    expect(ids()).toEqual(['empty', 'tenth']);
    await wrapper.get('[data-cm-data-table-sort]').trigger('click');
    expect(ids()).toEqual(['first', 'second']);
    await wrapper.get('[data-cm-data-table-sort]').trigger('click');
    expect(ids()).toEqual(['tenth', 'second']);
    await wrapper.get('[data-cm-data-table-page-action="next"]').trigger('click');
    expect(ids()).toEqual(['first', 'empty']);
    expect(wrapper.get('.cm-data-table__pagination-summary').text()).toBe('3-4 of 4');

    await wrapper.setProps({ rows: items.slice(0, 2) });
    expect(ids()).toEqual(['tenth', 'empty']);
    expect(wrapper.get('[data-cm-data-table-page-action="previous"]').attributes('disabled')).toBeDefined();
  });

  it('preserves selection across pages and applies the row predicate to visible rows', async () => {
    const wrapper = mount(CmDataTable<CmDataTableRow>, {
      props: {
        id: 'projects',
        columns,
        rows,
        paginationMode: 'client',
        pageSize: 1,
        selectable: true,
        selectedRowIds: ['zephyr'],
        rowSelectable: (row: CmDataTableRow) => row.id !== 'zephyr',
      },
    });
    const selectAll = wrapper.get<HTMLInputElement>('[data-cm-data-table-select-all]');
    await selectAll.setValue(true);
    expect(wrapper.emitted('update:selectedRowIds')).toEqual([[['apollo', 'zephyr']]]);
    await selectAll.setValue(false);
    expect(wrapper.emitted('update:selectedRowIds')).toEqual([[['apollo', 'zephyr']], [['zephyr']]]);
    await wrapper.get('[data-cm-data-table-page-action="next"]').trigger('click');
    const selection = wrapper.get<HTMLInputElement>('[data-cm-data-table-select-row]').element;
    expect(selection.checked).toBe(true);
    expect(selection.disabled).toBe(true);
  });

  it('keeps manual pages in the order delivered by the application', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows: [...rows].reverse(),
        sortingMode: 'client',
        pagination: true,
        paginationMode: 'manual',
        page: 2,
        totalRows: 18,
      },
    });
    await wrapper.get('[data-cm-data-table-sort]').trigger('click');
    expect(wrapper.findAll('[data-cm-data-table-row]').map((row) => row.attributes('data-cm-data-table-row'))).toEqual([
      'zephyr',
      'apollo',
    ]);
    expect(wrapper.emitted('sortChange')).toEqual([[{ key: 'name', direction: 'ascending' }]]);
    await wrapper.setProps({ pagination: false });
    expect(wrapper.find('.cm-data-table__pagination').exists()).toBe(false);
  });

  it('renders the requested visible column order', () => {
    const wrapper = mount(CmDataTable, {
      props: { id: 'projects', columns, rows, visibleColumnKeys: ['status'] },
    });
    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual(['Status']);
    expect(wrapper.findAll('tbody td').map((cell) => cell.text())).toEqual(['Active', 'Paused']);
  });

  it('applies column order and widths without dropping unspecified visible columns', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns: [
          { ...columns[0], width: '8rem', maxWidth: '20rem' },
          { ...columns[1], minWidth: '5rem', verticalAlign: 'middle', nowrap: true },
        ],
        rows,
        columnWidths: { name: '12rem' },
        columnOrder: ['removed', 'status', 'status'],
      },
    });
    const headings = wrapper.findAll<HTMLTableCellElement>('thead th');
    expect(headings.map((heading) => heading.text())).toEqual(['Status', 'Name']);
    expect(headings[1].element.style.inlineSize).toBe('12rem');
    expect(headings[1].element.style.maxInlineSize).toBe('20rem');
    const status = wrapper.get<HTMLTableCellElement>('tbody td');
    expect(status.element.style.minInlineSize).toBe('5rem');
    expect(status.element.style.verticalAlign).toBe('middle');
    expect(status.element.style.whiteSpace).toBe('nowrap');
    await wrapper.setProps({ columnWidths: {} });
    expect(headings[1].element.style.inlineSize).toBe('8rem');
  });

  it('expands a controlled detail row only after the caller accepts the update', async () => {
    const wrapper = mount(CmDataTable<CmDataTableRow>, {
      props: { id: 'projects', columns, rows, expandedRowKeys: [], selectable: true },
      slots: {
        'expanded-row': ({ row, rowKey, rowIndex }: { row: CmDataTableRow; rowKey: string; rowIndex: number }) =>
          h('p', `${rowIndex + 1}. ${rowKey}: ${String(row.cells.status)}`),
      },
    });
    const trigger = wrapper.get('button[aria-expanded]');
    expect(trigger.attributes()).toMatchObject({ 'aria-expanded': 'false', 'aria-label': 'Expand Apollo' });
    await trigger.trigger('click');
    expect(wrapper.emitted('update:expandedRowKeys')).toEqual([[['apollo']]]);
    expect(wrapper.find('.cm-data-table__expanded-row').exists()).toBe(false);
    await wrapper.setProps({ expandedRowKeys: ['apollo'] });
    const detail = wrapper.get('#projects-expanded-apollo');
    expect(detail.text()).toBe('1. apollo: Active');
    expect(detail.get('td').attributes('colspan')).toBe('4');
    expect(trigger.attributes()).toMatchObject({
      'aria-expanded': 'true',
      'aria-label': 'Collapse Apollo',
      'aria-controls': 'projects-expanded-apollo',
    });
    await trigger.trigger('click');
    expect(wrapper.emitted('update:expandedRowKeys')).toEqual([[['apollo']], [[]]]);
    expect(wrapper.find('#projects-expanded-apollo').exists()).toBe(true);
  });

  it('uses default expansion and replaces data with inaccessible placeholder rows while loading', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows,
        defaultExpandedRowKeys: ['apollo'],
        loading: true,
        loadingVariant: 'skeleton',
        loadingRows: 2,
      },
      slots: { 'expanded-row': 'Additional project details' },
    });
    expect(wrapper.get('tbody').attributes('aria-busy')).toBe('true');
    expect(wrapper.findAll('tbody tr[aria-hidden="true"]')).toHaveLength(2);
    expect(wrapper.findAll('tbody .cm-skeleton')).toHaveLength(4);
    expect(wrapper.get('[role="status"]').text()).toBe('Loading...');
    expect(wrapper.findAll('[data-cm-data-table-row]')).toHaveLength(0);
    await wrapper.setProps({ loading: false });
    expect(wrapper.get('tbody').attributes('aria-busy')).toBeUndefined();
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(wrapper.get('#projects-expanded-apollo').text()).toBe('Additional project details');
    await wrapper.get('button[aria-expanded="true"]').trigger('click');
    expect(wrapper.find('#projects-expanded-apollo').exists()).toBe(false);
  });

  it('retains the loaded rows and covers them with a loading mask', async () => {
    const wrapper = mount(CmDataTable, {
      props: { id: 'projects', columns, rows, loading: true, loadingVariant: 'mask', error: true },
      slots: { loading: '<span>Updating projects</span>' },
    });
    expect(wrapper.get('table').element.hasAttribute('inert')).toBe(true);
    const firstRow = wrapper.get('[data-cm-data-table-row="apollo"]').element;
    expect(wrapper.get('.cm-data-table__loading-mask[role="status"]').text()).toBe('Updating projects');
    await wrapper.setProps({ loading: false, error: false });
    expect(wrapper.get('table').element.hasAttribute('inert')).toBe(false);
    expect(wrapper.get('[data-cm-data-table-row="apollo"]').element).toBe(firstRow);
    expect(wrapper.find('.cm-data-table__loading-mask').exists()).toBe(false);
  });

  it('composes scoped cell and heading slots inside a native table', async () => {
    const wrapper = mount(CmDataTable<CmDataTableRow>, {
      props: { id: 'projects', columns, rows },
      slots: {
        caption: 'Project catalogue',
        'header-name': ({ column }: { column: CmDataTableColumn }) => h('strong', column.header),
        'cell-name': ({
          row,
          value,
          rowIndex,
        }: {
          row: CmDataTableRow;
          value: CmDataTableCellValue;
          rowIndex: number;
        }) => h('a', { href: `/projects/${row.id}` }, `${rowIndex + 1}. ${String(value)}`),
        footer: '<tr><td colspan="2">End of results</td></tr>',
      },
    });
    expect(wrapper.get('table > caption').text()).toBe('Project catalogue');
    expect(wrapper.get('th button strong').text()).toBe('Name');
    expect(wrapper.get('th button').attributes('aria-label')).toBe('Sort Name ascending');
    expect(wrapper.get('tbody td a').attributes('href')).toBe('/projects/apollo');
    expect(wrapper.get('tbody td a').text()).toBe('1. Apollo');
    expect(wrapper.get('tfoot > tr > td').text()).toBe('End of results');
    await wrapper.get('th button').trigger('click');
    expect(wrapper.emitted('update:sort')).toEqual([[{ key: 'name', direction: 'ascending' }]]);
  });

  it('honors the loading, error and empty slot precedence even with blank fallback text', async () => {
    const wrapper = mount(CmDataTable, {
      props: { id: 'projects', columns, loading: true, error: true, loadingText: '' },
      slots: {
        loading: '<span>Waiting for projects</span>',
        error: '<span>Projects unavailable</span>',
        empty: '<span>Nothing found</span>',
      },
    });
    expect(wrapper.get('td[role="status"]').text()).toBe('Waiting for projects');
    await wrapper.setProps({ loading: false });
    expect(wrapper.get('td[role="status"]').text()).toBe('Projects unavailable');
    await wrapper.setProps({ error: false });
    expect(wrapper.get('td[role="status"]').text()).toBe('Nothing found');
    await wrapper.setProps({ rows });
    expect(wrapper.find('td[role="status"]').exists()).toBe(false);
  });

  it('reports selection in rendered order and page requests', async () => {
    const wrapper = mount(CmDataTable, {
      props: { id: 'projects', columns, rows, selectable: true, page: 2, pageCount: 3 },
    });
    await wrapper.findAll<HTMLInputElement>('[data-cm-data-table-select-row]')[1].setValue(true);
    await wrapper.get('[data-cm-data-table-page-action="next"]').trigger('click');
    expect(wrapper.emitted('selectionChange')).toEqual([[['zephyr']]]);
    expect(wrapper.emitted('pageChange')).toEqual([[3]]);
  });

  it('preserves disabled selections when selecting eligible rows', async () => {
    const constrainedRows = [{ ...rows[0], selectable: false }, rows[1]];
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows: constrainedRows,
        selectable: true,
        selectedRowIds: ['apollo'],
      },
    });
    const inputs = wrapper.findAll<HTMLInputElement>('[data-cm-data-table-select-row]');
    expect(inputs[0].attributes('disabled')).toBeDefined();
    await wrapper.get<HTMLInputElement>('[data-cm-data-table-select-all]').setValue(true);
    expect(wrapper.emitted('selectionChange')).toEqual([[['apollo', 'zephyr']]]);
  });

  it('reports a page-size request and resets the requested page', async () => {
    const wrapper = mount(CmDataTable, {
      global: { stubs: { teleport: true } },
      props: {
        id: 'projects',
        columns,
        rows,
        page: 2,
        pageSize: 10,
        pageSizeOptions: [10, 25, 50],
        totalRows: 25,
      },
    });
    await wrapper.get('button.cm-select[data-cm-data-table-page-size-control]').trigger('click');
    await wrapper.get('[role="option"][data-cm-select-value="25"]').trigger('click');
    expect(wrapper.emitted('pageSizeChange')).toEqual([[25]]);
    expect(wrapper.emitted('pageChange')).toEqual([[1]]);
    expect(wrapper.attributes('data-cm-data-table-page-size')).toBe('25');
    expect(wrapper.attributes('data-cm-data-table-page-count')).toBe('1');
    expect(wrapper.get('.cm-data-table__pagination-summary').text()).toBe('1-25 of 25');
    expect(wrapper.get('.cm-data-table__page-summary').text()).toBe('Page 1 of 1');
  });

  it('renders custom pagination summaries and visible button text', () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows,
        page: 2,
        pageSize: 10,
        totalRows: 25,
        pageSummaryTemplate: 'Viewing page {page} of {pageCount}',
        paginationSummaryTemplate: 'Rows {firstRow}–{lastRow} of {totalRows}',
        previousPageText: 'Go back',
        nextPageText: 'Go forward',
      },
    });
    expect(wrapper.get('.cm-data-table__pagination-summary').text()).toBe('Rows 11–20 of 25');
    expect(wrapper.get('.cm-data-table__page-summary').text()).toBe('Viewing page 2 of 3');
    expect(wrapper.get('[data-cm-data-table-page-action="previous"]').text()).toBe('Go back');
    expect(wrapper.get('[data-cm-data-table-page-action="next"]').text()).toBe('Go forward');
  });

  it('preserves custom sort and row-selection labels through interaction', async () => {
    const wrapper = mount(CmDataTable, {
      props: {
        id: 'projects',
        columns,
        rows,
        selectable: true,
        selectAllLabel: 'Select every row',
        selectRowLabelTemplate: 'Select the row for {row}',
        sortAscendingLabelTemplate: 'Sort by {column} in ascending order',
        sortDescendingLabelTemplate: 'Sort by {column} in descending order',
        clearSortLabelTemplate: 'Reset sort order for {column}',
      },
    });
    const sort = wrapper.get('[data-cm-data-table-sort]');
    expect(sort.attributes('aria-label')).toBe('Sort by Name in ascending order');
    expect(wrapper.findAll('[data-cm-data-table-select-row]')[0].attributes('aria-label')).toBe(
      'Select the row for Apollo',
    );
    await sort.trigger('click');
    expect(sort.attributes('aria-label')).toBe('Sort by Name in descending order');
    await sort.trigger('click');
    expect(sort.attributes('aria-label')).toBe('Reset sort order for Name');
  });

  it('warns about invalid table input and renders what is left', () => {
    const duplicateColumn = expectCmWarning(/Invalid DataTable column/u, () =>
      mount(CmDataTable, { props: { id: 'projects', columns: [columns[0], columns[0]], rows } }),
    );
    expect(duplicateColumn.findAll('thead th')).toHaveLength(1);

    const unsafeCell = expectCmWarning(/Invalid DataTable row due to invalid cell: bad\.name\. Skipped\./u, () =>
      mount(CmDataTable, {
        props: { id: 'projects', columns, rows: [{ id: 'bad', cells: { name: Number.NaN } }] },
      }),
    );
    expect(unsafeCell.findAll('tbody tr[data-cm-data-table-row]')).toHaveLength(0);

    const missingPageSize = expectCmWarning(/pageSizeOptions must contain pageSize/u, () =>
      mount(CmDataTable, {
        props: { id: 'projects', columns, rows, pageSize: 10, pageSizeOptions: [25, 50] },
        global: { stubs: { teleport: true } },
      }),
    );
    expect(missingPageSize.findAll('[role="option"]').map((option) => option.text())).toContain('10');

    const unsafeRow = expectCmWarning(/Invalid DataTable row/u, () =>
      mount(CmDataTable, {
        props: { id: 'projects', columns, rows: [{ ...rows[0], selectable: 'no' as unknown as boolean }] },
      }),
    );
    expect(unsafeRow.findAll('tbody tr[data-cm-data-table-row]')).toHaveLength(0);

    const missingColumn = expectCmWarning(/Invalid DataTable visible column/u, () =>
      mount(CmDataTable, { props: { id: 'projects', columns, rows, visibleColumnKeys: ['missing'] } }),
    );
    expect(missingColumn.findAll('thead th')).toHaveLength(0);

    const missingPlaceholder = expectCmWarning(/selectRowLabelTemplate must contain \{row\}/u, () =>
      mount(CmDataTable, { props: { id: 'projects', columns, rows, selectRowLabelTemplate: 'Select a row' } }),
    );
    expect(missingPlaceholder.find('table').exists()).toBe(true);
  });
});
