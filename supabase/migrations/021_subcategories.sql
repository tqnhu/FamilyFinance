-- Subcategories: an exclusive detail inside one category (Electricity or Internet under Home & bills).
-- An expense keeps its category and may also have ONE subcategory of that category. Home totals, category budgets and tags are untouched.
-- Subcategories may have a monthly budget, and those budgets can never add up to more than the category's own (checked here, not only in the app).
-- Archiving one hides it from the pickers and frees its budget; the expenses stay attached, so history keeps its detail.

create table subcategories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  category_id uuid not null references categories on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  budget_cents integer not null default 0 check (budget_cents >= 0),   -- 0 means no budget
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index subcategories_name on subcategories (category_id, lower(btrim(name)));
create index on subcategories (family_id);

alter table subcategories enable row level security;
create policy "read subcategories" on subcategories for select using (family_id = my_family());
create policy "parents manage subcategories" on subcategories for all
  using (family_id = my_family() and is_parent())
  with check (family_id = my_family() and is_parent()
    and exists (select 1 from categories c where c.id = category_id and c.family_id = my_family()));

-- A subcategory stays in its family and category, and its budgets fit inside the category's budget.
create function check_subcategory() returns trigger language plpgsql security definer set search_path = public as $$
declare cat categories; others integer;
begin
  if tg_op = 'UPDATE' and (new.family_id, new.category_id) is distinct from (old.family_id, old.category_id) then
    raise exception 'a subcategory cannot move to another category';
  end if;
  select * into cat from categories where id = new.category_id for update;   -- serialises two parents planning the same category
  if cat.id is null or cat.family_id <> new.family_id then raise exception 'category not found'; end if;
  if not new.archived and new.budget_cents > 0 then
    select coalesce(sum(budget_cents), 0) into others from subcategories where category_id = new.category_id and not archived and id <> new.id;
    if others + new.budget_cents > cat.budget_cents then
      raise exception 'subcategory_budget_over' using errcode = '23514', detail = format('%s of %s already planned', others, cat.budget_cents);
    end if;
  end if;
  return new;
end $$;
revoke execute on function check_subcategory() from public, anon, authenticated;
create trigger subcategories_check before insert or update on subcategories for each row execute function check_subcategory();

-- The category's budget cannot be lowered below what its subcategories already plan.
create function check_category_budget() returns trigger language plpgsql security definer set search_path = public as $$
declare planned integer;
begin
  select coalesce(sum(budget_cents), 0) into planned from subcategories where category_id = new.id and not archived;
  if new.budget_cents < planned then
    raise exception 'category_budget_under' using errcode = '23514', detail = format('%s planned in subcategories', planned);
  end if;
  return new;
end $$;
revoke execute on function check_category_budget() from public, anon, authenticated;
create trigger categories_budget_check before update of budget_cents on categories for each row execute function check_category_budget();

-- Expenses, bills and classification rules can carry a subcategory, which must belong to their category.
-- Changing the category (without naming a new subcategory) clears it.
alter table expenses add column subcategory_id uuid references subcategories on delete set null;
alter table bills add column subcategory_id uuid references subcategories on delete set null;
alter table classification_rules add column subcategory_id uuid references subcategories on delete set null;
create index on expenses (subcategory_id) where subcategory_id is not null;

create function check_subcategory_matches() returns trigger language plpgsql as $$
begin
  if new.subcategory_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.category_id is distinct from old.category_id and new.subcategory_id is not distinct from old.subcategory_id then
    new.subcategory_id := null;
  elsif not exists (select 1 from subcategories s where s.id = new.subcategory_id and s.category_id = new.category_id and s.family_id = new.family_id) then
    raise exception 'that subcategory does not belong to the category' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function check_subcategory_matches() from public, anon, authenticated;
create trigger expenses_subcategory before insert or update on expenses for each row execute function check_subcategory_matches();
create trigger bills_subcategory before insert or update on bills for each row execute function check_subcategory_matches();
create trigger rules_subcategory before insert or update on classification_rules for each row execute function check_subcategory_matches();

