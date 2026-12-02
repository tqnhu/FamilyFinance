-- Deleting a bill. Until now a bill could only be ended (archived), because its payments are expenses that point at it.
-- delete_bill(bill, keep_payments) removes the bill for good, in one transaction, and says what happens to its recorded payments:
--  * keep_payments = true: the payments stay as ordinary expenses, so past months and years do not change. A payment of a monthly bill
--    stays everyday spending; a payment of a yearly, half-yearly or quarterly bill becomes an annual fee, so it stays kept apart.
--    They can be edited like any expense afterwards.
--  * keep_payments = false: the payments are deleted with it (like changing a monthly bill to yearly does).
-- Returns how many payments were kept or removed. Parents only, own family only.
create function delete_bill(bill uuid, keep_payments boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare b bills; n integer;
begin
  if not is_parent() then raise exception 'parents only'; end if;
  select * into b from bills where id = bill and family_id = my_family() for update;
  if b.id is null then raise exception 'bill not found'; end if;
  select count(*) into n from expenses where bill_id = b.id and family_id = b.family_id;
  if keep_payments then
    delete from bill_payments where bill_id = b.id;
    update expenses set annual_fee = not monthly_fee, monthly_fee = false, bill_id = null where bill_id = b.id and family_id = b.family_id;
  else
    delete from expenses where bill_id = b.id and family_id = b.family_id;   -- the payment records go with them (on delete cascade)
  end if;
  delete from bills where id = b.id;
  return n;
end $$;
revoke execute on function delete_bill(uuid, boolean) from public, anon;
grant execute on function delete_bill(uuid, boolean) to authenticated;
