-- Changing a bill from monthly to yearly removes the payments that were recorded for it as expenses (every month's payment counted as
-- everyday spending, which a yearly bill is not). Done in the database, in the same transaction as the change, so it can never be half done.
-- The app asks for confirmation first. Other changes of frequency leave the payments alone.
create function bills_remove_monthly_payments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.times_per_year = 12 and new.times_per_year = 1 then
    delete from expenses where bill_id = old.id and family_id = old.family_id;   -- the payment records go with them (on delete cascade)
  end if;
  return new;
end $$;
revoke execute on function bills_remove_monthly_payments() from public, anon, authenticated;
create trigger bills_monthly_to_yearly before update of times_per_year on bills for each row execute function bills_remove_monthly_payments();
