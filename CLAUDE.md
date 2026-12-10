# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

FamilyFinance: shared family expense and savings tracker (parents and kids), English, euros, installable PWA. There is no server of our own: a static React 19 + Vite + TypeScript app (in `app/`) on Vercel talks straight to Supabase (Auth, PostgREST, Storage, row-level security). The only server-side code is two Supabase edge functions (`suggest-categories` for AI help, `sentry-errors` for the weekly KPI). Start with `README.md` (feature list, status) and `docs/ARCHITECTURE.md`; `docs/ROADMAP.md` is the numbered feature list that every shipped feature is added to.

## Commands

Run from `app/` unless noted. CI (`.github/workflows/tests.yml`) runs all of these on every push.

```bash
npm run dev                  # Vite dev server (port 5173; e2e expects this port)
npx tsc -b                   # type check (the build runs it too)
npm test                     # vitest, all unit tests
npx vitest run src/lib/search.test.ts   # one unit test file
npm run lint                 # oxlint, warnings fail it (CI runs it)
npm run build
```

Browser tests (Playwright + Chromium, Supabase is stubbed, never touches the real project):

```bash
app/e2e/run-all.sh /tmp/ff-e2e                         # all scripts (starts the dev server if needed)
NODE_PATH=$(npm root -g) node app/e2e/tidy.cjs /tmp/ff-e2e   # one script; dev server must already be running
```

Database tests run against a scratch Postgres, never the real project (they insert fake users):

```bash
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run-all.sh   # builds db ff_test from stub.sql + schema.sql, then each test file
```

`app/.env` holds `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (see `.env.example`; the anon key is a publishable key). Without the URL the app shows a "Setup needed" screen. `VITE_SENTRY_DSN` (optional; on Vercel the build also reads `SENTRY_DSN` from the Sentry integration) turns on error reporting; `e2e/run-all.sh` starts the dev server with a made-up one because `error-report.cjs` stubs Sentry, so when running that script alone start the dev server with `VITE_SENTRY_DSN=https://abc123@o1.ingest.sentry.io/1`.

## Architecture

- **Routing and gates**: `app/src/App.tsx` `Shell` decides the screen from `useAuth()` (`auth.tsx`): not signed in → Login; password-recovery → ResetPassword; no member → Setup; no username → ChooseUsername; else the tabbed `Frame` (Home, Plan, Jars, Goals, Review, Settings, `/search`). `auth.tsx` also loads the family (`id, name, ai_help`) and the member (role `parent` | `child`).
- **Logic vs. UI**: pure logic lives in `app/src/lib/*.ts` (money in **integer cents**, classification, search parser, tidy candidates, CSV, year plan, ...) with unit tests beside it; screens in `app/src/pages/`, shared pieces in `app/src/components/`. Data access is direct `supabase.from(...)` calls and `rpc(...)` from hooks/pages; there is no API layer or global store.
- **Authorization is in the database**: every table has RLS; parent-only actions are enforced by SQL functions and policies, not by the UI. Some tables have column-level grants (e.g. `families` exposes only `id, name, created_at, ai_help`), and a plain UPDATE a role may not do silently affects 0 rows rather than raising. The UI hides things for children but never relies on that.
- **Categorisation pipeline** (`lib/classify.ts`, `rules.ts`, `learning.ts`, `tidy.ts`, `ruleApply.ts`): suggestions come from family rules (`classification_rules`), then history (`useHistory`), then a European starter list, each labelled Rule / Learned / Unsure with a reason. Used by Add expense, the CSV import (`ImportTab.tsx`) and Tidy up Other (`TidyUp.tsx`). Bulk changes go through `runBatches`, which groups updates and supports undo.
- **AI help** (optional, off by default per family): browser → `supabase.functions.invoke('suggest-categories')` (`lib/aiSuggest.ts`) → edge function `supabase/functions/suggest-categories` (checks the user, calls the DB function `ai_use(n)` for parent-only / switch / daily limits, then calls Google Gemini; needs the `GEMINI_API_KEY` secret, optional `GEMINI_MODEL`). It never writes to the database; the client drops low-confidence and unknown-id answers. `logic.ts` next to `index.ts` has no Deno dependencies so `app/src/lib/ai.test.ts` imports it by relative path. Deploy the function with the Supabase tooling, not Vercel.
- **Errors per week (KPI)**: pg_cron runs `ops.sync_sentry()` every Monday 04:30 UTC, which calls edge function `supabase/functions/sentry-errors` through pg_net (address and shared secret in Vault). It reads only counts from Sentry's API and saves them with `ops.record_sentry_week()` into the private `ops.sentry_weekly` table (connecting with `SUPABASE_DB_URL`, because `ops` is not exposed), and the 05:00 snapshot includes them as `q19`. Secrets: `SENTRY_AUTH_TOKEN` (read scopes only), `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_SYNC_SECRET`. Deploy it with verify_jwt off. `logic.ts` is tested by `app/src/lib/sentryErrors.test.ts`.
- **Search** (`lib/search.ts`): one query syntax (words, exact amount, `>20`, `<5`, `10-50`) shared by Home, Review Month and the all-months `/search` page.
- **Layout**: mobile-first; wide layouts are added with `@media (min-width:900px)` and `:has()` in the single `app/src/index.css`.

## Database changes

`supabase/schema.sql` is the whole schema for a **new** project; `supabase/migrations/NNN_*.sql` are the incremental changes for the live project. Every change must be added to **both** (the schema file gets the migration appended), plus a test in `supabase/tests/<name>.sql` registered in the list inside `supabase/tests/run-all.sh`. The live Supabase project is `jqvdmqnipozgmhecooil`; migrations are applied to it by hand/MCP, so say so when a change needs one.

## Testing conventions and gotchas

- Browser tests (`app/e2e/*.cjs`) intercept all `https://<ref>.supabase.co/**` requests with a hand-written stub per script; the stub ignores many query filters, so assert on what was **sent** (the logged PATCH/POST bodies) as well as on screen text. Chip labels are CSS-uppercased: read `textContent()`, not `innerText`. When you change a screen, update the script's counts and the check totals in `app/e2e/README.md` and `README.md`.
- Vitest has no DOM; stub `localStorage` yourself (see `lib/tidySkip.test.ts`).
- Features are normally designed as mock-ups first (Design canvas artifacts) and built only when the user says "build".

## Workflow

Commit straight to `main` and push (Vercel deploys `main`; a red GitHub run is the signal to look). After a push, confirm `git ls-remote origin main` equals `HEAD`. The remote may have new commits from other sessions, so `git pull --rebase` before pushing.
