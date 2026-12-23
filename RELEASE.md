# Release and rollback

A release is the parent commit plus its three gitlink SHAs. The branch entries in .gitmodules affect explicit remote updates. Normal recursive checkout uses the committed SHAs, including when newer dev commits exist.

## Configure CI access

Create a fine-grained GitHub PAT owned by an account with access to ecobazar, ecobazar-api, ecobazar-app and ecobazar-admin. Select all four repositories and grant Contents read access. Obtain organization approval or SSO authorization if required. In the parent repository, open Settings → Secrets and variables → Actions and add SUBMODULES_TOKEN. Rotate it before expiration. Keep the token out of repository files.

Checkout uses this PAT for recursive submodules and the verification fetches. GitHub Actions converts GitHub SSH submodule URLs to HTTPS for token authentication. The job's separate GITHUB_TOKEN receives Contents write permission to create the parent GitHub Release and attach its manifest. Enable Actions in the parent repository.

## Verify locally

Use Linux, Git with access to all origins, Bash, Docker Compose v2 supporting !reset overrides, Node 22, npm, Python 3, curl, tar and setsid. Install OpenSSL and Chromium's OS dependencies or set CHROME_BIN to a compatible installed Chrome executable.

Commit parent changes and initialize submodules with git submodule update --init --recursive. Run bin/release-verify. The script requires clean parent and submodule trees, exact gitlink matches, and submodule commits reachable from fetched origin branches. Detached checkouts of older published release commits are supported. It never advances gitlinks to branch tips.

Verification exports the pinned submodule sources to a temporary directory, installs locked dependencies, checks and builds both clients, and creates an isolated API stack with generated test credentials. It runs the legacy migration and rollback drill, API commerce, browser smoke and restore tests. A separate isolated stack serves the API in production mode with debugging disabled for the production frontend builds. Mailpit and the simulated Payme callbacks keep the drill independent of external services. The browser creates the catalog, uploads an image, buys two items with COD, fulfills the order, and verifies stock, paid status and analytics. It also tracks the shipment, returns one item, checks the inspected stock increase and verifies the recorded cash refund in both clients. The guest cart must survive login. The selected delivery zone must appear in the order address. The browser replays both checkout and refund requests with their original keys and verifies the original IDs, single order, stock and net revenue. Only initial Admin provisioning uses the CLI.

Reserve localhost ports 18507, 18509, 18511, 18512, 18521 and 18522 while running. Run one verification per host. Exit and signal traps remove the named test containers and volumes. Failed runs retain their temporary source directory for diagnosis and remove the success manifest. A hard process kill or host failure can require manual cleanup of that run's ecobazar-release-* and ecobazar-test-* Compose projects. Inspect project labels before removing anything.

Successful runs write `.release/manifest.json`, which Git ignores. Every successful CI run uploads a workflow artifact and writes a summary. A version tag such as `v1.0.0` also creates or updates the GitHub Release with the manifest. Manual dispatch becomes available when the workflow is on the default branch. A manual workflow_dispatch run on a branch performs verification and publishes an artifact. Select an existing version tag for a manual release attachment.

## Publish a release

1. Merge reviewed dev changes into main separately in api, app and admin, using each repository's pull request and CI checks. Push all three main branches first.
2. Switch the parent to main and pull it. In each submodule, fetch origin, switch to main and fast-forward to origin/main. Review git diff --submodule=log, then commit the three updated gitlinks in the parent. Include the reviewed parent release tooling from dev.
3. Run bin/release-verify against that committed parent. Review the manifest and checks, then push parent main.
4. Create and push an annotated version tag, for example git tag -a v1.0.0 -m "Ecobazar 1.0.0" followed by git push origin v1.0.0.
5. Wait for the Verify release workflow to succeed. Check the attached manifest against the intended parent and submodule commits before deployment. Configure GitHub rulesets to protect main and release tags against deletion, force pushes and unreviewed changes.

## Production deployment and rollback

Follow [the API operations guide](api/docs/operations.md) for secrets, migrations, backups, SMTP, persistent uploads and the production Compose override. The verification workflow publishes evidence and does not deploy production.

Use a dedicated release directory and the approved version tag.

