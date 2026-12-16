# Release and rollback

A release is the parent commit plus its three gitlink SHAs. The branch entries in .gitmodules affect explicit remote updates. Normal recursive checkout uses the committed SHAs, including when newer dev commits exist.

## Configure CI access

Create a fine-grained GitHub PAT owned by an account with access to ecobazar, ecobazar-api, ecobazar-app and ecobazar-admin. Select all four repositories and grant Contents read access. Obtain organization approval or SSO authorization if required. In the parent repository, open Settings → Secrets and variables → Actions and add SUBMODULES_TOKEN. Rotate it before expiration. Keep the token out of repository files.

Checkout uses this PAT for recursive submodules and the verification fetches. GitHub Actions converts GitHub SSH submodule URLs to HTTPS for token authentication. The job's separate GITHUB_TOKEN receives Contents write permission to create the parent GitHub Release and attach its manifest. Enable Actions in the parent repository.

## Verify locally

Use Linux, Git with access to all origins, Bash, Docker Compose v2 supporting !reset overrides, Node 22, npm, Python 3, curl, tar and setsid. Install OpenSSL and Chromium's OS dependencies or set CHROME_BIN to a compatible installed Chrome executable.

Commit parent changes and initialize submodules with git submodule update --init --recursive. Run bin/release-verify. The script requires clean parent and submodule trees, exact gitlink matches, and submodule commits reachable from fetched origin branches. Detached checkouts of older published release commits are supported. It never advances gitlinks to branch tips.

Verification exports the pinned submodule sources to a temporary directory, installs locked dependencies, checks and builds both clients, and creates an isolated API stack with generated test credentials. It runs the existing API commerce, browser smoke and restore tests, then a browser lifecycle against the production frontend builds. The browser creates the catalog, uploads an image, buys two items with COD, fulfills the order, and verifies stock, paid status and analytics. Only initial Admin provisioning uses the CLI.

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

Compare its gitlinks with the manifest. Install from composer.lock and each package-lock.json, build the frontends with their production VITE_API_URL, and record image digests and frontend artifacts for this release. Configure api/docker-compose.yml plus api/compose.production.yml with stable deployment project names and persistent database, TLS and upload storage. Keep production environment files and JWT keys in secret storage.

The supplied production Compose stack binds ports 80 and 443 and mounts the API source directory. For an immediate switch, use separate hosts behind a traffic router and retain the previous host, source directory, media access and compiled assets. Both releases must see the same authoritative orders and uploads. A single in-place Compose deployment requires a restart for rollback.

Back up the database and media before migrations. Configure the production override and secrets as described in the API guide and run `api/bin/setup-local` before `api/bin/bootstrap` on the candidate host. The setup script creates a private `.env`. Give the container’s PHP user read access to the public defaults (for a fresh checkout containing only the example defaults, use `chmod 0644 api/.env`). Keep credentials in the restricted `.env.compose` file. Check `/api/health` and verify the database and media are the expected production stores before routing traffic. Verify checkout on staging and health-check both static frontends, then switch the deployment proxy to the tested release. Retain the previous complete release's artifacts and configuration.

An immediate traffic rollback is possible only when the previous API remains compatible with the migrated database and current data. Switch the proxy back to the previous API image and both previous frontend builds as one release. Use its manifest to verify the matching commits. Avoid rebuilding during an incident because floating base images and external packages can change.

For incompatible schema changes, pause writes and follow the tested database-and-media restoration procedure in api/docs/operations.md. Reconcile orders accepted since the backup before reopening checkout. Changing Git commits alone does not undo migrations or restore data. Determine compatibility and rehearse restoration before promoting each release.
