// Regenerates the KPI snapshot function from docs/kpi-queries.sql. Usage: node supabase/tools/kpi-snapshot-gen.cjs supabase/migrations/NNN_kpi_snapshots.sql (run from the repository root). Add --function-only to write just the function (for a later migration that replaces it, as 026 does).
const fs=require('fs')
const src=fs.readFileSync('docs/kpi-queries.sql','utf8').split('\n')
const blocks=[];let cur=null
for(const l of src){const m=/^-- (\d+)\. /.exec(l); if(m){cur={n:+m[1],lines:[]};blocks.push(cur)} if(cur)cur.lines.push(l)}
const parts=[]
const functionOnlyMode=process.argv.includes('--function-only')
for(const b of blocks){
  if(!functionOnlyMode&&b.n>18) continue // query 19 needs ops.sentry_weekly (migration 026); the whole-migration output stays what 025 was
  const sql=b.lines.filter(l=>!/^\s*--/.test(l)).join('\n').trim()
  const stmts=sql.split(/;\s*(?:\n|$)/).map(s=>s.trim()).filter(Boolean)
  stmts.forEach((s,i)=>{
    const key='q'+b.n+(stmts.length>1?'abc'[i]:'')
    const ind=s.split('\n').map(x=>'        '+x).join('\n')
    if(b.n===15) parts.push(`    '${key}', (select json_build_object('families_at_risk', count(*)) from (\n${ind}\n        ) t)`)
    else parts.push(`    '${key}', (select coalesce(json_agg(t), '[]'::json) from (\n${ind}\n        ) t)`)
  })
}
const body=parts.join(',\n')
const functionOnly=process.argv.includes('--function-only')
const full=`-- Weekly KPI snapshot, taken by the database itself.
-- ops.take_kpi_snapshot() runs the queries of docs/kpi-queries.sql and stores one row of COUNTS AND PERCENTAGES (no names,
-- emails or amounts; query 15 is reduced to a count) in ops.kpi_snapshots. pg_cron runs it every Monday at 05:00 UTC.
-- The "ops" schema is not exposed through the API, the table has row-level security and no policies, and nobody except the
-- database owner can run the function or read the table. Read it from the SQL editor or the Supabase connection.
-- If you change docs/kpi-queries.sql, regenerate this function from it (the keys q1 to q19 follow the query numbers).

create schema if not exists ops;
revoke all on schema ops from public, anon, authenticated;

create table ops.kpi_snapshots (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  snapshot jsonb not null
);
alter table ops.kpi_snapshots enable row level security;
revoke all on ops.kpi_snapshots from public, anon, authenticated;

create function ops.take_kpi_snapshot() returns bigint language plpgsql security definer
set search_path = public, auth, storage, pg_temp as $$
declare sid bigint;
begin
  insert into ops.kpi_snapshots (snapshot)
  select json_build_object(
    'taken_on', current_date,
${body}
  )::jsonb
  returning id into sid;
  return sid;
end $$;
revoke execute on function ops.take_kpi_snapshot() from public, anon, authenticated;

-- Schedule it where pg_cron exists (Supabase). On a plain Postgres, such as the scratch test database, this is skipped.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('kpi-weekly', '0 5 * * 1', 'select ops.take_kpi_snapshot()');
  end if;
end $$;
`
const fn=full.slice(full.indexOf('create function ops.take_kpi_snapshot'), full.indexOf('-- Schedule it where pg_cron')).replace('create function','create or replace function')
const out=functionOnly?`-- Replaces ops.take_kpi_snapshot() so the weekly snapshot also holds query 19 (errors per week, from Sentry). Generated from docs/kpi-queries.sql by supabase/tools/kpi-snapshot-gen.cjs --function-only.
\n${fn}`:full
fs.writeFileSync(process.argv[2],out)
console.log(blocks.length,'queries,',parts.length,'keys', out.split('\n').length,'lines')
