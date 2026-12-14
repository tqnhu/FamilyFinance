# KPI log

One snapshot per week. The database takes it itself every Monday (migration 025, `ops.kpi_snapshots`) from [kpi-queries.sql](kpi-queries.sql), and a weekly Claude task adds the section below and refreshes the [KPI dashboard](kpi-weekly.md). Counts and percentages only: no names, emails or amounts. Add a new section at the top each time, so the changes are easy to compare. With only a few families, read the counts, not the percentages.

## 2026-12-14 (snapshot 4, taken by the database)

Who: 2 families. 1 logged expenses in the last 30 days (159 expenses).

| # | Measure | Result |
|---|---|---|
| 1 | Weekly engaged families (2+ members active) | Last full week (2026-12-07): 1 engaged of 1 active (same as last time). Recent weeks: 2026-12-07: 1 engaged of 1 active; 2026-11-30: 1 engaged of 1 active; 2026-11-23: 1 engaged of 1 active; 2026-11-16: 0 engaged of 1 active; 2026-11-09: 1 engaged of 1 active; 2026-11-02: 1 engaged of 1 active |
| 2 | Activation within 7 days (3 expenses and 2 members) | 0% of 2 families old enough (same as last time) |
| 3 | Time to first expense | 0.9 hours (median) |
| 4 | Sign-ups, last 30 days | 0 signed up, 0 confirmed their email, 0 reached a family |
| 5 | Join friction, last 30 days | 0 wrong invite codes; 2 people got in |
| 6 | Child purchase requests, last 90 days | 2 requests, 2 answered, median 21.6 hours, 50% within 24 hours |
| 7 | Features used (families) | tags 1, bills 1, goals 1, allowance 1, csv import 1, receipt photos 0, savings match 0 (of 2) |
| 8 | Logging consistency, last 8 weeks (families by weeks with 3+ expenses) | 1 with 4; 1 with 0 |
| 9 | Shared use, last 30 days | 100% of 1 active families had 2+ people logging (same as last time) |
| 10 | Data-entry friction, last 30 days | 159 expenses: 23.9% corrected afterwards (down from 24.4%), 7.5% filed under Other, 0% uncategorised |
| 11 | Budget adherence, this month | 12 of 12 budgeted categories within budget |
| 12 | Bills paid on time, last 12 months | 1 of 2 payments |
| 13 | Children | Participation in the last full week: 100%. Voluntary saving, last 90 days: 18.2% |
| 14 | Week-4 retention | 100% of 1 families old enough |
| 15 | Families at risk | 0 |
| 16 | Receipt photo storage | 0 photos (0 bytes) |
| 17 | Review opened by a parent | 2026-12: 2 of 2 families; 2026-11: 1 of 1 families |
| 18 | People who only look | week of 2026-12-07: 1 of 4 (25%); week of 2026-11-30: 0 of 2 (0%) |
| 19 | Errors per week (from Sentry) | week of 2026-12-07: 4 errors, 3 new problems; week of 2026-11-30: 0 errors, 0 new problems |

Worth watching next time:
- Small sample: only 1 active family, so every percentage is one family's behaviour.
- No sign-ups in the last 30 days.
- Errors from Sentry: first errors on record, 4 errors and 3 new problems in the week of 2026-12-07, against 0 in each of the 8 weeks before. Worth a look in Sentry.
- Against 2026-12-10: expenses 156 to 159, corrected afterwards 24.4% to 23.9%, filed under Other 7.7% to 7.5%. Small moves.
- People who only look: 1 of 4 in the week of 2026-12-07 (0 of 3 last time); a second family had a parent open Review in 2026-12 (2 of 2 against 1 of 1). Child participation in the last full week 100%.


## 2026-12-10 (snapshot 3, taken by the database)

Who: 2 families. 1 logged expenses in the last 30 days (156 expenses).

