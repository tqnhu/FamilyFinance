-- AI help: only count a request once the AI actually answered. The edge function asks ai_check() first (same answers as ai_use(),
-- nothing counted), calls the AI, and only then calls ai_use() to count it, so a wrong key or an outage no longer uses up the day's limit.
create function ai_check(n integer) returns text language plpgsql stable security definer set search_path = public as $$
declare fid uuid := my_family(); u ai_usage;
begin
  if not is_parent() then raise exception 'parents only'; end if;
  if n is null or n < 1 or n > 50 then return 'invalid'; end if;
  if not (select ai_help from families where id = fid) then return 'off'; end if;
  select * into u from ai_usage where family_id = fid and day = current_date;
  if found and (u.calls >= 20 or u.rows_read + n > 600) then return 'limit'; end if;
  return 'ok';
end $$;

revoke execute on function ai_check(integer) from public, anon;
grant execute on function ai_check(integer) to authenticated;
