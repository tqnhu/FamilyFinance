Dr. Unslopovich's diagnosis
Verdict: The money screens are honest and quick, but the dialogs ignore the keyboard, dark mode loses its links, and a failed load can pass for an empty list.
Stack: React 19 + Vite PWA, Supabase; phone-first web app (also used on desktop)
Reviewed: Home, Add expense, Review (Month, Year), Plan. Top tasks assumed from the product: add an expense in a few taps; see what is left to spend; review a month or year (parents). Run in Chromium against a stubbed backend at 375, 768, 1280, 1920 wide, light and dark (dark at 375 and 1280), with the detector and the DOM probe. No chart exists yet.
Score: 15/24 Admitted  Task path 3 · Truth 2 · Native fit 2 · States ~3 · Access 2 · Specificity 3
Performance: Not profiled. Static leads: one 720 KB script for the whole app (precache 733 KiB), no route-level loading.

Critical
- app/src/lib/subcategories.ts:13, lib/tags.ts:17, lib/useHistory.ts:17, lib/rules.ts:14 (code only, not triggered): the read hooks store `data ?? []` and ignore the error, so a failed request looks like "no subcategories / no tags / no history". A parent could then create a duplicate tag or conclude a rule is missing. -> keep an `error` in each hook and show "Could not load, try again" in the picker or list instead of an empty one.

Noticeable
- app/src/components/Sheet.tsx:6-7 and pages/AddExpense.tsx:196: the Add expense form and every sheet are a click-to-close `div`. Verified in the browser: no `role="dialog"`, no `aria-modal`, and Escape does not close it. Tab order and focus return were not tested. -> a shared dialog (`<dialog>` with `showModal()`, or role/aria-modal, Escape, focus trap, focus back to the opener).
- app/src/index.css (`--brand` #0f766e used as text): on the dark surfaces it measures 2.99:1 (probe: 18 failing items on Plan, 6 on Review): links, the active tab label, "＋ Add subcategory", "See all expenses in…". -> a lighter `--brand-text` for dark mode (at least 4.5:1) and use it for text, keep #0f766e for fills.
- app/src/components/GettingStarted.tsx: two links are just "Go" (probe: duplicate names "A:Go x2"), out of context to a screen reader. -> "Go to Settings, Family" and "Go to Plan, Bills".
- app/src/App.tsx:56-60: at 1920 wide the content is a ~530 px column, but the tab bar spans the whole window with its five icons far apart and the add button sits at the far right edge, away from the content (home-1920l). Review widens to 1120 px on the same screen size. -> cap the tab bar and the add button to the content column, or widen every screen the same way.
- 18 native `confirm()` / `alert()` calls (for example pages/Plan.tsx delete and archive, components/ExpenseList.tsx): blocking, unstyled, and impossible to test or undo from. -> the in-app confirmation used by "Delete this bill".
- No `<h1>` on Home, Review or Plan (probe: h1 = 0). -> one h1 per screen (the title that is now an h2 or plain text).
- app/src/components/GettingStarted.tsx on Home: for a new family the first screen is the "Get started" checklist; "Left to spend" is below the fold at 375x812. It can be hidden, which is right once learned. -> keep it, but collapse it to one line once the first expense is added.

Minor
- app/src/index.css:118,272: the hidden hover previews (`.cat-pop`, 240 px) still take layout space and widen Home by 59 px at 375 wide on a non-touch screen (probe: page overflow 59). Phones are protected by `@media (hover: none)`. -> `visibility:hidden` previews inside the last column should open to the left (`right:0`).
- Muted text #667873 on #f6f8f7 is 4.38:1 (just under 4.5): "Tightest first.", the "▾". -> darken `--muted` slightly.
- components/DueSoon.tsx:22: "Open yearly bills →" is a 124x16 px link. -> give it a 44 px tall tap area.
- 3 "Something went wrong. Please try again." messages (lib/join.ts:17, lib/profile.ts:29,37): no cause. -> say what failed (the code already knows the status) and what to do.

Ask first
- app/src/App.tsx:56-60 and about 30 other places: emoji stand in for the tab bar icons (🏠 🫙 🎯 📊 📋). They look different on every OS, and the tab bar is the one place they carry navigation. Category and goal emoji are the family's own data and are fine. -> a small set of drawn icons for the tab bar only. This changes the look of the navigation, so it is your call.

Worth keeping
- "Left to spend" with days left and a daily figure; it answers the one question people open the app with.
- Add expense in a few taps, with the suggested category and a "Remember this choice" prompt; plain, specific copy ("Tap + and add something you bought today. It takes three taps.").
- Real controls everywhere (the detector's 5 clickable-div hits are two backdrops and two rows that already have role, tabindex and Enter/Space handling), labels on every control (probe: 0 unnamed), no meaning by color alone, 0 clipped text, no horizontal scroll on Review and Plan at 375.
- The numbers are real: totals, budgets and bill figures come from the data, and monthly, yearly and annual-fee money is kept apart on purpose and says so.
- Reduced-motion and dark mode exist; tests cover the money paths.

Not checked
- 200% zoom, the largest text size, and a screen reader.
- Keyboard Tab trap inside dialogs, and what the touch hover rule does on a real phone.
- Jars, Goals, Settings, Login and the child's views; the Year and Flow screens at every width.
- Lighthouse and real performance (not profiled); only the stubbed backend was used, so load times and failed-request states were not seen.
- The detector skips tests, build output and files over 1,000,000 characters. Its 30 emoji-icon hits were triaged by hand (category and goal emoji are data).
