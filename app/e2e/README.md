# Browser tests

These scripts open the real app in Chromium and click through it like a person would.
Nothing is sent to the real database: the network is **stubbed**, so a run needs no internet and touches no real data.

```mermaid
flowchart LR
    T["📜 Test script<br/>(e2e/*.cjs)"] -->|clicks, types| B["🌐 Chromium"]
    B -->|loads| A["⚛️ The app<br/>(dev server, port 5173)"]
    A -->|asks for data| S["🎭 Stub<br/>pretends to be Supabase"]
    S -->|made-up family, expenses, bills| A
    T -.->|reads what was sent and what is on screen| S
    T -->|PASS / FAIL lines| R["✅ Result"]
```

Each check does one of two things:

| It looks at | Example |
|---|---|
| **What is on screen** | "the pie has 5 slices", "the button says *Import 35 expenses*" |
| **What was sent to the database** | "saving sends the new category and amount, and nothing else" |

**About 1,158 checks in 35 scripts.** Each script prints `PASS:` or `FAIL:` per check and exits with an error if any failed.

---

## Run them

```bash
# once: Playwright (the cloud session has it; elsewhere: npm i -g playwright && npx playwright install chromium) and Pillow (pip install Pillow)

# everything: starts the dev server if needed, runs every script, retries a script once if it times out
app/e2e/run-all.sh /tmp/ff-e2e

# one script: start `npm run dev -- --port 5173` in app/, then
NODE_PATH=$(npm root -g) node app/e2e/tags.cjs /tmp/ff-e2e
```

* The result of `run-all.sh` is one line per script: `ok   tags (34 checks)` or `FAIL tags` with the first failing lines.
* Screenshots are saved in `/tmp/ff-e2e/ui/` (the folder you passed, then `ui/`).
* GitHub runs the same thing on every push: `.github/workflows/tests.yml`.
* The stub answers for the project in `app/.env` but never contacts it.

---

## What is covered

The number is how many checks the script has.

### 🧾 Expenses and importing

| Script | Checks | What it covers |
|---|---:|---|
| `edit-expenses` | 24 | Adding and editing an expense, fixing a mistake |
| `receipts-import` | 59 | Receipt photos, CSV import, the import review |
| `classify` | 30 | Automatic category suggestions on the form and in the import |
| `rules` | 45 | The family's rules: Plan → Rules, "Remember this choice", used by the import |
| `apply-rule` | 21 | Applying a new rule to earlier expenses (review, tick, apply, undo) |
| `ui-fixes` | 18 | Dialogs (label, focus, Tab, Escape), load failures with Try again, page titles, named Getting started links, line icons in the menu |
| `tidy` | 43 | Tidy up *Other*: preview, move, undo, pick category/subcategory, skip, make a rule |
| `move-month` | 21 | Moving expenses to another month |
| `move-month-import` | 7 | The same, from the import |
| `annual-fee` | 34 | Marking annual fees: import review, form, totals |
| `monthly-fees` | 21 | Monthly fees counted as everyday spending |
| `tags` | 34 | Tags on expenses |
| `home-tags` | 39 | The tag filter on Home and bulk tagging |
| `subcategories` | 55 | Plan budgets with the cap, the picker on Add and Edit, Month, Year and Flow |
| `subcategories-import` | 12 | Subcategories in the import |

### 📅 Plan and bills

| Script | Checks | What it covers |
|---|---:|---|
| `plan-upcoming-bills` | 30 | Upcoming bills highlighted in Plan |
| `delete-bill` | 15 | Deleting a bill |
| `bill-to-yearly` | 13 | Changing a bill from monthly to yearly: the warning, *Keep it monthly*, no warning when nothing is recorded |

### 📊 Review and Home

| Script | Checks | What it covers |
|---|---:|---|
| `review` | 126 | Month (pie, bars, flow, budget hints), Year (goals), the wide two-column layout, the period picker |
| `review-click` | 29 | Clicking a chart opens that category; the bar per category; Spending by day |
| `ai-help` | 39 | AI help: off by default, what is sent, sure ones accepted, Accept all, failures, Tidy up Other, the Settings switch |
| `search` | 43 | Search by note or amount: Home box, the all-months page, Review Month, phone and child |
| `category-details` | 46 | The category preview on Home and the category detail page |
| `getting-started-badges` | 50 | The getting-started checklist and the tab badges |
| `garden` | 16 | The growing plant, the notes (none asks a question), left after saving, What changed, a child’s garden, the tabs fitting a phone |
| `wide-screen` | 45 | Wide layouts at 1280 px (Home with the pie and the side column, Plan side by side, Year tab, import table) and the phone layouts at 390 px |
| `error-report` | 19 | A screen that cannot be drawn shows the calm message with the tab bar kept, Try again, leaving by a tab, the last-resort screen when the frame breaks, and what is sent to Sentry (stubbed): once, with the screen and reference, nothing personal. Needs the dev server started with `VITE_SENTRY_DSN` (run-all.sh does) |
| `next-year` | 43 | Plan → Year: the suggested plan for next year (fees grouped by category, budgets and why), changing and leaving out lines, +3%, the draft, the confirmation and what is written, the phone sheets, empty and failed loads |
| `wide-jars-goals` | 32 | Wide Jars (parent and child) and the Goals hero layout at 1280 px, and the unchanged phone layouts |

### 👪 Account and data

| Script | Checks | What it covers |
|---|---:|---|
| `account-settings` | 74 | The account menu, profile, family settings, forgot-password |
| `join-family` | 15 | Joining a family |
| `settings-wide` | 7 | Settings on wide screens: the side menu with a line per section, two columns of cards, unchanged on a phone |
| `apple-pay` | 25 | Apple Pay quick-add: the link fills the form, unclear amounts, duplicate warning, signed-out carry-over, Settings card |
| `google-signin` | 11 | The "Continue with Google" button: where it sits, which screens, where it sends the browser |
| `export-data` | 15 | CSV export: downloads, paging, formula-safe cells, a child's limits |

`etshim.cjs` is not a test: it is a helper the scripts share (it fakes the way expenses carry their tags).

---

## How a script is built

Every script starts the same way:

1. **Open a page** with a made-up logged-in user (a parent, sometimes a child).
2. **Feed the stub** the data for the case: categories, expenses, bills, tags.
3. **Click and look.** `ok(condition, 'what should be true')` records a PASS or FAIL.
4. **Check the log.** The stub keeps a list of every request, so a script can say "nothing was written" or "exactly one insert, with these values".

Things to know when writing one:

* The stub **ignores many query filters**, so a test that needs a screen to be empty should give it no data at all (`expenses: []`) instead of relying on a filter.
* The dev server stops between sessions: restart it with `npm run dev -- --port 5173` if a script cannot reach `localhost:5173`.
* Keep scripts independent: each one opens its own browser and does not rely on another having run.
