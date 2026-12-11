# FamilyFinance

Shared family expense and savings tracker for parents and kids (a web app you can install on a phone). English, euros.
No server of its own: a static React app on Vercel talking to Supabase (login, database with row-level security, file storage).

| | |
|---|---|
| **Stage** | Working product for your own family; not yet opened to others |
| **Live database** | Up to date through migration 024 (`supabase/migrations/`) |
| **Tests** | 562 database checks, 376 unit tests, about 1,158 browser checks; GitHub runs all of them on every push |
| **Next** | Email: reliable sign-up emails, then reminders and a weekly summary (needs a domain and an email provider) |

## Documents

| | |
|---|---|
| [docs/ROADMAP.md](docs/ROADMAP.md) | Full list with status, decisions, what is next |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it is built |
| [docs/USER_JOURNEY.md](docs/USER_JOURNEY.md) | Who it is for |
| [docs/kpi-queries.sql](docs/kpi-queries.sql) | Success-number queries |
| [app/e2e/README.md](app/e2e/README.md) | The browser tests, with a map of what each covers |

## What it does

### Look and learning
- **Quiet garden:** a calm, nature-coloured look in light and dark, with Lora and Nunito Sans bundled in the app.
- **A growing plant:** on Home it shows whether the month’s spending keeps pace with the days; on Goals and a child’s Jars it grows with the savings and blooms when the goal is full.
- **Short notes, never questions:** a weekly money note on Home, *Good to know* for children, what a category has left after saving an expense, and *What changed* on Review, Month. The general notes live in `app/src/lib/learning.ts`.

