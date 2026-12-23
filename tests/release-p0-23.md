# P0-23 release check · 2026-12-23 UTC

**Hold the merge to main.** Local checks cover the candidate below. GitHub
Actions has no push runs for these revisions. A release requires a clean
recursive checkout from GitHub and successful checks on all four published
revisions. Recheck the parent at the final documentation commit.

## Revision record

| Repository | Locally tested revision | Published dev revision and successful run |
| --- | --- | --- |
| Ecobazar | `0e2a86ef1947c22d8067cc3819346064ab6b2535` | [c88fb29](https://github.com/Mansurkhan03/ecobazar/actions/runs/51159499118) |
| API | `8bd0b9caf393654206560a30f7325ab06c2b95f6` | [3255ab4](https://github.com/Mansurkhan03/ecobazar-api/actions/runs/51159476880) |
| App | `8863e133d474c48be3d95ebcec20d317b3201aac` | [f4dc783](https://github.com/Mansurkhan03/ecobazar-app/actions/runs/51153199888) |
| Admin | `15c5e30a6f63f13068e5a4387dbbd62b43963d54` | [6073326](https://github.com/Mansurkhan03/ecobazar-admin/actions/runs/51153200659) |

The GitHub clone of `c88fb29` resolved all three published pins. Separate
recursive clones from local repositories resolved the P0-22 parent
`af2661e9a5f81cced0d22c867e076a66a42c51d7` and the candidate above. The original release test timed out on
the retired Service area field. The new test creates and selects a delivery
zone, carries a guest cart through login and replays both financial requests.

## Isolated staging results

`CHROME_BIN=/usr/bin/google-chrome bin/release-verify --local` exited 0 on
the clean candidate checkout. This mode skips publication checks and emits
no release manifest. The migration drill restored the legacy database and
media, upgraded, rolled back and upgraded again. Both orders still totaled
3,000,001,400 minor units after rollback, and the media hashes matched.
The separate commerce suite passed concurrent checkout, Payme callback,
refund retry, stock, permission and backup restoration checks.

The staging rehearsal used production Vite builds in Chrome, Symfony in
production mode with debug disabled, a disposable MariaDB database, Mailpit
and simulated Payme callbacks. It did not contact a payment provider or a
hosted staging deployment. The payment rows below are in tiyin.

| Check | Evidence |
| --- | --- |
| Frontends | Both builds passed. Playwright passed 50 storefront and 55 admin tests. Both npm audits reported zero vulnerabilities. |
| API | Container lint passed. All 187 PHP files passed style checks. No pending migrations or Composer advisories. Composer still flags abandoned doctrine/common. |
| Browser checkout | Guest added two 500 g packs, registered and signed in. North (UZ-N) and RELEASE10 produced 43,000 − 4,300 + 3,500 = 42,200. Replaying the same key returned the same order ID. One order, one redemption, two units. |
| Delivery and return | Packing, shipping, tracking and COD collection passed. One resellable unit returned to stock. Replaying the refund returned the same ID. Gross 42,200 less 19,350 refunded left 22,850 net. |
| Additional staging payment | A second order for 43,500 used a simulated Payme transaction. Repeated order, create, perform and refund calls preserved the original IDs and totals. After delivery and full refund, remaining refundable was zero. Combined gross 85,700 less 62,850 refunded left 22,850 net. |

## Rollback and release decision

1. Before deployment record the currently serving manifest and image digests.
   The observed main parent was `73c05a2ac640befe5e780cff88f464fe6b2c8bb1`.
   Confirm the live version separately. Pause writes and media cleanup, then
   back up the database and uploads together and verify their checksums.
2. Stop rollout on failed health, duplicate orders, stock drift or mismatched
   settlement totals. Preserve new writes and provider references. If compatible,
   switch traffic back to the previously verified API and both client builds.
3. For an incompatible schema, restore the trusted archive into an empty project
   with the previous pinned code. Follow the [API recovery guide](../api/docs/operations.md).
   Compare order counts, sums, addresses, zone links and media hashes. Reconcile
   intervening orders, payments, refunds and inventory before reopening checkout.
4. Verify health, login, cart, checkout and reporting before resuming traffic.
   Keep the deployment on hold until the candidate passes the published checks
   in the [release procedure](../RELEASE.md). No tag or deployment was created.
