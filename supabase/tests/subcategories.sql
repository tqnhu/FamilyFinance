-- Subcategories. Run AFTER bills.sql ... bill_to_yearly.sql (reuses their users and families).
\set P '''00000000-0000-0000-0000-000000000001'''
\set C1 '''00000000-0000-0000-0000-000000000002'''
\set Q '''00000000-0000-0000-0000-000000000004'''

select t.su();
select family_id as fam from members where user_id = :P \gset
select family_id as qfam from members where user_id = :Q \gset
insert into categories (id, family_id, name, budget_cents) values
  ('cc210000-0000-0000-0000-000000000001', :'fam'::uuid, 'Home and bills', 30000),
  ('cc210000-0000-0000-0000-000000000002', :'fam'::uuid, 'Sub-test other', 0),
  ('cc210000-0000-0000-0000-000000000003', :'qfam'::uuid, 'Their home', 10000);

-- who can manage them
select t.as_user(:P);
insert into subcategories (id, family_id, category_id, name, budget_cents) values
  ('55b00000-0000-0000-0000-000000000001', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000001', 'Electricity', 9000),
  ('55b00000-0000-0000-0000-000000000002', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000001', 'Internet', 4500),
  ('55b00000-0000-0000-0000-000000000003', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000001', 'Water', 3500),
  ('55b00000-0000-0000-0000-000000000004', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000001', 'Insurance', 8000);
select t.ok((select count(*) from subcategories) = 4, 'a parent creates subcategories with budgets (9000 + 4500 + 3500 + 8000 = 25000 of 30000)');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', ' electricity ')$q$, :'fam'), 'a duplicate name in the same category (any case, any spaces) is refused');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', '   ')$q$, :'fam'), 'a blank name is refused');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', %L)$q$, :'fam', repeat('x', 41)), 'a name over 40 characters is refused');
select t.fails(format($q$insert into subcategories (family_id, category_id, name, budget_cents) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', 'Negative', -1)$q$, :'fam'), 'a negative budget is refused');
insert into subcategories (id, family_id, category_id, name) values ('55b00000-0000-0000-0000-000000000005', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000002', 'Electricity');
select t.ok(true, 'the same name can exist under another category');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000003', 'Sneaky')$q$, :'fam'), 'a subcategory cannot be put under another family''s category');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', 'Wrong family')$q$, :'qfam'), 'nor created in another family');
select t.fails($q$update subcategories set category_id = 'cc210000-0000-0000-0000-000000000002' where id = '55b00000-0000-0000-0000-000000000004'$q$, 'a subcategory cannot move to another category');
select t.as_user(:C1);
select t.ok((select count(*) from subcategories) = 5, 'a child sees the family''s subcategories');
select t.fails(format($q$insert into subcategories (family_id, category_id, name) values (%L::uuid, 'cc210000-0000-0000-0000-000000000001', 'Kid made')$q$, :'fam'), 'a child cannot create one');
update subcategories set name = 'Renamed by kid', archived = true;
delete from subcategories;
select t.su();
select t.ok((select count(*) from subcategories where name = 'Electricity' and not archived) = 2, 'a child cannot rename, archive or delete them (no effect)');
select t.as_user(:Q); select t.ok((select count(*) from subcategories) = 0, 'another family sees none');

-- the budgets fit inside the category's
select t.as_user(:P);
select t.fails($q$insert into subcategories (family_id, category_id, name, budget_cents) select family_id, category_id, 'Repairs', 5001 from subcategories where id = '55b00000-0000-0000-0000-000000000001'$q$, 'a new subcategory whose budget would take the total over the category''s (25000 + 5001 > 30000) is refused');
insert into subcategories (id, family_id, category_id, name, budget_cents) values ('55b00000-0000-0000-0000-000000000006', :'fam'::uuid, 'cc210000-0000-0000-0000-000000000001', 'Repairs', 5000);
select t.ok(true, 'exactly filling the category budget (25000 + 5000 = 30000) is allowed');
select t.fails($q$update subcategories set budget_cents = 4501 where id = '55b00000-0000-0000-0000-000000000002'$q$, 'raising one by 1 cent now fails: nothing is left to plan');
update subcategories set budget_cents = 4000 where id = '55b00000-0000-0000-0000-000000000002';
select t.ok(true, 'lowering one is always fine');
update subcategories set budget_cents = 4000 where id = '55b00000-0000-0000-0000-000000000003';
select t.ok(true, 'and the freed 500 can go to another (Water 3500 -> 4000)');
select t.fails($q$update categories set budget_cents = 29999 where id = 'cc210000-0000-0000-0000-000000000001'$q$, 'the category budget cannot be lowered below what its subcategories plan (30000 planned)');
update categories set budget_cents = 40000 where id = 'cc210000-0000-0000-0000-000000000001';
select t.ok(true, 'but it can be raised');
update categories set budget_cents = 30000 where id = 'cc210000-0000-0000-0000-000000000001';
select t.ok(true, 'and set back to exactly what is planned');
update subcategories set archived = true where id = '55b00000-0000-0000-0000-000000000006';
select t.ok(true, 'archiving a subcategory frees its budget');
update categories set budget_cents = 25500 where id = 'cc210000-0000-0000-0000-000000000001';
select t.ok(true, 'so the category budget can drop to what the others plan (25000 + a little)');
select t.fails($q$update subcategories set archived = false where id = '55b00000-0000-0000-0000-000000000006'$q$, 'restoring it fails while its 5000 no longer fits (25000 + 5000 > 25500)');
update categories set budget_cents = 30000 where id = 'cc210000-0000-0000-0000-000000000001';
update subcategories set archived = false where id = '55b00000-0000-0000-0000-000000000006';
select t.ok((select not archived from subcategories where id = '55b00000-0000-0000-0000-000000000006'), 'with room again, it is restored');
select t.ok((select count(*) from subcategories where category_id = 'cc210000-0000-0000-0000-000000000002') = 1, 'a category with no budget can still have subcategories without budgets');
select t.fails($q$insert into subcategories (family_id, category_id, name, budget_cents) select family_id, 'cc210000-0000-0000-0000-000000000002', 'Budgeted', 1 from subcategories where id = '55b00000-0000-0000-0000-000000000001'$q$, 'but not a budget under a category that has none (set the category''s first)');

-- expenses
select t.as_user(:P);
insert into expenses (id, family_id, member_id, category_id, subcategory_id, amount_cents, note, spent_on) values
  ('55e00000-0000-0000-0000-000000000001', :'fam'::uuid, :P, 'cc210000-0000-0000-0000-000000000001', '55b00000-0000-0000-0000-000000000001', 11000, 'electricity Nov', '2026-11-03'),
  ('55e00000-0000-0000-0000-000000000002', :'fam'::uuid, :P, 'cc210000-0000-0000-0000-000000000001', '55b00000-0000-0000-0000-000000000002', 4500,  'internet Nov', '2026-11-04'),
  ('55e00000-0000-0000-0000-000000000003', :'fam'::uuid, :P, 'cc210000-0000-0000-0000-000000000001', null, 2000, 'plumber', '2026-11-05');
select t.ok((select count(*) from expenses where subcategory_id is not null and spent_on >= '2026-11-01') = 2, 'a parent records expenses with a subcategory, and one without');
select t.fails(format($q$insert into expenses (family_id, member_id, category_id, subcategory_id, amount_cents, note, spent_on) values (%L::uuid, %L::uuid, 'cc210000-0000-0000-0000-000000000002', '55b00000-0000-0000-0000-000000000001', 100, 'wrong category', '2026-11-06')$q$, :'fam', :P), 'a subcategory of another category is refused');
select t.fails(format($q$insert into expenses (family_id, member_id, subcategory_id, amount_cents, note, spent_on) values (%L::uuid, %L::uuid, '55b00000-0000-0000-0000-000000000001', 100, 'no category', '2026-11-06')$q$, :'fam', :P), 'a subcategory without a category is refused');
update expenses set subcategory_id = '55b00000-0000-0000-0000-000000000003' where id = '55e00000-0000-0000-0000-000000000003';
select t.ok((select subcategory_id from expenses where id = '55e00000-0000-0000-0000-000000000003') = '55b00000-0000-0000-0000-000000000003', 'a subcategory can be added to an existing expense');
select t.fails($q$update expenses set subcategory_id = '55b00000-0000-0000-0000-000000000005' where id = '55e00000-0000-0000-0000-000000000003'$q$, 'but only one of its own category''s');
update expenses set category_id = 'cc210000-0000-0000-0000-000000000002' where id = '55e00000-0000-0000-0000-000000000003';
select t.ok((select subcategory_id is null from expenses where id = '55e00000-0000-0000-0000-000000000003'), 'changing the category clears the subcategory');
update expenses set category_id = 'cc210000-0000-0000-0000-000000000001', subcategory_id = '55b00000-0000-0000-0000-000000000003' where id = '55e00000-0000-0000-0000-000000000003';
select t.ok((select subcategory_id from expenses where id = '55e00000-0000-0000-0000-000000000003') = '55b00000-0000-0000-0000-000000000003', 'unless a new one is named in the same change');
select t.ok((select edited_at from expenses where id = '55e00000-0000-0000-0000-000000000001') is null, 'giving an expense a subcategory is not an edit by itself');
select t.as_user(:C1);
insert into expenses (id, family_id, member_id, category_id, subcategory_id, amount_cents, note, spent_on) values ('55e00000-0000-0000-0000-000000000004', :'fam'::uuid, :C1, 'cc210000-0000-0000-0000-000000000001', '55b00000-0000-0000-0000-000000000004', 500, 'kid expense', '2026-11-07');
select t.ok(true, 'a child can choose a subcategory on their own expense');
select t.as_user(:Q);
select t.fails(format($q$insert into expenses (family_id, member_id, category_id, subcategory_id, amount_cents, note, spent_on) values (%L::uuid, %L::uuid, 'cc210000-0000-0000-0000-000000000003', '55b00000-0000-0000-0000-000000000001', 100, 'steal', '2026-11-06')$q$, :'qfam', :Q), 'another family cannot use this family''s subcategory');

-- archiving keeps the history
select t.as_user(:P);
update subcategories set archived = true where id = '55b00000-0000-0000-0000-000000000004';
select t.ok((select count(*) from expenses where subcategory_id = '55b00000-0000-0000-0000-000000000004') = 1, 'an archived subcategory keeps its expenses');

-- year totals say which subcategory
select t.ok((select total_cents from year_summary(2026) where month = 11 and subcategory_id = '55b00000-0000-0000-0000-000000000001') = 11000, 'year_summary reports Electricity in November (11000)');
select t.ok((select count(*) from year_summary(2026) where month = 11 and category_id = 'cc210000-0000-0000-0000-000000000001' and subcategory_id is null) = 0, 'every Home and bills expense in November has a subcategory now, so none are reported without');
select t.ok((select sum(total_cents) from year_summary(2026) where month = 11 and category_id = 'cc210000-0000-0000-0000-000000000001') = 11000 + 4500 + 2000 + 500, 'and the category total is the sum of its subcategories (18000)');

-- tags still narrow the year, with the subcategory
select t.su();
insert into tags (id, family_id, name, created_by) values ('7a600000-0000-0000-0000-000000000001', :'fam'::uuid, 'Sub tag', :P);
insert into expense_tags (expense_id, tag_id) values ('55e00000-0000-0000-0000-000000000001', '7a600000-0000-0000-0000-000000000001');
select t.as_user(:P);
select t.ok((select total_cents from year_summary_by_tag(2026, array['7a600000-0000-0000-0000-000000000001']::uuid[]) where subcategory_id = '55b00000-0000-0000-0000-000000000001') = 11000, 'year_summary_by_tag also reports the subcategory');

-- bills
insert into bills (id, family_id, name, category_id, subcategory_id, amount_cents, times_per_year, due_month, due_day) values
  ('bb210000-0000-0000-0000-000000000001', :'fam'::uuid, 'Power supplier', 'cc210000-0000-0000-0000-000000000001', '55b00000-0000-0000-0000-000000000001', 9500, 12, 1, 5);
select t.fails(format($q$insert into bills (family_id, name, category_id, subcategory_id, amount_cents, times_per_year, due_month, due_day) values (%L::uuid, 'Mismatch', 'cc210000-0000-0000-0000-000000000002', '55b00000-0000-0000-0000-000000000001', 100, 12, 1, 5)$q$, :'fam'), 'a bill''s subcategory must belong to its category');
select mark_bill_paid('bb210000-0000-0000-0000-000000000001'::uuid, '2026-10-05', 9500, '2026-10-05');
select t.ok((select subcategory_id from expenses where bill_id = 'bb210000-0000-0000-0000-000000000001') = '55b00000-0000-0000-0000-000000000001', 'paying a bill copies its subcategory onto the payment');
update bills set category_id = 'cc210000-0000-0000-0000-000000000002' where id = 'bb210000-0000-0000-0000-000000000001';
select t.ok((select subcategory_id is null from bills where id = 'bb210000-0000-0000-0000-000000000001'), 'changing a bill''s category clears its subcategory');

-- classification rules
select t.su();
insert into classification_rules (family_id, pattern, category_id, subcategory_id, created_by) values (:'fam'::uuid, 'edf energie', 'cc210000-0000-0000-0000-000000000001', '55b00000-0000-0000-0000-000000000001', :P);
select t.ok(true, 'a rule can set a subcategory');
select t.fails(format($q$insert into classification_rules (family_id, pattern, category_id, subcategory_id, created_by) values (%L::uuid, 'wrong match', 'cc210000-0000-0000-0000-000000000002', '55b00000-0000-0000-0000-000000000001', %L::uuid)$q$, :'fam', :P), 'but only one of its category');

-- deleting a category removes its subcategories; expenses keep going without them
select t.su();
delete from categories where id = 'cc210000-0000-0000-0000-000000000001';
select t.ok((select count(*) from subcategories where category_id = 'cc210000-0000-0000-0000-000000000001') = 0, 'deleting a category deletes its subcategories');
select t.ok((select count(*) from expenses where note in ('electricity Nov', 'internet Nov') and subcategory_id is null and category_id is null) = 2, 'and its expenses stay, with neither category nor subcategory');
