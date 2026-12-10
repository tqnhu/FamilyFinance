# Weekly KPI run

How the KPI numbers are collected, logged and shown. Metric definitions are in `kpi-queries.sql`; the history is in `kpi-log.md`.

## What runs by itself

- Every Monday 05:00 UTC the database job `kpi-weekly` (pg_cron) calls `ops.take_kpi_snapshot()`.
- It runs all 18 KPI queries and stores one row in `ops.kpi_snapshots` (`id, taken_at, snapshot jsonb`). Counts and percentages only.
- The `ops` schema is not exposed through the API. Only the database owner and the service role can read it.
- Defined in migration `025_kpi_snapshots.sql`, regenerated from `kpi-queries.sql` with `supabase/tools/kpi-snapshot-gen.cjs`. If you change a query, regenerate and ship a new migration.

## Errors per week (from Sentry)

- Monday 04:30 UTC the database job `sentry-weekly` runs `ops.sync_sentry()`, which calls the edge function `sentry-errors` (30 minutes before the snapshot). The function asks Sentry for the number of errors and new problems in each of the last 8 complete weeks and saves just those numbers in `ops.sentry_weekly`. No error text, user or URL is read. The snapshot then holds them as `q19`.
- Defined in migration `026_sentry_errors.sql`; function code in `supabase/functions/sentry-errors`.
- One-time setup, by the owner (nothing here goes in chat or in the repository):
  1. In Sentry, create an internal integration or auth token with read-only scopes `org:read`, `project:read` and `event:read`.
  2. In Supabase, Edge Functions, Secrets: add `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` (organization slug), `SENTRY_PROJECT` (project slug), `SENTRY_SYNC_SECRET` (a long random string) and, only for a regional Sentry account, `SENTRY_API_BASE` (for example `https://de.sentry.io`).
  3. Deploy the function `sentry-errors` with JWT verification off (it checks `SENTRY_SYNC_SECRET` itself).
  4. In Supabase Vault add two secrets: `sentry_sync_url` (the function's address, `https://<project>.supabase.co/functions/v1/sentry-errors`) and `sentry_sync_secret` (the same value as `SENTRY_SYNC_SECRET`).
  5. Try it once: `select ops.sync_sentry();` in the SQL editor, wait a few seconds, then `select * from ops.sentry_weekly order by week desc;`.
- Until the secrets exist `ops.sync_sentry()` does nothing, and the KPI log says "not recorded yet".

## What the weekly Claude task does

Runs after Monday 05:00 UTC (scheduled task, fresh session):

1. Read all rows: `select id, taken_at, snapshot from ops.kpi_snapshots order by id` and save the result as `rows.json`.
2. `node supabase/tools/kpi-data.cjs rows.json <out-dir>` writes `kpi-history.json`, `kpi-weeks.json`, `kpi-adoption.json`, `kpi-consistency.json` and `kpi-log-section.md`.
3. Put the new section at the top of `kpi-log.md` (above the previous date).
4. Upload the four JSON files to the KPI dashboard artifact and update each dataset's `updated.at`.
5. Commit and push to `main`.

## Reading it

- Dashboard: the private "FamilyFinance KPIs" artifact.
- With 2 families, every percentage is one family's habits. Read trends, not single values, until there are more families.

## Doing it by hand

```bash
node supabase/tools/kpi-data.cjs rows.json /tmp/kpi-out
```

Run a snapshot immediately with `select ops.take_kpi_snapshot();` in the SQL editor.
