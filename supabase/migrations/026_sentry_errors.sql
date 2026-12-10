-- Errors per week, pulled from Sentry by the sentry-errors edge function (KPI "Errors per week", roadmap #18 and #48).
-- The function reads Sentry's COUNTS (errors per week, new problems per week) and stores only those two numbers per week, in
-- the private "ops" schema from migration 025: not exposed by the API, row-level security with no policy, nobody but the owner.
--  * ops.sentry_weekly           one row per week (the Monday), errors and new_issues
--  * ops.record_sentry_week()    the edge function calls it to save a week (adds or refreshes the row)
--  * ops.sync_sentry()           asks the edge function to run, using two Vault secrets (sentry_sync_url, sentry_sync_secret).
--                                Until both exist it does nothing. pg_cron runs it every Monday at 04:30 UTC, before the KPI snapshot at 05:00.
--  * ops.take_kpi_snapshot()     replaced below so the weekly snapshot also holds query 19 (the last 8 weeks).

create table ops.sentry_weekly (
  week date primary key,
  errors integer not null check (errors >= 0),
  new_issues integer not null check (new_issues >= 0),
  fetched_at timestamptz not null default now()
);
alter table ops.sentry_weekly enable row level security;
revoke all on ops.sentry_weekly from public, anon, authenticated;

create function ops.record_sentry_week(p_week date, p_errors integer, p_new_issues integer) returns void
language sql security definer set search_path = ops, pg_temp as $$
  insert into ops.sentry_weekly (week, errors, new_issues) values (p_week, p_errors, p_new_issues)
  on conflict (week) do update set errors = excluded.errors, new_issues = excluded.new_issues, fetched_at = now();
$$;
revoke execute on function ops.record_sentry_week(date, integer, integer) from public, anon, authenticated;

-- Calls the edge function through pg_net. The address and the shared secret live in Vault (never in this file). Where pg_net or
-- Vault do not exist (a plain Postgres, such as the test database) or the secrets are not added yet, it quietly does nothing.
create function ops.sync_sentry() returns bigint language plpgsql security definer set search_path = pg_temp as $$
declare u text; s text; rid bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null or not exists (select 1 from pg_extension where extname = 'pg_net') then
    return null;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'sentry_sync_url'$q$ into u;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'sentry_sync_secret'$q$ into s;
  if u is null or s is null then return null; end if;
  execute $q$select net.http_post(url := $1, headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', $2), body := '{}'::jsonb, timeout_milliseconds := 60000)$q$
    into rid using u, s;
  return rid;
end $$;
revoke execute on function ops.sync_sentry() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('sentry-weekly', '30 4 * * 1', 'select ops.sync_sentry()');
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

-- Replaces ops.take_kpi_snapshot() so the weekly snapshot also holds query 19 (errors per week, from Sentry). Generated from docs/kpi-queries.sql by supabase/tools/kpi-snapshot-gen.cjs --function-only.

create or replace function ops.take_kpi_snapshot() returns bigint language plpgsql security definer
set search_path = public, auth, storage, pg_temp as $$
declare sid bigint;
begin
  insert into ops.kpi_snapshots (snapshot)
  select json_build_object(
    'taken_on', current_date,
    'q1', (select coalesce(json_agg(t), '[]'::json) from (
        with events as (
          select family_id, member_id, created_at from expenses
          union all select family_id, child_id, created_at from purchase_requests
          union all select family_id, child_id, created_at from jar_entries where kind = 'move'
          union all select family_id, member_id, created_at from goal_contributions
        ), weekly as (
          select date_trunc('week', created_at)::date as week, family_id, member_id from events group by 1, 2, 3
        ), per_family as (
          select week, family_id, count(*) as members from weekly group by 1, 2
        )
        select week,
               count(*)                          as active_families,
               count(*) filter (where members >= 2) as engaged_families,   -- the north star
               sum(members)                      as active_members
        from per_family
        group by week
        order by week desc
        limit 12
        ) t),
    'q2', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                              as families_old_enough,
               count(*) filter (where three_expenses and two_members) as activated,
               round(100.0 * count(*) filter (where three_expenses and two_members) / nullif(count(*), 0), 1) as activated_pct
        from (
          select f.id,
                 (select count(*) from expenses e where e.family_id = f.id and e.created_at < f.created_at + interval '7 days') >= 3 as three_expenses,
                 (select count(*) from members m  where m.family_id = f.id and m.created_at < f.created_at + interval '7 days') >= 2 as two_members
          from families f
          where f.created_at < now() - interval '7 days'
        ) x
        ) t),
    'q3', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*) as families_with_an_expense,
               round((percentile_cont(0.5) within group (order by extract(epoch from (first_expense - f.created_at)) / 3600))::numeric, 1) as median_hours_to_first_expense
        from families f
        join lateral (select min(e.created_at) as first_expense from expenses e where e.family_id = f.id) x on x.first_expense is not null
        ) t),
    'q4', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                                        as signups,
               count(*) filter (where u.email_confirmed_at is not null)        as confirmed_email,
               count(*) filter (where exists (select 1 from public.members m where m.user_id = u.id)) as reached_a_family,
               round((percentile_cont(0.5) within group (order by extract(epoch from (u.email_confirmed_at - u.created_at)) / 60)
                      filter (where u.email_confirmed_at is not null))::numeric, 1) as median_minutes_to_confirm
        from auth.users u
        where u.created_at > now() - interval '30 days'
        ) t),
    'q5', (select coalesce(json_agg(t), '[]'::json) from (
        select (select count(*) from join_attempts where attempted_at > now() - interval '30 days')                       as wrong_code_attempts,
               (select count(*) from members where created_at > now() - interval '30 days')                               as people_who_got_in,
               (select count(*) from (select user_id from join_attempts
                                      where attempted_at > now() - interval '30 days'
                                      group by user_id, date_trunc('hour', attempted_at) having count(*) >= 30) h)       as lockout_hours
        ) t),
    'q6', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                                    as requests,
               count(*) filter (where decided_at is not null)              as answered,
               round((percentile_cont(0.5) within group (order by extract(epoch from (decided_at - created_at)) / 3600)
                      filter (where decided_at is not null))::numeric, 1)  as median_hours_to_answer,
               round(100.0 * count(*) filter (where decided_at < created_at + interval '24 hours')
                     / nullif(count(*) filter (where decided_at is not null), 0), 1) as answered_within_24h_pct
        from purchase_requests
        where created_at > now() - interval '90 days'
        ) t),
    'q7', (select coalesce(json_agg(t), '[]'::json) from (
        select (select count(*) from families)                                                as families,
               (select count(distinct e.family_id) from expenses e join expense_tags et on et.expense_id = e.id) as using_tags,
               (select count(distinct family_id) from expenses where receipt_path is not null) as using_receipt_photos,
               (select count(distinct family_id) from expenses where import_batch is not null) as using_csv_import,
               (select count(distinct family_id) from bills)                                  as using_bills,
               (select count(distinct family_id) from goals)                                  as using_goals,
               (select count(distinct family_id) from allowances where weekly_cents > 0)      as using_allowance,
               (select count(distinct family_id) from allowances where match_pct > 0)         as using_savings_match
        ) t),
    'q8', (select coalesce(json_agg(t), '[]'::json) from (
        select weeks_with_3_plus_expenses, count(*) as families
        from (
          select f.id, count(*) filter (where w.n >= 3) as weeks_with_3_plus_expenses
          from families f
          left join (select family_id, date_trunc('week', created_at) as wk, count(*) as n
                     from expenses where created_at > now() - interval '8 weeks' group by 1, 2) w on w.family_id = f.id
          group by f.id
        ) x
        group by 1
        order by 1 desc
        ) t),
    'q9', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                        as families_that_logged,
               count(*) filter (where loggers >= 2)            as shared_by_two_or_more,
               round(100.0 * count(*) filter (where loggers >= 2) / nullif(count(*), 0), 1) as shared_pct
        from (select family_id, count(distinct member_id) as loggers
              from expenses where created_at > now() - interval '30 days' group by family_id) x
        ) t),
    'q10', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                                                         as expenses,
               round(100.0 * count(*) filter (where e.edited_at is not null) / nullif(count(*), 0), 1) as edited_pct,
               round(100.0 * count(*) filter (where lower(c.name) = 'other') / nullif(count(*), 0), 1) as filed_under_other_pct,
               round(100.0 * count(*) filter (where e.category_id is null) / nullif(count(*), 0), 1)   as uncategorised_pct
        from expenses e left join categories c on c.id = e.category_id
        where e.created_at > now() - interval '30 days'
        ) t),
    'q11', (select coalesce(json_agg(t), '[]'::json) from (
        with spend as (
          select family_id, category_id, sum(amount_cents) as spent
          from expenses
          where spent_on >= date_trunc('month', current_date) and (bill_id is null or monthly_fee)
          group by 1, 2
        )
        select count(*)                                                      as budgeted_categories,
               count(*) filter (where coalesce(s.spent, 0) <= c.budget_cents) as within_budget,
               round(100.0 * count(*) filter (where coalesce(s.spent, 0) <= c.budget_cents) / nullif(count(*), 0), 1) as within_budget_pct
        from categories c
        left join spend s on s.family_id = c.family_id and s.category_id = c.id
        where c.budget_cents > 0 and not c.archived
        ) t),
    'q12', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                                                       as payments,
               count(*) filter (where e.spent_on <= bp.due_on)                                as on_time,
               round(100.0 * count(*) filter (where e.spent_on <= bp.due_on) / nullif(count(*), 0), 1) as on_time_pct
        from bill_payments bp join expenses e on e.id = bp.expense_id
        where bp.due_on > current_date - interval '12 months'
        ) t),
    'q13a', (select coalesce(json_agg(t), '[]'::json) from (
        with kids as (select user_id, family_id from members where role = 'child'),
        acts as (
          select child_id as kid, date_trunc('week', created_at)::date as week from jar_entries where kind = 'move'
          union all select member_id, date_trunc('week', created_at)::date from expenses where member_id in (select user_id from kids)
          union all select child_id, date_trunc('week', created_at)::date from purchase_requests
          union all select member_id, date_trunc('week', created_at)::date from goal_contributions where member_id in (select user_id from kids)
        )
        select week,
               count(distinct kid)                                                           as active_children,
               (select count(*) from kids)                                                   as children_in_total,
               round(100.0 * count(distinct kid) / nullif((select count(*) from kids), 0), 1) as participation_pct
        from acts
        where week > current_date - interval '8 weeks'
        group by week
        order by week desc
        ) t),
    'q13b', (select coalesce(json_agg(t), '[]'::json) from (
        select round(100.0 * sum(amount_cents) filter (where kind = 'move' and jar in ('save', 'give') and amount_cents > 0)
                     / nullif(sum(amount_cents) filter (where amount_cents > 0 and kind in ('allowance', 'deposit', 'move', 'match')), 0), 1) as voluntary_saving_pct
        from jar_entries
        where created_at > now() - interval '90 days'
        ) t),
    'q14', (select coalesce(json_agg(t), '[]'::json) from (
        with events as (
          select family_id, created_at from expenses
          union all select family_id, created_at from purchase_requests
          union all select family_id, created_at from jar_entries where kind = 'move'
          union all select family_id, created_at from goal_contributions
        )
        select count(*)                                                as families_old_enough,
               count(*) filter (where active_in_week_4)                as active_in_week_4,
               round(100.0 * count(*) filter (where active_in_week_4) / nullif(count(*), 0), 1) as week_4_retention_pct
        from (
          select f.id,
                 exists (select 1 from events ev where ev.family_id = f.id
                         and ev.created_at >= f.created_at + interval '21 days' and ev.created_at < f.created_at + interval '28 days') as active_in_week_4
          from families f
          where f.created_at < now() - interval '28 days'
        ) x
        ) t),
    'q15', (select json_build_object('families_at_risk', count(*)) from (
        select f.id as family_id,
               count(distinct date_trunc('week', e.created_at)) filter (where e.created_at > now() - interval '6 weeks') as active_weeks_in_last_6,
               max(e.created_at)::date as last_expense
        from families f
        join expenses e on e.family_id = f.id
        group by f.id
        having count(distinct date_trunc('week', e.created_at)) filter (where e.created_at > now() - interval '6 weeks') >= 3
           and max(e.created_at) < now() - interval '14 days'
        order by last_expense desc
        ) t),
    'q16', (select coalesce(json_agg(t), '[]'::json) from (
        select count(*)                                                         as photos,
               pg_size_pretty(coalesce(sum((metadata ->> 'size')::bigint), 0)) as total_size,
               pg_size_pretty(coalesce(avg((metadata ->> 'size')::bigint), 0)::bigint) as average_size
        from storage.objects
        where bucket_id = 'receipts'
        ) t),
    'q17', (select coalesce(json_agg(t), '[]'::json) from (
        with active as (
          select date_trunc('month', u.day)::date as month, u.family_id,
                 bool_or(u.kind = 'review') as opened_review
          from usage_events u
          join members m on m.user_id = u.member_id and m.role = 'parent'
          group by 1, 2
        )
        select month,
               count(*)                                                as families_with_a_parent_in_the_app,
               count(*) filter (where opened_review)                   as opened_review,
               round(100.0 * count(*) filter (where opened_review) / count(*), 0) as pct_opened_review
        from active
        group by month
        order by month desc
        ) t),
    'q18', (select coalesce(json_agg(t), '[]'::json) from (
        with seen as (
          select date_trunc('week', day)::date as week, member_id from usage_events group by 1, 2
        ), acted as (
          select date_trunc('week', created_at)::date as week, member_id from (
            select created_at, member_id from expenses
            union all select created_at, child_id from purchase_requests
            union all select created_at, child_id from jar_entries where kind = 'move'
            union all select created_at, member_id from goal_contributions
          ) e group by 1, 2
        )
        select s.week,
               count(*)                                          as members_who_opened_the_app,
               count(*) filter (where a.member_id is null)       as only_looked,
               round(100.0 * count(*) filter (where a.member_id is null) / count(*), 0) as pct_only_looked
        from seen s
        left join acted a on a.week = s.week and a.member_id = s.member_id
        group by s.week
        order by s.week desc
        ) t),
    'q19', (select coalesce(json_agg(t), '[]'::json) from (
        select week, errors, new_issues
        from ops.sentry_weekly
        order by week desc
        limit 8
        ) t)
  )::jsonb
  returning id into sid;
  return sid;
end $$;
revoke execute on function ops.take_kpi_snapshot() from public, anon, authenticated;

