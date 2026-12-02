-- Deleting a bill. Run AFTER subcategories.sql (reuses their users and families).
\set P '''00000000-0000-0000-0000-000000000001'''
\set C1 '''00000000-0000-0000-0000-000000000002'''
\set Q '''00000000-0000-0000-0000-000000000004'''

select t.su();
select family_id as fam from members where user_id = :P \gset
select family_id as qfam from members where user_id = :Q \gset
insert into categories (id, family_id, name) values ('cc220000-0000-0000-0000-000000000001', :'fam'::uuid, 'Delete-bill test');
insert into bills (id, family_id, name, category_id, amount_cents, times_per_year, due_month, due_day) values
  ('bd100000-0000-0000-0000-000000000001', :'fam'::uuid, 'Quarterly water', 'cc220000-0000-0000-0000-000000000001', 9000, 4, 1, 10),
  ('bd100000-0000-0000-0000-000000000002', :'fam'::uuid, 'Streaming', 'cc220000-0000-0000-0000-000000000001', 1299, 12, 1, 5),
  ('bd100000-0000-0000-0000-000000000003', :'fam'::uuid, 'Car insurance', 'cc220000-0000-0000-0000-000000000001', 62000, 1, 3, 15),
  ('bd100000-0000-0000-0000-000000000004', :'fam'::uuid, 'Never paid', null, 5000, 1, 6, 1),
  ('bd100000-0000-0000-0000-000000000005', :'qfam'::uuid, 'Their bill', null, 3000, 1, 1, 5);
select t.as_user(:P);
select mark_bill_paid('bd100000-0000-0000-0000-000000000001'::uuid, '2025-01-10', 9000, '2025-01-10');
select mark_bill_paid('bd100000-0000-0000-0000-000000000001'::uuid, '2025-04-10', 9100, '2025-04-10');
select mark_bill_paid('bd100000-0000-0000-0000-000000000002'::uuid, '2025-01-05', 1299, '2025-01-05');
select mark_bill_paid('bd100000-0000-0000-0000-000000000003'::uuid, '2025-03-15', 62000, '2025-03-15');
select t.su();
insert into expenses (id, family_id, member_id, amount_cents, note, spent_on) values ('bd200000-0000-0000-0000-000000000001', :'fam'::uuid, :P, 777, 'ordinary', '2025-02-02');

-- who may delete
select t.as_user(:C1);
select t.fails($q$select delete_bill('bd100000-0000-0000-0000-000000000004', true)$q$, 'a child cannot delete a bill');
select t.as_user(:Q);
select t.fails($q$select delete_bill('bd100000-0000-0000-0000-000000000004', true)$q$, 'nor another family''s parent');
select t.as_user(:P);
select t.fails($q$select delete_bill('bd100000-0000-0000-0000-000000000005', true)$q$, 'a parent cannot delete another family''s bill');
select t.fails($q$select delete_bill('bd100000-0000-0000-0000-0000000000ff', true)$q$, 'an unknown bill is refused');
select t.fails($q$delete from bills where id = 'bd100000-0000-0000-0000-000000000001'$q$, 'a plain delete of a bill with payments is still refused (its payments point at it)');

-- a bill with no payments
select t.ok((select delete_bill('bd100000-0000-0000-0000-000000000004', true)) = 0, 'a bill that was never paid is deleted (0 payments)');
select t.ok((select count(*) from bills where id = 'bd100000-0000-0000-0000-000000000004') = 0, 'and is gone');

-- keeping the payments
select t.ok((select delete_bill('bd100000-0000-0000-0000-000000000001', true)) = 2, 'deleting a quarterly bill and keeping its payments reports 2');
select t.ok((select count(*) from bills where id = 'bd100000-0000-0000-0000-000000000001') = 0 and (select count(*) from bill_payments where bill_id = 'bd100000-0000-0000-0000-000000000001') = 0, 'the bill and its payment records are gone');
select t.ok((select count(*) from expenses where note = 'Quarterly water' and bill_id is null and annual_fee and not monthly_fee) = 2, 'its payments stay as expenses, now annual fees, so they stay kept apart from everyday spending');
select t.ok((select sum(total_cents) from year_summary(2025) where is_bill and category_id = 'cc220000-0000-0000-0000-000000000001') = 9000 + 9100 + 62000, 'in the year totals they are still reported apart (with the car insurance still a bill)');
update expenses set note = 'Water 1st quarter' where note = 'Quarterly water' and spent_on = '2025-01-10';
select t.ok((select count(*) from expenses where note = 'Water 1st quarter') = 1, 'and they can be edited like any expense now');
select t.ok((select delete_bill('bd100000-0000-0000-0000-000000000002', true)) = 1, 'a monthly bill''s payment is kept too');
select t.ok((select count(*) from expenses where note = 'Streaming' and bill_id is null and not annual_fee and not monthly_fee) = 1, 'as everyday spending, which is what it always counted as');
select t.ok((select sum(total_cents) from year_summary(2025) where month = 1 and not is_bill and category_id = 'cc220000-0000-0000-0000-000000000001') = 1299, 'January''s everyday total in that category still includes it');

-- removing the payments too
select t.ok((select delete_bill('bd100000-0000-0000-0000-000000000003', false)) = 1, 'deleting a bill and its payments reports 1');
select t.ok((select count(*) from expenses where note = 'Car insurance' and category_id = 'cc220000-0000-0000-0000-000000000001') = 0, 'the payment expense is gone');
select t.ok((select count(*) from expenses where note = 'ordinary') = 1, 'ordinary expenses are untouched');
select t.ok((select count(*) from bills where id in ('bd100000-0000-0000-0000-000000000001', 'bd100000-0000-0000-0000-000000000002', 'bd100000-0000-0000-0000-000000000003', 'bd100000-0000-0000-0000-000000000004')) = 0, 'all four bills are gone');
select t.su();
select t.ok((select count(*) from bills where id = 'bd100000-0000-0000-0000-000000000005') = 1, 'another family''s bill is still there');
