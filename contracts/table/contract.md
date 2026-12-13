# Table contract

Status: Active

Component: `Table`

## Purpose and structure

Table provides a responsive visual frame around an authored native `<table>`. Its stable structure is
`cm-table-wrap` → `cm-table__scroll` → `table.cm-table`. Root attributes and consumer classes apply
to the outer wrapper. The inner `cm-table__scroll` element owns horizontal scrolling.

The optional caption renders before all row groups. A non-empty `caption` slot replaces the escaped
plain-text `caption` prop. The `header`, default, and `footer` slots render inside `<thead>`, `<tbody>`,
and `<tfoot>` respectively; absent groups are omitted. Slot authors remain responsible for valid
`tr`, `th`, `td`, `scope`, and header relationships.

## Presentation

`density="compact"`, `striped`, `columnDividers`, and `stickyHeader` add stable modifier classes.
The Vue `VfTable` export retains the `compact` boolean. An explicit `density` takes precedence.
Sticky headers operate inside the horizontal scroll region and require authored header cells.
Presentation never changes table semantics, source order, or keyboard behavior.

## Accessibility and security

Use a caption when surrounding context does not already name the table. `scrollRegionLabel` names
the scroll viewport independently of the table caption. A label containing non-whitespace text
adds `role="region"`, `tabindex="0"`, and the trimmed `aria-label` to `cm-table__scroll` in server
and client output. This lets users Tab to the viewport and scroll with the browser's native keys.
An omitted, empty, or whitespace-only label leaves the viewport without those attributes. In
Vanilla HTML, author the three attributes directly on `cm-table__scroll` when opting in.

Table keeps native table semantics and does not handle keyboard events. Slot markup crosses each
adapter's trusted composition boundary. Caption text and attributes are escaped. Untrusted data
must not be promoted to a slot.