| # | Measure | Result |
|---|---|---|
| 1 | Weekly engaged families (2+ members active) | Last full week (2026-11-30): 1 engaged of 1 active (same as last time). Recent weeks: 2026-12-07: 1 engaged of 1 active; 2026-11-30: 1 engaged of 1 active; 2026-11-23: 1 engaged of 1 active; 2026-11-16: 0 engaged of 1 active; 2026-11-09: 1 engaged of 1 active; 2026-11-02: 1 engaged of 1 active |
| 2 | Activation within 7 days (3 expenses and 2 members) | 0% of 2 families old enough (same as last time) |
| 3 | Time to first expense | 0.9 hours (median) |
| 4 | Sign-ups, last 30 days | 0 signed up, 0 confirmed their email, 0 reached a family |
| 5 | Join friction, last 30 days | 0 wrong invite codes; 2 people got in |
| 6 | Child purchase requests, last 90 days | 2 requests, 2 answered, median 21.6 hours, 50% within 24 hours |
| 7 | Features used (families) | tags 1, bills 1, goals 1, allowance 1, csv import 1, receipt photos 0, savings match 0 (of 2) |
| 8 | Logging consistency, last 8 weeks (families by weeks with 3+ expenses) | 1 with 3; 1 with 0 |
| 9 | Shared use, last 30 days | 100% of 1 active families had 2+ people logging (same as last time) |
| 10 | Data-entry friction, last 30 days | 156 expenses: 24.4% corrected afterwards (same as last time), 7.7% filed under Other, 0% uncategorised |
| 11 | Budget adherence, this month | 12 of 12 budgeted categories within budget |
| 12 | Bills paid on time, last 12 months | 1 of 2 payments |
| 13 | Children | Participation in the last full week: 0%. Voluntary saving, last 90 days: 18.2% |
| 14 | Week-4 retention | 100% of 1 families old enough |
| 15 | Families at risk | 0 |
| 16 | Receipt photo storage | 0 photos (0 bytes) |
| 17 | Review opened by a parent | 2026-12: 1 of 1 families; 2026-11: 1 of 1 families |
| 18 | People who only look | week of 2026-12-07: 0 of 3 (0%); week of 2026-11-30: 0 of 2 (0%) |
| 19 | Errors per week (from Sentry) | week of 2026-11-30: 0 errors, 0 new problems; week of 2026-11-23: 0 errors, 0 new problems |

Worth watching next time:
- Small sample: only 1 active family, so every percentage is one family's behaviour.
- Against 2026-12-03: expenses 152 to 156, corrected afterwards 25.0% to 24.4%, filed under Other 7.9% to 7.7%, voluntary saving by children 22.2% to 18.2%. Small moves.
- Sign-ups in the last 30 days went from 4 to 0 (older sign-ups dropped out of the window); activation reads 0 of 2 against 1 of 2 last week; bills on time 1 of 2 payments against 1 of 3; people who only look 0 of 2 in the week of 2026-11-30 against 1 of 2 last week.
- Errors from Sentry: 0 errors and 0 new problems in each of the 8 recorded weeks.


## 2026-12-03 (first snapshot)

Who: 2 families, 4 members, 152 expenses in total. Only one family is really active.

| # | Measure | Result |
|---|---|---|
| 1 | Weekly engaged families (2+ members active) | Active every week since the week of 2 Nov. Engaged in 3 of the last 5 weeks (3 members in the week of 23 Nov); 1 member in the week of 30 Nov |
| 2 | Activation within 7 days (3 expenses and 2 members) | 1 of 2 families |
| 3 | Time to first expense | 0.9 hours (1 family) |
| 4 | Sign-ups, last 30 days | 4 signed up, 4 confirmed their email, 4 reached a family |
| 5 | Join friction, last 30 days | 0 wrong invite codes; 4 people got in |
| 6 | Child purchase requests, last 90 days | 2 requests, 2 answered, median 21.6 hours |
| 7 | Features used (families) | tags 1, CSV import 1, bills 1, goals 1, allowance 1, subcategories 1, rules 1; receipt photos 0, savings match 0 |
| 8 | Logging consistency, last 8 weeks | 1 family with 3+ expenses in 4 weeks; 1 family with none |
| 9 | Shared use, last 30 days | 1 of 1 active families had 2+ people logging |
| 10 | Data-entry friction, last 30 days | 152 expenses: 25.0% corrected afterwards, 7.9% filed under Other, uncategorised not shown |
| 11 | Budget adherence, this month (3 days in) | 12 of 12 budgeted categories within budget |
| 12 | Bills paid on time, last 12 months | 1 of 3 payments |
| 13 | Voluntary saving by children, last 90 days | 22.2% of money into jars. (Weekly child participation not run) |
| 14 | Week-4 retention | 1 of 1 families |
| 15 | Families at risk | 0 |
| 16 | Receipt photo storage | 0 photos, 0 bytes |
| 17 | Review opened by a parent | Yes in both months with data (Nov, Dec); 1 family each |
| 18 | People who only look | Week of 30 Nov: 1 of 2 (50%). Week of 23 Nov: 0 of 2 |

Worth watching next time:
- Data-entry friction: a quarter of expenses were corrected after saving.
- Whether more than one family becomes active. Every percentage above comes from one family.
- Bills paid on time is only 3 payments.

Not run: #13's weekly child participation table.