```sh
git clone --branch v1.0.0 --recurse-submodules git@github.com:Mansurkhan03/ecobazar.git ecobazar-v1.0.0
cd ecobazar-v1.0.0
git rev-parse HEAD
git submodule status --recursive
```

Compare its gitlinks with the manifest. Install from composer.lock and each package-lock.json, build the frontends with their production VITE_API_URL, and record image digests and frontend artifacts for this release. Set VITE_STOREFRONT_URL to the public storefront origin matching STOREFRONT_URL before the app build. Deploy the generated robots.txt and sitemap proxy ahead of the history fallback as described in app/README.md. Verify a direct product page reload and check that /sitemap.xml returns XML. Configure api/docker-compose.yml plus api/compose.production.yml with stable deployment project names and persistent database, TLS and upload storage. Keep production environment files and JWT keys in secret storage.

The supplied production Compose stack binds ports 80 and 443 and mounts the API source directory. For an immediate switch, use separate hosts behind a traffic router and retain the previous host, source directory, media access and compiled assets. Both releases must see the same authoritative orders and uploads. A single in-place Compose deployment requires a restart for rollback.

Back up the database and media before migrations. Configure the production override and secrets as described in the API guide and run `api/bin/setup-local` before `api/bin/bootstrap` on the candidate host. The setup script creates a private `.env`. Give the container’s PHP user read access to the public defaults (for a fresh checkout containing only the example defaults, use `chmod 0644 api/.env`). Keep credentials in the restricted `.env.compose` file. Check `/api/health` and verify the database and media are the expected production stores before routing traffic. Verify checkout on staging and health-check both static frontends, then switch the deployment proxy to the tested release. Retain the previous complete release's artifacts and configuration.

An immediate traffic rollback is possible only when the previous API remains compatible with the migrated database and current data. Switch the proxy back to the previous API image and both previous frontend builds as one release. Use its manifest to verify the matching commits. Avoid rebuilding during an incident because floating base images and external packages can change.

For incompatible schema changes, pause writes and follow the tested database-and-media restoration procedure in api/docs/operations.md. Reconcile orders accepted since the backup before reopening checkout. Changing Git commits alone does not undo migrations or restore data. Determine compatibility and rehearse restoration before promoting each release.

## Monitoring and disaster recovery

Use a root-controlled, reviewed deployment at /srv/ecobazar on a Linux Compose host with Python 3.11+, GnuPG 2.2+, rclone, OpenSSL and GNU tar. The jobs use the API's configured Compose project. See [operations](api/docs/operations.md) for write pauses, metrics semantics and recovery. These scripts do not back up external Aiven databases or external media stores.

### Private configuration

Create /etc/ecobazar/ops.env owned by root, mode 0600. Use one shell-safe assignment per line without export and single-quote literal values. Replace the example values before use. Generate independent secrets with openssl rand -hex 32. Store a recovery copy of every encryption key and its date range separately from backups. Keep older keys for retained archives.

```dotenv
PRODUCTION_HEALTH_URL='https://api.example.org/api/health'
METRICS_TOKEN='replace-with-random-token'
CHECKOUT_ERROR_THRESHOLD=0.10
CHECKOUT_MIN_ATTEMPTS=5
ALERT_COOLDOWN_SECONDS=3600
ALERT_WEBHOOK_URL='https://hooks.example.org/replace'
BACKUP_ENCRYPTION_KEY='replace-with-random-passphrase'
BACKUP_REMOTE_URI='vault:private-bucket/ecobazar'
RCLONE_CONFIG='/etc/ecobazar/rclone.conf'
BACKUP_DIR='/var/lib/ecobazar/backups'
BACKUP_KEEP=14
```

Configure the vault remote with rclone config --config /etc/ecobazar/rclone.conf for S3, MinIO, B2 or another rclone backend. Restrict the file to 0600 and the remote permissions to a dedicated prefix with read, write, list and delete. Enable provider-side versioning or independent immutable copies. The uploader reads back the ciphertext to verify SHA-256 before publishing the checksum. Each successful run keeps the latest BACKUP_KEEP completed pairs, independently on each side. Multiple runs per day consume multiple slots. A configured remote failure exits nonzero with no silent fallback. For isolated local testing only, unset BACKUP_REMOTE_URI and set BACKUP_LOCAL_ONLY=1.

