# Initial load and API measurements (P2-18)

Run from a clean checkout with Node 22 and Chromium. The dev workflow saves the two JSON lines as an artifact. To use system Chrome, set CHROME_BIN to its executable path.

```sh
for project in app admin; do
  (cd "$project" && npm ci && VITE_API_URL=/api npm run check)
done
(cd app && npx playwright install chromium)
node tests/initial-load.cjs app/dist admin/dist
(cd api && SHOP_TEST_CLIENTS=1 bin/test-commerce)
```

The browser opens a fresh 390 × 844 page for each production build. It visits the shop home page with twelve fixture products and the signed-out admin page. The script counts unique requested assets through network idle. JS and CSS use gzip bytes, fonts and images use file bytes. HTML, JSON and protocol overhead are excluded. Real traffic varies with product images, caching and viewport size.

| Client and revision | JS | CSS | Fonts | Images | Total bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| App baseline (7eec137) | 49,338 | 5,004 | 23,632 | 161,590 | 239,564 |
| App P2-18 | 49,078 | 2,979 | 23,632 | 161,590 | 237,279 |
| Admin baseline (e665eb7) | 56,265 | 2,667 | 15,884 | 1,948 | 76,764 |
| Admin P2-18 | 46,573 | 1,993 | 15,884 | 1,948 | 66,398 |

The storefront defers the shop filters, cart and checkout styles. Demo sections carry their own styles. The first catalog image has high priority. Later cards use native lazy loading. Image bytes were unchanged in this viewport. Admin routes now load their page components on demand.

The commerce suite uses a disposable MariaDB instance. With one order, the compact JSON profile shrank from 1,211 bytes at 1721b34 to 329 bytes. The median of five local GET /me calls was 32.97 ms before and 30.58 ms after in sample runs. Timing varies with host load. The test checks that additional orders leave the profile unchanged.

For GET /admin/products?limit=1 with eleven products and an image on the first, the database Com_select counter increased by 15 before and 6 after. It includes authentication and other work on that isolated server. Pagination and filtering now run in SQL. The existing primary keys and product variant foreign key index serve these page and batch lookups. Arbitrary substring searches can still scan rows.

## Sprint 3 budgets and review procedure

The 390 × 844 fixture above is unchanged. Node 22 and system Chrome measured
these bytes with VITE_API_URL=/api. The before builds used app 30468f2 and
admin 209b64e.

| Build | JS | CSS | Fonts | Images | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| App before | 49,190 | 2,979 | 23,632 | 161,590 | 237,391 |
| App Sprint 3 | 49,333 | 2,659 | 23,632 | 161,590 | 237,214 |
| Admin before | 46,646 | 1,993 | 15,884 | 1,948 | 66,471 |
| Admin Sprint 3 | 47,225 | 2,307 | 15,884 | 1,948 | 67,364 |

The reviewed Sprint 3 rows are in initial-load-baseline.json. JS and total
have 5% headroom. CSS has 10% because a small rule is a larger share of these
small bundles. Fonts and fixture images have no growth allowance. Limits round
down to whole bytes. A decrease elsewhere cannot offset an over-limit type.

From the parent with the builds above, run:

```sh
node --test tests/load-budget.test.cjs tests/ui-contract.test.cjs
node tests/initial-load.cjs app/dist admin/dist > initial-load.jsonl
node tests/load-budget.cjs initial-load.jsonl
node tests/frontend-layout.cjs app/dist admin/dist layout-screenshots
```

The dev workflow writes a byte comparison to the job summary. Its initial-load
artifact contains the raw JSON lines, initial-load-report.json and screenshots,
including on a budget failure. The budget command exits nonzero for missing or
inconsistent measurements and reports the asset type, change from baseline and
bytes over the limit. The tests inflate each type independently.

To update the baseline, build the previous and proposed revisions with the same
Node, Chromium, fixtures and viewport. Repeat measurements in fresh contexts.
Inspect added requests and justify any increase in the review. Copy only the
approved five byte counts into each client's entry in initial-load-baseline.json,
retain the old comparison here, and run the checks again. Never update the
baseline automatically in CI.

## Storefront and admin redesign

The Sprint 3 figures above predate the promotional homepage and redesigned
sign-in page. The current fixture serves the category card response, an empty
homepage feed and a 204 telemetry acknowledgement. Other unknown requests
still fail. Measurements used Node 22, system Chrome, the same 390 × 844
viewport and the same twelve product images for both builds.

| Production build | JS | CSS | Fonts | Images | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| App 4398d30 | 57,680 | 6,662 | 23,632 | 955,979 | 1,043,953 |
| App with deferred imagery | 57,734 | 6,681 | 23,632 | 365,483 | 453,530 |
| Admin 0d09442 | 58,572 | 6,173 | 15,884 | 1,948 | 82,577 |
| Admin with responsive promo form | 58,579 | 6,173 | 15,884 | 1,948 | 82,584 |

Three fresh runs produced the same final counts. The storefront now waits for
the catalog before rendering the gallery and uses a lazy image for the seasonal
banner. This defers 590,496 bytes. The first screen still loads the farmer,
delivery and herbs artwork (247,486 bytes combined), service icons and the
homepage components. Admin loads the new sign-in illustration, navigation
and dashboard styles. The baseline reflects these designs. The percentage
limits and zero growth allowance for images and fonts remain unchanged.
