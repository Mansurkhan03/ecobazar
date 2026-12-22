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
