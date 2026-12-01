-- A monthly bill changed to yearly loses its payments. Run AFTER bills.sql ... usage_events.sql (reuses their users and families).
\set P '''00000000-0000-0000-0000-000000000001'''
\set C1 '''00000000-0000-0000-0000-000000000002'''
\set Q '''00000000-0000-0000-0000-000000000004'''

select t.su();
select family_id as fam from members where user_id = :P \gset
select family_id as qfam from members where user_id = :Q \gset
insert into bills (id, family_id, name, amount_cents, times_per_year, due_month, due_day) values
  ('bb100000-0000-0000-0000-000000000001', :'fam'::uuid, 'Internet', 4000, 12, 1, 5),
  ('bb100000-0000-0000-0000-000000000002', :'fam'::uuid, 'Quarterly water', 9000, 4, 1, 10),
  ('bb100000-0000-0000-0000-000000000003', :'fam'::uuid, 'Other monthly', 1500, 12, 1, 7),
  ('bb100000-0000-0000-0000-000000000004', :'qfam'::uuid, 'Their internet', 3000, 12, 1, 5);
select t.as_user(:P);
select mark_bill_paid('bb100000-0000-0000-0000-000000000001'::uuid, '2025-01-05', 4000, '2025-01-05');
select mark_bill_paid('bb100000-0000-0000-0000-000000000001'::uuid, '2025-02-05', 4100, '2025-02-05');
select mark_bill_paid('bb100000-0000-0000-0000-000000000002'::uuid, '2025-01-10', 9000, '2025-01-10');
select mark_bill_paid('bb100000-0000-0000-0000-000000000003'::uuid, '2025-01-07', 1500, '2025-01-07');
select t.ok((select count(*) from expenses where bill_id = 'bb100000-0000-0000-0000-000000000001') = 2, 'the monthly bill has two payments recorded as expenses');

-- other changes leave payments alone
update bills set times_per_year = 12, amount_cents = 4200 where id = 'bb100000-0000-0000-0000-000000000001';
select t.ok((select count(*) from expenses where bill_id = 'bb100000-0000-0000-0000-000000000001') = 2, 'changing only the amount keeps the payments');
update bills set times_per_year = 4 where id = 'bb100000-0000-0000-0000-000000000003';
select t.ok((select count(*) from expenses where bill_id = 'bb100000-0000-0000-0000-000000000003') = 1, 'monthly to quarterly keeps the payments (only monthly to yearly removes them)');
update bills set times_per_year = 1 where id = 'bb100000-0000-0000-0000-000000000002';
select t.ok((select count(*) from expenses where bill_id = 'bb100000-0000-0000-0000-000000000002') = 1, 'quarterly to yearly keeps the payments');

-- monthly to yearly
update bills set times_per_year = 1 where id = 'bb100000-0000-0000-0000-000000000001';
select t.su();
select t.ok((select count(*) from expenses where bill_id = 'bb100000-0000-0000-0000-000000000001') = 0, 'monthly to yearly removes every payment of that bill');
select t.ok((select count(*) from bill_payments where bill_id = 'bb100000-0000-0000-0000-000000000001') = 0, 'and its payment records');
select t.ok((select times_per_year from bills where id = 'bb100000-0000-0000-0000-000000000001') = 1, 'the bill itself is now yearly');
select t.ok((select count(*) from expenses where bill_id in ('bb100000-0000-0000-0000-000000000002', 'bb100000-0000-0000-0000-000000000003')) = 2, 'other bills keep their payments');
select t.ok((select count(*) from expenses where bill_id is null) > 0, 'ordinary expenses are untouched');

-- a child cannot change a bill, so cannot trigger it
select t.as_user(:C1);
update bills set times_per_year = 1 where id = 'bb100000-0000-0000-0000-000000000003';
select t.su();
select t.ok((select times_per_year from bills where id = 'bb100000-0000-0000-0000-000000000003') = 4, 'a child cannot change a bill');

-- another family's bill is out of reach
select t.as_user(:P);
update bills set times_per_year = 1 where id = 'bb100000-0000-0000-0000-000000000004';
select t.su();
select t.ok((select times_per_year from bills where id = 'bb100000-0000-0000-0000-000000000004') = 12, 'a parent cannot change another family''s bill');
select t.ok(not has_function_privilege('authenticated', 'bills_remove_monthly_payments()', 'execute'), 'the trigger function cannot be called directly');
\echo bill to yearly tests done
