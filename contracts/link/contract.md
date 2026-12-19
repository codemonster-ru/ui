# Link contract

Status: Active

Component: `Link`

## Purpose and native element

Link renders one native `<a>` for navigation. `href` is required and non-empty. The anchor owns
`cm-link`, optional finite presentation modifiers, and no wrapper. Safe native attributes and
listeners are forwarded to it, including `target`, `rel`, `download`, `hreflang`, `referrerpolicy`,
and ARIA attributes. Consumer classes merge after contract classes.

The default slot is the accessible link content. Link does not accept router objects or resolve a
framework router component; applications bind router-generated href strings to the native contract.

## Skip link

Load `@codemonster-ru/ui-utilities/utilities.css` and add `cm-skip-link` to a Link at the start
of the page. Point it to the main content.
It stays in the Tab order and appears above the page on focus. Give the destination an `id`
matching the fragment and `tabindex="-1"` so following the link moves focus there.

## Security and interaction

When `target="_blank"` is present and `rel` is absent, adapters render
`rel="noopener noreferrer"`. An explicit rel is preserved. Link does not implement disabled state,
synthetic keyboard behavior, or click suppression. Use a button when an action cannot navigate.
