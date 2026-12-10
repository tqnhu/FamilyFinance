-- Errors per week from Sentry (migration 026). Runs after kpi_snapshots.
create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$ begin
  if c is not true then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;

-- saving a week, and refreshing it
select ops.record_sentry_week('2026-11-30', 3, 2);
select pg_temp.ok((select errors = 3 and new_issues = 2 from ops.sentry_weekly where week = '2026-11-30'), 'a week is saved with its two counts');
select ops.record_sentry_week('2026-11-30', 5, 2);
select pg_temp.ok((select count(*) = 1 and max(errors) = 5 from ops.sentry_weekly), 'saving the same week again refreshes it instead of adding a row');
select ops.record_sentry_week('2026-11-23', 0, 0);
select pg_temp.ok((select count(*) = 2 from ops.sentry_weekly), 'a quiet week (zero errors) is stored too');
do $$ begin
  begin perform ops.record_sentry_week('2026-11-16', -1, 0); exception when check_violation then raise notice 'PASS: a negative count is refused'; return; end;
  raise exception 'FAIL: a negative count was accepted';
end $$;

-- the weekly snapshot carries them, newest first, counts only
select ops.take_kpi_snapshot() as sid \gset
select pg_temp.ok((select jsonb_array_length(snapshot -> 'q19') = 2 and (snapshot -> 'q19' -> 0 ->> 'week') = '2026-11-30' and (snapshot -> 'q19' -> 0 ->> 'errors') = '5'
  from ops.kpi_snapshots where id = :sid), 'the snapshot holds the weeks, newest first');
select pg_temp.ok((select not (snapshot -> 'q19')::text ~* '(title|message|user|url|email)' from ops.kpi_snapshots where id = :sid),
  'and nothing but week, errors and new_issues');

-- asking the edge function to run does nothing until pg_net and the Vault secrets exist (here neither does)
select pg_temp.ok(ops.sync_sentry() is null, 'sync_sentry is quiet where pg_net or the Vault secrets are missing');

-- nobody else can reach any of it
select pg_temp.ok(not has_table_privilege('anon', 'ops.sentry_weekly', 'select') and not has_table_privilege('authenticated', 'ops.sentry_weekly', 'select'),
  'signed-out and signed-in people cannot read the weekly error counts');
select pg_temp.ok(not has_function_privilege('anon', 'ops.record_sentry_week(date, integer, integer)', 'execute') and not has_function_privilege('authenticated', 'ops.record_sentry_week(date, integer, integer)', 'execute'),
  'nor save a week');
select pg_temp.ok(not has_function_privilege('anon', 'ops.sync_sentry()', 'execute') and not has_function_privilege('authenticated', 'ops.sync_sentry()', 'execute'),
  'nor start a sync');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'ops.sentry_weekly'::regclass), 'row-level security is on, with no policy');