grant insert (subcategory_id) on expenses to authenticated;
grant update (subcategory_id) on expenses to authenticated;
grant insert (subcategory_id) on classification_rules to authenticated;
grant update (subcategory_id) on classification_rules to authenticated;

-- Paying a bill copies its subcategory onto the payment too.
create or replace function mark_bill_paid(bill uuid, due date, cents integer, paid date) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bills; eid uuid; step integer; last_day integer;
begin
  if not is_parent() then raise exception 'parents only'; end if;
  select * into b from bills where id = bill and family_id = my_family() for update;
  if b.id is null then raise exception 'bill not found'; end if;
  if b.archived then raise exception 'this bill has ended'; end if;
  step := 12 / b.times_per_year;
  last_day := extract(day from ((date_trunc('month', due) + interval '1 month' - interval '1 day')::date))::integer;
  if due <> make_date(extract(year from due)::integer, extract(month from due)::integer, least(b.due_day, last_day))
     or (((extract(month from due)::integer - b.due_month) % step) + step) % step <> 0 then
    raise exception 'that is not a due date for this bill';
  end if;
  if cents is null or cents <= 0 or cents > 100000000 then raise exception 'amount out of range'; end if;
  if paid is null or paid > current_date then raise exception 'the payment date cannot be in the future'; end if;
  if exists (select 1 from bill_payments where bill_id = b.id and due_on = due) then raise exception 'already marked as paid'; end if;
  insert into expenses (family_id, member_id, category_id, subcategory_id, amount_cents, note, spent_on, bill_id, monthly_fee)
  values (b.family_id, auth.uid(), b.category_id, b.subcategory_id, cents, b.name, paid, b.id, b.times_per_year = 12) returning id into eid;
  if b.tag_id is not null then insert into expense_tags (expense_id, tag_id) values (eid, b.tag_id); end if;
  insert into bill_payments (bill_id, family_id, due_on, expense_id) values (b.id, b.family_id, due, eid);
  return eid;
end $$;

-- Year totals now also say which subcategory (null = none), so Year can open a category into its subcategories.
drop function year_summary(integer);
create function year_summary(y integer) returns table (month integer, category_id uuid, subcategory_id uuid, is_bill boolean, total_cents integer)
language sql stable security definer set search_path = public as $$
  select extract(month from e.spent_on)::integer, e.category_id, e.subcategory_id, ((e.bill_id is not null and not e.monthly_fee) or e.annual_fee), sum(e.amount_cents)::integer
  from expenses e
  where is_parent() and e.family_id = my_family()
    and e.spent_on >= make_date(y, 1, 1) and e.spent_on < make_date(y + 1, 1, 1)
  group by 1, 2, 3, 4
$$;
revoke execute on function year_summary(integer) from public, anon;
grant execute on function year_summary(integer) to authenticated;

drop function year_summary_by_tag(integer, uuid[], boolean);
create function year_summary_by_tag(y integer, tag_ids uuid[], include_untagged boolean default false)
returns table (month integer, category_id uuid, subcategory_id uuid, is_bill boolean, total_cents integer)
language sql stable security definer set search_path = public as $$
  select extract(month from e.spent_on)::integer, e.category_id, e.subcategory_id, ((e.bill_id is not null and not e.monthly_fee) or e.annual_fee), sum(e.amount_cents)::integer
  from expenses e
  where is_parent() and e.family_id = my_family()
    and e.spent_on >= make_date(y, 1, 1) and e.spent_on < make_date(y + 1, 1, 1)
    and (case when cardinality(coalesce(tag_ids, '{}'::uuid[])) > 0
         then not exists (select 1 from unnest(tag_ids) t where not exists (select 1 from expense_tags et where et.expense_id = e.id and et.tag_id = t))
         else include_untagged and not exists (select 1 from expense_tags et where et.expense_id = e.id) end)
  group by 1, 2, 3, 4
$$;
revoke execute on function year_summary_by_tag(integer, uuid[], boolean) from public, anon;
grant execute on function year_summary_by_tag(integer, uuid[], boolean) to authenticated;
