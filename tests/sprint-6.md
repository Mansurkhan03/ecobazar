# Sprint 6 operating guide

## Catalog images

Rebuild the PHP image before running the commerce suite. Both PHP Dockerfiles
enable AVIF and WebP in GD. Keep the upload directory shared between PHP and
the static file server. Back up the entire directory. The original quality-88
WebP URL remains valid for older clients, order history and existing uploads.
When a source is large enough the API generates 192, 384, 768 and 1280 pixel
widths without upscaling. Product `imageSources` entries align with `images`.
Missing entries use the original URL. Pruning an unused original also removes
its derivatives. Keep old files in place when rolling back.

### Local comparison

The baseline is app commit `18da3d0`. Use PHP 8.5 with GD, AVIF, WebP and
installed API vendor packages. Point the test at a production baseline build
with `VITE_API_URL=/api`. Build the current app with the same URL. Run from
the parent checkout with Chromium installed.

```sh
CHROME_BIN=/usr/bin/google-chrome node tests/media-budget.cjs /path/to/baseline/dist
```

The test serves eight distinct product URLs using the same 1320 × 881 source
from the storefront. Chrome uses a fresh context at DPR 1, 20 ms latency and
2.5 MB/s download. The table shows the median LCP of three alternating loads,
product image response bytes and page CLS. Results are local lab measurements.

| Width | Card / detail AVIF | Original bytes | New bytes | LCP before → after | CLS before → after |
| --- | --- | ---: | ---: | ---: | ---: |
| 390 | 192 / 384 | 3,000,128 | 70,712 | 300 → 300 ms | 0.0157 → 0.0157 |
| 1440 | 384 / 768 | 3,000,128 | 239,752 | 1,280 → 372 ms | 0.0096 → 0.0096 |

## Weekly dependency review

Each repository owns its own `.github/dependabot.yml`. Publish the file on the
default branch for scheduling. Version PRs target `dev` on Mondays at 06:00
Asia/Tashkent. Minor and patch updates are grouped per ecosystem. Major updates
remain individual. The parent checks Actions, the clients check npm and Actions,
and API checks Composer, npm in `tools/openapi` and Actions. No workflow enables
automatic merging. Keep required reviews and successful checks in the branch rules.

1. Inspect the manifest, lockfile, release notes, install scripts and migration
   requirements. Split a failing group to isolate the package. Keep major changes
   separate. Never hand-edit the dependency graph or discard the lockfile.
2. Reproduce from a clean checkout with Node 22 and `npm ci`. Run the client
   audit, lint, typecheck, production build and Playwright. For API run
   `bin/bootstrap`, Composer validation and audit, `bin/test-migration`,
   `npm ci --prefix tools/openapi` and `SHOP_TEST_CONTRACTS=1 bin/test-commerce`.
   Review any generated contract changes in both clients.
3. Reject unexpected lockfile drift. Merge reviewed child PRs only after checks
   pass. Update parent pins and run the recursive integration checks before release.
4. For rollback revert the dependency commit including its matching lockfile,
   reinstall with `npm ci` or `composer install`, retest and restore the last
   verified parent pins. Review schema compatibility before redeploying.

Local update rehearsal in disposable copies regenerated Vite 6.4.5 → 6.4.6
in both clients and reproduced the tracked locks. An older API lock from the
parent of `3255ab4` resolved API Platform 4.4.8 → 4.4.12 and passed validation.
Check the first hosted PR separately after rollout.

## Incident response

The API on-call engineer owns availability and coordinates recovery. The
storefront or admin maintainer investigates client events. If no one acknowledges
within 10 minutes, escalate to the release owner. Use the private operations
channel configured for `bin/health-alert`.

- Set `SHOP_RELEASE` to the deployed API commit and `VITE_RELEASE` at each client
  build to that client's commit (7–40 lowercase hexadecimal characters). Set
  `VITE_API_URL` to the configured API endpoint. Production must leave
  `MONITOR_CONTROL` empty. Keep `METRICS_TOKEN` server-side.
- Use **Admin → Overview → System events**. Reload to inspect the latest 300
  events from the last 15 minutes. The single-host store uses a locked file
  at `api/var/shop-events.json`. Give PHP write access outside the public root.
  Set `MONITOR_FILE` to persistent private storage for deployment continuity.
  Replicas need shared storage with working file locks. This panel is not a
  long-term archive. A failed write must not interrupt checkout.
- Match the response's `X-Request-ID` with the panel and proxy access log.
  An API event records the calling client build when supplied. Standalone browser
  events receive their own request ID. Only fixed event categories and release
  identifiers are accepted. Browser events are untrusted signals. The client
  sends at most ten per page. Keep equivalent rate limits at other ingress points.
  Exclude URLs, user details, request bodies, credentials, tokens and exception
  text from incident reports. Check host and external proxy logging separately.
- Run the host probe every minute. It checks health, database, SMTP, checkout
  failures (default 10% with at least five attempts), five server errors, ten
  requests of at least 1,500 ms or twenty browser events over 15 minutes.
  The separate GitHub uptime workflow checks public health every 15 minutes.
  Repeated notifications use the existing cooldown. A healthy probe after an
  incident sends recovery. Run `python3 tests/health-alert.py` for loopback
  webhook checks without contacting the operations channel.
- On isolated staging only, set `MONITOR_CONTROL=staging` and POST
  `/api/admin/monitoring/control` as an administrator. Expect HTTP 500,
  then verify its release and ID in the panel. Disable the control afterwards.
  The commerce suite exercises this route, client telemetry and role restrictions.
- During an incident check deployment timing, health, database and SMTP first.
  For slow calls inspect the route and database load. For browser failures
  compare affected release IDs and verify media and API reachability. Roll back
  to the last compatible build if a deployment introduced the fault. Check a
  staging order, rerun the probe and confirm the recovery notification. Record
  times, release IDs and the corrective action without customer data.
