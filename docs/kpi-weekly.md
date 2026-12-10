# Weekly KPI run

How the KPI numbers are collected, logged and shown. Metric definitions are in `kpi-queries.sql`; the history is in `kpi-log.md`.

## What runs by itself

- Every Monday 05:00 UTC the database job `kpi-weekly` (pg_cron) calls `ops.take_kpi_snapshot()`.
- It runs all 18 KPI queries and stores one row in `ops.kpi_snapshots` (`id, taken_at, snapshot jsonb`). Counts and percentages only.
- The `ops` schema is not exposed through the API. Only the database owner and the service role can read it.
- Defined in migration `025_kpi_snapshots.sql`, regenerated from `kpi-queries.sql` with `supabase/tools/kpi-snapshot-gen.cjs`. If you change a query, regenerate and ship a new migration.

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
