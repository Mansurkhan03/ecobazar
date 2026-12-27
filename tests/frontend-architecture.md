# Sprint 3 frontend architecture

## Component boundaries

Admin keeps its existing hash routes. Directory coordinates loading, pagination
and navigation protection. The three table views in features/directory receive
rows and emit changes. Role drafts live in a map keyed by account ID. Reloads
reconcile only visible entries. Saving deletes only the confirmed draft. The
filters composable restores route state before requesting a page.

PromoCodes coordinates list, create and edit routes. features/promos/api.ts owns
HTTP requests. draft.ts converts Unix seconds to UTC form values and serializes
only editable fields. Empty dates and limits become null. A zero minimum stays
zero. Usage counts never enter a write request.

## Shared controls

Each standalone client ships the same five Vue files in src/shared/ui. Change
both copies together. The parent runs tests/ui-contract.test.cjs to catch drift.

| Component | Public contract |
| --- | --- |
| UiButton | Defaults to type button. Native click, default and loading slots. Loading disables the control and sets aria-busy. Use type submit explicitly. |
| UiInput | String v-model, optional trim, disabled and loading props. Forwards native attributes and keyboard events. |
| FormField | Label and optional error. Bind the default slot's control object to the input for unique IDs, aria-invalid and aria-describedby. |
| UiModal | Boolean v-model, label and loading props. Native modal dialog, default slot with close, Escape when idle and focus restoration on close. |
| UiTable | Label, loading, head slot for header rows and default slot for body rows. The named region supports keyboard scrolling. |

## CSS inventory and ownership

The original storefront style.css and commerce.css repeated #e5e5e5 seven
times, #edf2ee three times and #00b207 twice. The admin styles repeated
#dce5da and #617167. Repeated spacing included 8, 12, 16 and 24 px. Common
text rules included 14 px, weight 600 and the Poppins stack. Each client's
styles/tokens.css owns these values. Its style.css defines import order.

- Storefront base controls live in styles/base.css. layouts/store.css owns
  the shell and 760 px navigation rules. Catalog cards and product details
  live in features/catalog. Unreferenced hero, line, filters and cart-layout
  rules were removed after checking templates and dynamic classes.
- commerce.css retains the shared cart, wishlist and summary layout at 800 px.
  Billing and payment styles load with features/checkout/checkout.css.
- Admin styles/base.css owns native controls, tables and editors. The shell
  changes at 720 px. Dashboard chart layouts at 980 and 720 px load with the
  dashboard. Product media styles load with the editor. Directory tables
  switch to labeled rows using container width, while promo tables scroll.

## Layout verification

Run the [production measurement commands](initial-load.md) on both
revisions with different screenshot directories. Compare catalog, checkout,
promo list and promo create at 390, 768 and 1440 px with the same Chromium.
The layout test rejects document overflow and page exceptions. Inspect visual
differences separately. The directory suite also exercises 390 px scrolling,
long emails, audit diffs and touch actions.

## P2 · 32 — Interface languages

Both clients use English source phrases as fallback text. The first render waits for
the language saved under `ecobazar.locale` in that origin's local storage. The
storefront and admin can use different languages. Only Uzbek and Russian load a
Vue I18n composer and a separate dictionary. Unsupported preferences, unavailable
chunks and missing phrases fall back to readable English. Use `$tr` for labels,
accessible names and controlled status codes, `$num` and `$date` for display, and
the money formatter with the original currency and integer minor units. Keep
input values, query parameters, timestamps on the wire, SKU and status codes
unchanged. Audit timestamps and gateway records retain their explicit UTC format.

Each client sends Accept-Language. The API translates known error text and field
messages while preserving HTTP status, propertyPath, machine codes and quote data.
Clients must branch on those stable fields. An error already received from the
server keeps its original language until another request.

### Content policy

Product and category names, variant labels, descriptions, store pages, delivery
names and customer text currently have one stored source. Display that source
verbatim, even if it matches a UI phrase. For future editorial translations use
a separate record per entity ID, field and locale. The editor supplies and
reviews each version. Resolve an exact locale first and fall back to the original
field if absent. Never translate customer text, identifiers, order snapshots or
historical prices automatically. This feature does not migrate existing content.

### Regression checks

Add new UI phrases to both dictionaries of the affected client. Run
`node --test tests/ui-contract.test.cjs`, each client's `npm run check` and
`npm test`, then the isolated API commerce suite. The locale specs cover the
three languages, reload, form state, prices, dates and stable request values.
