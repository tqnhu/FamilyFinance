# KPI log

One snapshot per run of [kpi-queries.sql](kpi-queries.sql) against the live Supabase project. Counts and percentages only: no names, emails or amounts. Add a new section at the top each time, so the changes are easy to compare. With only a few families, read the counts, not the percentages.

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
