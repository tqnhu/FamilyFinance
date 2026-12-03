# FamilyFinance

Shared family expense and savings tracker for parents and kids (a web app you can install on a phone). English, euros.
No server of its own: a static React app on Vercel talking to Supabase (login, database with row-level security, file storage).

**Where things are:** [docs/ROADMAP.md](docs/ROADMAP.md) (full list, decisions, what is next), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (how it is built), [docs/USER_JOURNEY.md](docs/USER_JOURNEY.md) (who it is for), [docs/kpi-queries.sql](docs/kpi-queries.sql) (success numbers).

## Status at a glance

| | |
|---|---|
| **Stage** | Working product for your own family; not yet opened to others |
| **Built** | Phases 1 to 7 below |
| **Live database** | Up to date through migration 022 (`supabase/migrations/`) |
| **Tests** | 513 database checks, 290 unit tests, about 840 browser checks; GitHub runs all of them on every push |
| **Next** | Email: reliable sign-up emails, then reminders and a weekly summary (needs a domain and an email provider) |

## What is built, by phase

### Phase 1: Family tracking ✅
- Family login (email or username), parent and child roles, invite codes.
- Euro expense entry (amount, note, date, category, tags), monthly budgets per category.

### Phase 2: Kids' money ✅
- Spend, Save and Give jars, a weekly allowance, purchase requests that a parent approves, an optional parent match on savings.

### Phase 3: Goals ✅
- Shared family savings goals with a time-to-goal estimate and a "what if" slider; kids' badges and saving streaks.

### Phase 4: Budgets and bills ✅
- Add, rename and archive categories; a yearly bills tracker (insurance and similar: due dates, mark paid, monthly set-aside, reminders). Bills charged monthly count as normal spending; yearly ones are kept apart.

### Phase 5: Better entry and data ✅
- **Editing:** tap any expense to fix it or delete it; changes are marked "edited by"; older months can be browsed and corrected.
- **Receipt photos:** shrunk on the phone, kept in a private bucket that follows the expense's permissions.
- **CSV import** (Plan, Import): columns, date format and signs are detected, likely duplicates are unticked, every import can be undone, and yearly fees can be marked so they stay out of monthly spending.
- **Automatic categories:** suggestions from your own history, family rules, and a European starter list; "Remember this choice"; Tidy up Other with undo. After saving a rule, you can review the earlier expenses it matches and apply it to all of them or only the ticked ones, with an undo. Managed in Settings, Configuration.
- **Tags:** up to 5 tags per expense (trips, projects), a default tag on a bill, or on a whole import; bulk tag or untag from Home.
- **Add expense** is ordered Amount, Note, Date, Category, Subcategory, Tags.
- **Subcategories:** an exclusive detail inside a category (Electricity or Internet under Home & bills). Optional on every expense, bill and rule, and per row on a bank import. Parents can make a new one on the spot, like a new tag. Each can have its own monthly budget, and those can never add up to more than the category's. The category page can filter by subcategory, or group its list by them. Month and Year open a category into its subcategories (with budget bars), and Flow's third level shows them. Tags stay the cross-cutting topics (a trip).
- **Bills:** changing a monthly bill to yearly removes the payments recorded for it, after a clear warning with the count and total. A bill can be deleted: its recorded payments are either kept (a yearly, half-yearly or quarterly bill's payments become annual fees, so they stay kept apart; a monthly bill's stay everyday spending) or deleted with it.
- **Move to another month:** one expense (Edit expense, pick a month and fine-tune the date), several at once (Select, Move to month, with Undo), or a whole bank import ("Count them in"). The day is kept, a shorter month uses its last day, and nothing goes past today.

### Phase 6: Understanding spending ✅
- **Home:** a month picker (the month name opens a grid of months with their totals; arrows step), what is left to spend (with days left and a daily figure; on a wide screen also this month against last, and a pie of where it went), then a tile per category, tightest first. Tap a tile for its details: budget left, comparison with last month, tags, and its expenses.
- **Search**: a magnifier next to the list title on Home grows into a box (notes, and amounts like `12.50`, `>20`, `<5`, `10-50`); Review → Month has the same box, and the magnifier in the header opens a search over every month, grouped by month (yearly bills left out unless asked for).
- **Review** (parents): one period button opens a grid of months (each with its total) or the whole year, with arrows to step; pie, bars or flow chart in both Month and Year (click a slice, segment, bar or flow node to open that category; Month Bars also has a bar per category, and a Spending by day chart); budget hints and a comparison with last month in Month; goals in Year; in Year the Everyday and Yearly bills tiles are tapped on and off (one stays on): Everyday alone is the start, Yearly bills alone fills the charts with the bills and annual fees, both on adds them together; a wide two-column layout on big screens. On screens 900 px and wider Home gets a top band (left to spend, this month against last month, days left) with the tiles four across and Bills coming up, Recent and Get started in a side column; Plan shows Budgets and Bills side by side under one summary line, adds a Year tab (the next twelve months of budgets and yearly bills, the heavy months marked) and shows the bank import as a table. The category page opened from a Home tile gets the summary beside a day-by-day chart (tap a day to list only that day) and the subcategories as rows with budget bars beside the list. The tab bar and add button line up with the content. Phones and narrow windows are unchanged.
- **Tag filter** on Month and Year: choose several tags to see only expenses that have all of them.

### Phase 7: Account, onboarding and quality ✅
- Forgot-password by email; a menu on your name for My profile, Family settings and Configuration (tags and rules, parents only).
- **Your data:** download your expenses (parents: the family's), and parents also categories with budgets and bills, as CSV files (Settings, My profile).
- A Get started checklist and tab-bar badges (waiting requests, bills due, unseen answers); forgiving invite codes.
- Automatic tests on every push (GitHub Actions); 18 success-number queries and first-party usage counts (which screen was opened, never amounts or names).

## What comes next

| Order | Item | Needs |
|---|---|---|
| 1 | Reliable sign-up and reset emails | A domain and an email provider (you) |
| 2 | Weekly summary and reminder emails | #1 above |
| 3 | Backups, two Supabase dashboard settings | A few clicks in Supabase (you) |
| 4 | Help for kids without an email address, change email and leave or delete a family, data export | Decisions on approach |
| 5 | Live updates, error reporting, budgets suggested from history, automatic monthly fees | Nothing blocking |
| Later | Receipt reading, other languages (Vietnamese), offline entry, income tracking, privacy policy before opening to others | Decisions |

The complete list with status, size and reasons is in [docs/ROADMAP.md](docs/ROADMAP.md).

## Run it
1. Create a free project at supabase.com and run `supabase/schema.sql` in the SQL editor.
   Upgrading an existing project? Run the files in `supabase/migrations/` you haven't applied yet, in order.
2. `cd app && cp .env.example .env` and fill in the project URL and anon key.
3. `npm install && npm run dev`

## Tests
- `npm test` (in `app/`): unit tests. Type check: `npx tsc -b`.
- Database: `supabase/tests/run-all.sh` against a scratch Postgres (never your real project); see `supabase/tests/README.md`.
- Browser: `app/e2e/run-all.sh` drives the real app in Chromium against a stubbed backend; see `app/e2e/README.md`.
- All three run on every push through `.github/workflows/tests.yml`.
