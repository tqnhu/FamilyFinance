-- Weekly KPI snapshot tests (migration 025). Run after the other tests, so there is some data; also works on an empty database.
create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$ begin
  if c is not true then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;

-- the owner can take a snapshot, and it holds every query's answer
select ops.take_kpi_snapshot() as sid \gset
select pg_temp.ok((select count(*) from ops.kpi_snapshots) = 1, 'taking a snapshot stores one row');
select pg_temp.ok((select count(*) from ops.kpi_snapshots s, jsonb_object_keys(s.snapshot) k where s.id = :sid) = 20,
  'the row has the date and all 19 answers (queries 1 to 18, 13 in two parts)');
select pg_temp.ok((select snapshot -> 'q7' -> 0 ? 'families' from ops.kpi_snapshots where id = :sid), 'feature adoption reports the number of families');
select pg_temp.ok((select jsonb_typeof(snapshot -> 'q15') = 'object' and snapshot -> 'q15' ? 'families_at_risk' from ops.kpi_snapshots where id = :sid),
  'families at risk is only a count, never a family id');
select pg_temp.ok(not (select snapshot::text ~* '(@|"email"|"name"|"display_name"|"family_id")' from ops.kpi_snapshots where id = :sid),
  'the snapshot holds no email, name or family id');
select ops.take_kpi_snapshot();
select pg_temp.ok((select count(*) from ops.kpi_snapshots) = 2, 'every run adds a row (history is kept)');

-- nobody else can reach any of it
select pg_temp.ok(not has_schema_privilege('anon', 'ops', 'usage') and not has_schema_privilege('authenticated', 'ops', 'usage'),
  'signed-out and signed-in people cannot even use the ops schema');
select pg_temp.ok(not has_table_privilege('anon', 'ops.kpi_snapshots', 'select') and not has_table_privilege('authenticated', 'ops.kpi_snapshots', 'select'),
  'nor read the snapshots');
select pg_temp.ok(not has_function_privilege('anon', 'ops.take_kpi_snapshot()', 'execute') and not has_function_privilege('authenticated', 'ops.take_kpi_snapshot()', 'execute'),
  'nor run the snapshot function');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'ops.kpi_snapshots'::regclass), 'row-level security is on, with no policy');
do $$ declare r text; begin
  set local role authenticated;
  begin perform count(*) from ops.kpi_snapshots; r := 'read'; exception when others then r := 'refused'; end;
  reset role;
  if r <> 'refused' then raise exception 'FAIL: a signed-in person read the snapshots'; end if;
  raise notice 'PASS: a signed-in person is refused when they try to read the snapshots';
end $$;
reset role;
