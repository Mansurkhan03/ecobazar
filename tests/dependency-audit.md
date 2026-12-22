# Dependency audit (P0-20)

| Project | Production before → after | All dependencies before → after |
| --- | --- | --- |
| app | 0 → 0 | 2 critical → 0 |
| admin | 0 → 0 | 2 critical → 0 |
| api | 0 → 0 | 0 → 0 |

Both clients had the same two findings in development tools. Each now pins
Vite 6.4.6 (previously 6.4.5) and locks ESLint's transitive dependency
cross-spawn at 7.1.2 (previously 7.0.6). Production dependencies are unchanged.

Run from the parent checkout to repeat the checks against current advisories.
The client workflows and the parent dev workflow fail on critical npm findings,
including development dependencies. Lower severities remain visible in the report.

```sh
set -e
for client in app admin; do
  (
    cd "$client"
    npm ci
    npm audit --omit=dev --audit-level=critical
    npm audit --include=dev --audit-level=critical
  )
done
cd api
composer audit --locked --no-dev --abandoned=report
composer audit --locked --abandoned=report
composer why doctrine/common --locked
```

Composer separately reports one abandoned package, `doctrine/common`, with
no suggested replacement. Both the locked `api-platform/doctrine-common`
4.4.8 and 4.4.12 require it. Recheck this dependency when upgrading API
Platform. The API lockfile had no security advisories in either scope.
