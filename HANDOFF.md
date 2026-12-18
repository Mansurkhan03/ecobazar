# Ecobazar handoff

**Start with P1 · 12** in `/home/mansurkhan/ecobazar/admin`.

## Repository & branch status

Clean snapshot on 2026-12-19 immediately before this handoff commit. Run `git rev-parse HEAD` in the root for the parent SHA including this file. All three submodule pins match their checkouts.

| Repository | Branch | Commit |
| --- | --- | --- |
| `ecobazar` | `dev` | `17c73880d3fb0249e5291bfecda59e10df5fe3f0` |
| `api` | `dev` | `ca6d23b153974f8b606abce5216badd81b61826c` |
| `app` | `dev` | `cd4abdd9f2142c4707617f08ca6967dfba46b0cf` |
| `admin` | `dev` | `c50756cda1e52a50acb81e36735b5e66d62c56be` |

**Do not merge or push to `main` until the remaining P1 tasks are complete and the owner explicitly approves.**

The requested deployment target `v2.0.0` is already tagged at parent `73c05a2` through P1 · 09. P1 · 10–11 came later on `dev`. Keep the tag intact. When approved, deploy `api` with pending Doctrine migrations first, then `app` and `admin`. See [RELEASE.md](RELEASE.md) and [API operations](api/docs/operations.md).

## Completed work on dev

- **P0 · 01–04** — Checkout uses `quote.items` and reconfirms on `409 PRICE_CHANGED`. Inventory adjustments, returns and refunds are idempotent, with duplicate-return and over-refund guards.
- **P0 · 05–06** — The storefront serializes cart updates. Both clients sign out locally even when offline.
- **P1 · 07** — Separate collections and completed-refund aggregations drive `grossRevenue`, `refundedAmount` and signed `netRevenue` in responsive UZS charts.
- **P1 · 08–09** — Pagination reset and clamping, plus 390 px Audit Log filters and expandable diffs.
- **P1 · 10** — Dedicated Admin routes such as `#/products`, `#/products/:id` and `#/products/new`. Legacy `?id=` links redirect. Back/Forward restores filters and pagination.

## Next immediate task — P1 · 11 complete, start P1 · 12

**P1 · 11** is committed in Admin `c50756c` and pinned by parent `17c7388`. With 21 categories and `limit=20`, deleting #21 on page 2 removes `page=2` and shows all 20 rows on page 1. See `admin/src/Records.vue`, `admin/src/pagination.js` and `admin/tests/pagination.spec.js`. The one-based API in `api/src/Component/Shop/Administration.php` needed no changes.

ESLint, Prettier and production builds passed for both milestones. Admin Playwright passed 40/40 for P1 · 10 and 42/42 for P1 · 11.

**P1 · 12** — In `admin/src/Directory.vue`, saving one staff member reloads all rows. Key unsaved role drafts by user ID. Add a Playwright test that edits two users, saves one and verifies the second draft survives. Preserve RBAC and self-lockout protection.

## Remaining backlog

- **P1 · 13** — Check Staff and PromoCodes at 390 px and fix remaining overflow. Extend `admin/tests/directory-layout.spec.js`.
- **P1 · 14–17** — Modularize storefront `Customer.vue` and `Market.vue`, plus Admin `Records.vue` and `Editor.vue`. Align catalog pricing and order tracking. Source delivery zones, currency and store settings from the API.
- **P2 · 18** — Adopt TypeScript at API boundaries with `vue-tsc --noEmit`, optimize pagination and payloads, and clean up images and CSS.
- **External** — Configure Payme Business live credentials securely.

## Working conventions & guardrails

- Never commit `.env` files, secrets or test artifacts.
- Before committing code, run relevant Playwright tests, ESLint, Prettier and a production build. In `admin/` use Node 22, `npm run check` and `CHROME_BIN=/usr/bin/google-chrome npm test -- --workers=2`.
- Commit each changed submodule on `dev`, then commit its updated pointer on parent `dev`. Check all four working trees and `git submodule status`.
