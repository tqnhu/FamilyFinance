-- AI help: the family switch and the daily limits. Run AFTER subcategories.sql (reuses their users and families).
\set P '''00000000-0000-0000-0000-000000000001'''
\set C1 '''00000000-0000-0000-0000-000000000002'''
\set Q '''00000000-0000-0000-0000-000000000004'''

select t.su();
select family_id as fam from members where user_id = :P \gset

select t.as_user(:P);
select t.ok((select ai_help from families) = false, 'AI help is off for a family until a parent turns it on');
select t.ok((select ai_use(5)) = 'off', 'asking while it is off says off, and counts nothing');
select t.as_user(:C1);
select t.fails($q$select set_ai_help(true)$q$, 'a child cannot turn it on');
select t.fails($q$select ai_use(5)$q$, 'a child cannot use it');
update families set ai_help = true;
select t.su();
select t.ok((select ai_help from families where id = :'fam'::uuid) = false, 'nor change the column directly (nothing changed)');
select t.as_user(:P);
update families set ai_help = true;
select t.su();
select t.ok((select ai_help from families where id = :'fam'::uuid) = false, 'a parent changes it only through set_ai_help (a plain update does nothing)');
select t.as_user(:P);
select t.ok((select set_ai_help(true)) = true, 'a parent turns it on');
select t.ok((select ai_help from families) = true, 'and the family row shows it');
select t.ok((select ai_use(0)) = 'invalid' and (select ai_use(51)) = 'invalid' and (select ai_use(null)) = 'invalid', 'no rows, or more than 50, is refused');
select t.ok((select ai_use(10)) = 'ok', 'a request of 10 rows is allowed');
select t.su();
select t.ok((select calls from ai_usage where family_id = :'fam'::uuid and day = current_date) = 1 and (select rows_read from ai_usage where family_id = :'fam'::uuid and day = current_date) = 10, 'and is counted');
select t.as_user(:P);
select t.ok((select count(*) from ai_usage) = 1, 'a parent can read their own family''s usage');
select t.fails($q$update ai_usage set calls = 0$q$, 'but cannot change it');
select t.as_user(:Q);
select t.ok((select count(*) from ai_usage) = 0, 'another family''s parent sees none of it');
select t.ok((select ai_use(5)) = 'off', 'and their own family is still off');
select t.as_user(:P);
-- 20 requests a day
select ai_use(1) from generate_series(1, 18);
select t.ok((select ai_use(1)) = 'ok', 'the 20th request of the day is allowed');
select t.ok((select ai_use(1)) = 'limit', 'the 21st is refused');
select t.su();
update ai_usage set calls = 0, rows_read = 590 where family_id = :'fam'::uuid;
select t.as_user(:P);
select t.ok((select ai_use(11)) = 'limit', 'more than 600 rows a day is refused');
select t.ok((select ai_use(10)) = 'ok', 'exactly 600 is allowed');
select t.ok((select set_ai_help(false)) = false and (select ai_use(1)) = 'off', 'turning it off again stops it at once');
select t.su();

-- ai_check: the same answers as ai_use, but nothing is counted
select t.as_user(:P);
select t.ok((select set_ai_help(true)) = true, 'back on for the check tests');
select t.su();
update ai_usage set calls = 0, rows_read = 0 where family_id = :'fam'::uuid;
select t.as_user(:P);
select t.ok((select ai_check(5)) = 'ok' and (select ai_check(0)) = 'invalid' and (select ai_check(51)) = 'invalid', 'ai_check says ok for a normal request and invalid for 0 or more than 50');
select t.su();
select t.ok((select calls from ai_usage where family_id = :'fam'::uuid and day = current_date) = 0 and (select rows_read from ai_usage where family_id = :'fam'::uuid and day = current_date) = 0, 'and counts nothing');
update ai_usage set calls = 20 where family_id = :'fam'::uuid;
select t.as_user(:P);
select t.ok((select ai_check(1)) = 'limit', 'ai_check says limit once the day is used up');
select t.su();
update ai_usage set calls = 0, rows_read = 595 where family_id = :'fam'::uuid;
select t.as_user(:P);
select t.ok((select ai_check(6)) = 'limit' and (select ai_check(5)) = 'ok', 'it applies the 600 rows a day limit too');
select t.as_user(:C1);
select t.fails($q$select ai_check(1)$q$, 'a child cannot call it');
select t.as_user(:P);
select set_ai_help(false);
select t.ok((select ai_check(1)) = 'off', 'and it says off when the family has not switched it on');
