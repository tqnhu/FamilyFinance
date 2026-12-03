-- AI help for categories (import review and Tidy up Other). Off for every family until a parent turns it on.
-- The AI itself runs in the edge function `suggest-categories` (it holds the API key). That function calls ai_use() first,
-- which is where "parents only", "switched on" and the daily limits are decided, in the database, as the signed-in person.
alter table families add column ai_help boolean not null default false;
grant select (ai_help) on families to authenticated;

-- How much a family used each day (kept so the limits work and the settings screen can say what was used).
create table ai_usage (
  family_id uuid not null references families on delete cascade,
  day date not null default current_date,
  calls integer not null default 0,
  rows_read integer not null default 0,
  primary key (family_id, day)
);
alter table ai_usage enable row level security;
create policy "parents read own family usage" on ai_usage for select using (family_id = my_family() and is_parent());
revoke all on ai_usage from anon, authenticated;
grant select on ai_usage to authenticated;

-- Parents only. Returns the new setting.
create function set_ai_help(enabled boolean) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not is_parent() then raise exception 'parents only'; end if;
  update families set ai_help = coalesce(enabled, false) where id = my_family();
  return coalesce(enabled, false);
end $$;

-- Asked before every AI request. 'ok' (and the use is counted), 'off' (the family has not switched it on), 'limit' (too many today)
-- or 'invalid' (no rows, or more than 50 at once). Parents only. At most 20 requests and 600 rows a family a day.
create function ai_use(n integer) returns text language plpgsql security definer set search_path = public as $$
declare fid uuid := my_family(); u ai_usage;
begin
  if not is_parent() then raise exception 'parents only'; end if;
  if n is null or n < 1 or n > 50 then return 'invalid'; end if;
  if not (select ai_help from families where id = fid) then return 'off'; end if;
  insert into ai_usage (family_id) values (fid) on conflict do nothing;
  select * into u from ai_usage where family_id = fid and day = current_date for update;
  if u.calls >= 20 or u.rows_read + n > 600 then return 'limit'; end if;
  update ai_usage set calls = calls + 1, rows_read = rows_read + n where family_id = fid and day = current_date;
  return 'ok';
end $$;

revoke execute on function set_ai_help(boolean), ai_use(integer) from public, anon;
grant execute on function set_ai_help(boolean), ai_use(integer) to authenticated;