### Family and accounts
- **Add from Apple Pay (ROADMAP #53):** a link in an iPhone Shortcuts automation opens Add expense with the amount and shop filled in (never saved by the link; unclear amounts are refused; possible-duplicate warning). Set up from Settings, Configuration (parents).
- Family login (email or username), "Continue with Google" as an extra way in (set up on the live project, see ROADMAP #51), parent and child roles, forgiving invite codes.
- Forgot-password by email. A menu on your name: My profile, Family settings, Configuration (tags and rules, parents only).
- **Your data:** download your expenses (parents: the family's), and parents also categories with budgets and bills, as CSV files.

### Adding and fixing expenses
- Euro entry in the order Amount, Note, Date, Category, Subcategory, Tags.
- Tap any expense to fix or delete it; changes are marked "edited by". Older months can be browsed and corrected.
- **Receipt photos:** shrunk on the phone, kept in a private bucket that follows the expense's permissions.
- **Move to another month:** one expense, several at once (Select, Move to month, with Undo), or a whole bank import. The day is kept, a shorter month uses its last day, nothing goes past today.

### Importing from the bank
- **AI help (off until a parent turns it on, Settings, Family):** on the import review and in Tidy up Other, a “Suggest with AI” button reads only the rows nothing else could place (description, amount and date, never names or photos) and proposes a category. Sure suggestions start accepted, the rest wait for a click; nothing is saved until you import or press Move. It runs in a Supabase edge function (`supabase/functions/suggest-categories`) with a daily limit per family; it needs the `GEMINI_API_KEY` secret (Google Gemini; optional `GEMINI_MODEL`).
- **CSV import** (Plan, Import): columns, date format and signs are detected, likely duplicates are unticked, every import can be undone, yearly fees can be marked so they stay out of monthly spending. On wide screens it is a table.

### Organising: categories, tags, bills
- **Categories:** add, rename, archive; a monthly budget each.
- **Subcategories:** an exclusive detail inside a category (Electricity or Internet under Home & bills), optional on every expense, bill and rule, with their own budgets that never add up to more than the category's. Parents can make one on the spot.
- **Tags:** up to 5 per expense (trips, projects), a default tag on a bill or a whole import; bulk tag or untag from Home.
- **Automatic categories:** suggestions from your own history, family rules and a European starter list; "Remember this choice"; Tidy up *Other* with undo (every expense in Other is listed; pick the category and subcategory yourself, skip one for now, skip a shop for good on this device, or make a rule from the ⋯ menu); a new rule can be applied to earlier expenses (review, tick, apply, undo).
- **Bills** (Plan): insurance and similar, with due dates, mark paid, monthly set-aside and reminders. Monthly bills count as normal spending; yearly ones are kept apart. Changing a bill from monthly to yearly warns first and removes its recorded payments; deleting a bill keeps or deletes its payments (your choice).

### Home
- A month picker (the month name opens a grid of months with their totals), what is left to spend with days left and a daily figure, then the categories, tightest first (one list on a phone, tiles on wide screens). Tap one for budget left, comparison with last month, tags and its expenses.
- **Search:** a magnifier next to the list title grows into a box. Type words from the note, or amounts: `12.50`, `>20`, `<5`, `10-50`.
- On screens 900 px and wider: a top band (left to spend, this month against last, a pie of where it went), tiles four across, and Bills coming up, Recent and Get started in a side column.
- Settings on screens 900 px and wider: a side menu (My profile, Family, Configuration, each with a line about it) and the cards in two columns. A phone keeps the three tabs.

### Review (parents)
- One period button opens a grid of months or the whole year; arrows step.
- **Month:** pie, bars or flow chart, budget hints, a comparison with last month, a Spending by day chart. **Year:** the same charts plus goals; the Everyday and Yearly bills tiles switch what the charts show.
- Click a slice, segment, bar or flow node to open that category (and its subcategories).
- **Tag filter:** several tags show only expenses that have all of them. **Search** (the same box as on Home) filters the month by note or amount.
- Search all months: the magnifier in the header, results grouped by month, yearly bills left out unless asked for.

### Plan (parents)
- Budgets and Bills (side by side on wide screens), a Year tab (a suggested plan for next year from this year's figures: yearly fees and bills grouped by category, everyday budgets, every line changeable, a month-by-month chart, and one button to use it), Import, Rules.

### Kids' money and goals
- Spend, Save and Give jars, a weekly allowance, purchase requests a parent approves, an optional parent match on savings.
- Shared family savings goals with a time-to-goal estimate and a "what if" slider; kids' badges and saving streaks.

### Getting started and quality
- A Get started checklist and tab-bar badges (waiting requests, bills due, unseen answers).
- 18 success-number queries and first-party usage counts (which screen was opened, never amounts or names).
- Phones and narrow windows keep the single-column layout.

## What comes next

| Order | Item | Needs |
|---|---|---|
| 1 | Reliable sign-up and reset emails | A domain and an email provider (you) |
| 2 | Weekly summary and reminder emails | #1 above |
| 3 | Backups, two Supabase dashboard settings | A few clicks in Supabase (you) |
| 4 | Help for kids without an email address, change email and leave or delete a family | Decisions on approach |
| 5 | Live updates, error reporting, budgets suggested from history, automatic monthly fees, search in Review Year | Nothing blocking |
| Later | Receipt reading, other languages (Vietnamese), offline entry, income tracking, privacy policy before opening to others | Decisions |

## Run it
1. Create a free project at supabase.com and run `supabase/schema.sql` in the SQL editor.
   Upgrading an existing project? Run the files in `supabase/migrations/` you haven't applied yet, in order.
2. `cd app && cp .env.example .env` and fill in the project URL and anon key.
3. `npm install && npm run dev`

## Tests
- Unit: `npm test` (in `app/`). Type check: `npx tsc -b`.
- Database: `supabase/tests/run-all.sh` against a scratch Postgres (never your real project); see `supabase/tests/README.md`.
- Browser: `app/e2e/run-all.sh` drives the real app in Chromium against a stubbed backend; see `app/e2e/README.md`.
- All three run on every push through `.github/workflows/tests.yml`.