Use a private 0700 BACKUP_DIR on encrypted storage with room for plaintext, encrypted output and the readback copy. Scratch directories are removed on exit. After a power loss inspect for abandoned plaintext before resuming. Protect Docker's data directory too. Only encrypted archives and checksum files are uploaded.

Put the matching METRICS_TOKEN in api/.env.compose and recreate the php service using api/bin/compose up -d php. Route /api/metrics only to trusted callers. Health checks expect status ok at the full /api/health URL. Host checks also verify the database and SMTP greeting, and alert at or above the configured fraction after the minimum attempts. A new incident, a changed failure type or recovery notifies immediately. Repeat alerts wait for cooldown. Preserve /var/lib/ecobazar/monitor between runs. Checks exit nonzero throughout an incident, including cooldown.

Use a Slack or generic webhook accepting JSON with a text field. For Telegram supply the full bot sendMessage URL and TELEGRAM_CHAT_ID. For host email set ALERT_EMAIL_TO, ALERT_EMAIL_FROM, ALERT_SMTP_HOST and optional ALERT_SMTP_PORT (587), ALERT_SMTP_USER and ALERT_SMTP_PASSWORD. Use an independent STARTTLS relay. Test delivery before scheduling.

### Install and rehearse

Run as root on the deployment host. Use the manual commands only in the intended environment. Pause writes and pruning for the snapshot. Coordinate the same pause for scheduled backups and any catch-up runs after downtime.

```sh
cd /srv/ecobazar
set -a
. /etc/ecobazar/ops.env
set +a
bin/health-alert --test
bin/health-alert
bin/backup-offsite
bin/restore-drill --max-age-hours 36
install -m 0644 ops/systemd/ecobazar-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ecobazar-healthcheck.timer ecobazar-backup.timer
systemctl list-timers 'ecobazar-*'
journalctl -u ecobazar-backup.service -u ecobazar-healthcheck.service
```

The monitor runs every minute and backup at 02:00 UTC with persistent catch-up. For cron on a UTC host instead, install with install -m 0644 ops/cron/ecobazar.cron /etc/cron.d/ecobazar. Do not enable both. The templates run as root with Docker access. Keep the entire deployment and configuration root-controlled.

The drill selects the newest completed remote pair, checks freshness when requested, validates SHA-256, decrypts with GPG AES-256, checks the inner hashes and restores to a random isolated Compose project. It compares user, product and order counts with source counts, verifies the sentinel and compares media before removing the volumes. No production restore is performed. For disaster recovery run bin/restore-drill --extract /secure/new-folder and follow the empty-project recovery instructions in the API guide. Protect and remove the extracted plaintext.

### GitHub Actions and local checks

In parent Settings → Secrets and variables → Actions, set PRODUCTION_HEALTH_URL and ALERT_WEBHOOK_URL, plus TELEGRAM_CHAT_ID for Telegram. The 15-minute external monitor skips an unconfigured health URL. It checks public health only and caches incident state on a best-effort basis. Cache eviction may repeat a notification. GitHub schedules can be delayed.

The Sunday 05:23 UTC drill requires SUBMODULES_TOKEN, BACKUP_REMOTE_URI, BACKUP_ENCRYPTION_KEY and RCLONE_CONFIG_TEXT (the full read-only rclone configuration using the same remote name). It tests a fresh synthetic snapshot, then requires a real snapshot at most 36 hours old. Missing secrets, decryption errors, stale backups and integrity failures fail the job. Enable GitHub failure notifications as a fallback. Only grant secrets and access to decrypted customer data to trusted workflows and approved runners with sufficient private disk. Protect workflow changes and dispatch only trusted revisions. Both schedules require workflows on the default branch. Use Run workflow for manual checks once available.

For local tests run api/bin/setup-local, python3 tests/health-alert.py and tests/ops-backup. These use loopback and disposable fixtures. With rclone installed the fixture also exercises transfer and rotation against a second local directory. Run bin/release-verify --local on clean, committed development pins to exercise the full local build, commerce and browser checks. This mode skips remote publication checks and produces no release manifest. Always use the normal bin/release-verify for releases.
