# Chart snapshots and refreshes

> **Type:** Reference · **Status:** Current · **Reviewed:** 2026-11-03

## Data path

`npm run build` runs `scripts/prefetch-charts.mjs` before Vite. Node fetches Apple's top 20 songs for all ten regions from `rss.marketingtools.apple.com`, writes Git-ignored `public/charts/{country}.json`, and Vite copies them to `dist/charts/`. Production reads these same-origin files because Apple RSS does not allow browser CORS. The Vite dev server uses an Apple proxy instead: **verify fixes with a production preview**, not just `npm run dev`.

Each region gets three attempts with a 20-second timeout and short backoff; at most three requests run concurrently. After Apple fails, the script checks the local snapshot and the previous public deployment at `https://noir.arkivet.xyz/charts/{country}.json`, choosing the newer valid fallback. It requires the correct country, 20 distinct entries with id/title/artist and an Apple timestamp no older than seven days (or more than a day in the future). Fallbacks keep Apple's original timestamp, so reusing one never makes old data appear newly fetched.

**All ten regions must pass.** An incomplete collection exits nonzero before writing snapshots or running Vite. GitHub Actions then stops before uploading/deploying, leaving the previous site intact. Actions logs identify each region and retry; its job summary lists the source and Apple date. If an outage outlasts the seven-day fallback window, deployment stays blocked rather than replacing the site with expired or missing charts. The previous site can still display its older files.

The browser caches a successful chart for six hours and can reuse stale cache offline. This cache does not update the server snapshots, and a visitor may see the preceding chart until their cache expires.

## Keeping charts current

After the workflow change reaches `main`, `.github/workflows/deploy.yml` rebuilds/deploys daily at **04:23 UTC**, as well as on a push to `main` or manual **Run workflow**. Daily runs fetch fresh data without source commits or data commits. The workflow uses the existing Pages hosting and secrets. A failed run leaves the last successful deployment available and the next scheduled run retries.

GitHub schedules are best effort, and **public repositories' scheduled workflows are disabled after 60 days without repository activity**. Scheduled builds are therefore not an indefinite unattended guarantee. See [GitHub's schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

After a long project break: check **Actions → Deploy Noir to GitHub Pages**. Re-enable it if marked inactive, and use **Run workflow** to refresh immediately. Neither action requires editing code. If refreshes must continue indefinitely through repository inactivity, the next infrastructure step is an external scheduler invoking `workflow_dispatch` (including workflow re-enabling when needed), or a separately hosted chart endpoint with its own cron. Neither is configured here.

## Verification and recovery

```sh
npm run test:charts
npm run typecheck
npm run build
npx vite preview --host 127.0.0.1 --port 4173
```

Use a browser without an existing chart cache. Discover should show local and Global chart cards; each opens a 20-song list. `dist/charts/` must contain all ten JSON files. If a build fails, inspect the named region's retries, source timestamp and fallback errors in Actions. A local stale snapshot cannot satisfy the gate. Once Apple recovers, rerun the build/workflow; do not bypass the gate or commit generated JSON.

The incomplete production deployment found on 2026-11-03 and the current verification status are recorded in [POLISH's restart plan](./POLISH.md#restart-plan-2026-11-03).
