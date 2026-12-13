# DataTable contract

Status: Active

Component: `DataTable`

## Purpose and data model

DataTable renders application-owned tabular data with portable sorting, selection, and pagination
requests. `id` is a stable kebab-case prefix. `columns` is a non-empty ordered collection with unique
kebab-case `key`, non-empty escaped `header`, optional `sortable`, and optional `align` (`start`,
`center`, or `end`). `rows` contains unique kebab-case `id` values and a `cells` record keyed by
columns. Cell values are strings, finite numbers, or null and are rendered as escaped text.
Rows may set `selectable` to false to declare that their selection checkbox is disabled.
An optional non-empty `visibleColumnKeys` collection of unique keys selects and orders rendered
columns. Every key must identify a declared column; row cells remain validated against the complete
column collection.

Applications format dates, numbers, status labels, and links before or around this baseline.
The shared API includes logical column pinning and opt-in resizing. Applications own remote queries
and persistence of column state. DataTable supports local single-column sorting. Multi-sort and
interactive reordering are VueForge compatibility features. Use trusted adapter composition, such as
a Vue slot or authored HTML, when cells or headers require richer content.

## Structure and states

The root owns `cm-data-table`, the shared controller marker, current sort/page data attributes, and
selected-count state. It contains a responsive table scroll region and, when `pageCount > 1`, a
pagination navigation region with Button controls. An optional ordered `pageSizeOptions` collection
renders a page-size Select and must contain the current positive `pageSize`. When non-negative `totalRows` is
provided, DataTable derives `pageCount`, renders the visible row range, and keeps both summaries in
sync with page-size requests. Caption, headers, cells, state messages, labels, templates, and
attributes are escaped. Loading takes precedence over error; error takes precedence over empty rows.

Presentation props map to the same stable table modifiers as Table. `density="compact"` is the only
non-default density. Sorting uses `aria-sort` on the owning `<th>` and a Button. Selection uses
native checkboxes with row-specific accessible names. The select-all checkbox covers only enabled
rendered rows and exposes native checked, indeterminate, or disabled state. Selection changes retain
already selected disabled rows while adding or removing only eligible rows.
Selection and sorting accessible names are localizable through required-placeholder templates:
`selectRowLabelTemplate` uses `{row}`, while the ascending, descending, and clear-sort templates use
`{column}`. Vanilla HTML carries the sort templates in data attributes so the shared runtime can preserve
the localized name throughout the sort cycle.

## Interaction and ownership

Activating a sortable header cycles unsorted → ascending → descending → unsorted, updates rendered
sort state optimistically, and reports `sortChange`. With manual sorting (the default), the
application supplies rows in the requested order. Client sorting reorders local rows and restores
their original order when cleared. Selection updates native controls and reports
`selectionChange` in rendered row order. Previous and next buttons clamp to `1...pageCount`, update
the requested page, and report `pageChange`; applications replace rows for that page. Changing the
page-size select reports `pageSizeChange`, resets the requested page to one, and reports that page
change when necessary. DataTable calculates page count only when `totalRows` is supplied; it never
slices or fetches rows. Summary templates require their documented placeholders. Visible previous
and next text is independent from the buttons' accessible labels so both can be localized.

Vue owns interaction directly. Server-rendered Vanilla HTML markup uses the shared DataTable controller.
The initial HTML remains a readable native table without JavaScript. Controlled Vue props are
authoritative on rerender, while Vanilla applications are authoritative when replacing server markup.
The Vanilla controller supports single-column client sorting on a fully rendered table through
`data-cm-data-table-sort-mode="client"`. See the [DataTable guide](../../docs/components/data-tables.md)
for the authored row and cell attributes.

Vue also supports custom contents in the pagination region. The `pagination` slot receives
`page`, `pageCount`, `pageSize`, `pageSizeOptions`, `totalRows`, and `renderedRowCount`.

The historical Vue adapter supports header keyboard and pointer reordering within each pin group.
`update:columnOrder` and `column-reorder-end` send the complete normalized column key array on
commit. Vanilla applications keep authoring the column order in HTML.

For row details in Vanilla, place a native `button type="button"` with `data-cm-data-table-expand`,
`aria-expanded`, and `aria-controls` in the data row. Give the details `tr` the corresponding ID
and `cm-data-table__expanded-row`, with both rows in the same table body. Mark collapsed details
`hidden`. The runtime updates visibility and `aria-expanded` and sends
`cm:data-table-expansion-change` with `{ rowId, expanded }` from the owning table root.
The optional `data-cm-data-table-expand-label` and `data-cm-data-table-collapse-label` supply the
localized accessible names. Closing while focus is inside the details returns focus to its button.

The Vanilla details stay mounted, so enabled named controls still submit while hidden. The
application owns any decision to disable those controls. Vue mounts its scoped detail content
while the row is expanded.

## Accessibility and security

Supply `caption` unless nearby context already names the data. `scrollRegionLabel` names the
scroll viewport independently of the table caption and pagination. A label containing
non-whitespace text adds `role="region"`, `tabindex="0"`, and the trimmed `aria-label` to
`cm-data-table__scroll` in server and client output. Users can Tab to the viewport and scroll
with the browser's native keys. An omitted, empty, or whitespace-only label leaves the viewport
without those attributes. In Vanilla HTML, author the three attributes directly on
`cm-data-table__scroll` when opting in.

The table uses native buttons and checkboxes inside a semantic table. Loading and error states
use a polite status cell without hiding an already focused control. All collection data is untrusted
plain data and is contextually escaped; executable accessors and raw markup are rejected.

The stable loading status is the portable DataTable fallback. Applications that require skeleton
rows compose `Skeleton` with an authored `Table`; DataTable does not own a second layout model.

With resizable columns, each adjacent resizable pair has a focusable vertical separator.
Pointer drag, Left or Right Arrow, and double-click redistribute the pair's combined width,
within the two columns' size bounds. Double-click fits the first column to its widest
rendered cell. Enhancement adds one **Column widths** disclosure for a table with at least one
resizable boundary. It offers each resizable boundary by the separator's accessible name,
prefills the current width, and accepts whole-pixel values. Applying uses the current boundary and
clamps the value to the displayed range. Invalid text is marked and keeps focus in the width field.
Apply and Escape return focus to the disclosure. Escape and invalid input leave widths unchanged. The editor's labels are localizable
through the [DataTable guide](../../docs/components/data-tables.md#resizing-columns).

Vue reports `update:columnWidths` during a resize and `column-resize-end` at the end.
Vanilla dispatches the corresponding `cm:data-table-column-widths-change` and
`cm:data-table-column-resize-end` events. Applying a width through the disclosure emits one change
and one resize-end through the same path as a committed separator action.

A column's `pinned` value of `start` or `end` keeps it at that logical edge while the table scrolls.
The Vue adapter groups the visible columns by pin side and retains each group's order. Vanilla
HTML authors the same final order. The measured header widths determine cumulative offsets for
adjacent pins and are updated after a resize. Native selection, sorting, and resizing controls
keep their own behavior in pinned cells.

Vue accepts host records when `rowKey` is set. String keys and column keys read own properties
through dot paths. A row key function receives the original row and its source index before client
sorting or paging. A missing path uses the source index, and finite numbers convert to strings.
Duplicate or malformed keys are dropped. Cell and expanded-row slots and the selection predicate
receive the original record. Vanilla templates render the resulting stable string row IDs and
cell values directly.
