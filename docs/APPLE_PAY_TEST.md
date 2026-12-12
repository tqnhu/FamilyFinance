# Testing Apple Pay quick-add on an iPhone (ROADMAP #53)

About 10 minutes. It answers the three open points: (1) does the link open the home-screen app or Safari, (2) what do Apple's Wallet automation values look like, (3) does it run by itself or ask for a tap.

Your link is in the app: Settings, Configuration, "Add from Apple Pay", "Copy the link". It looks like
`https://<your-app>/#add=1&amount=[Amount]&note=[Merchant]`.

## Test 1: does the link open the app or Safari? (no payment needed)

1. Open **Shortcuts**, tap **+**, add the action **Open URLs**.
2. Paste a fixed test link: `https://<your-app>/#add=1&amount=12,50&note=Test%20shop`
3. Tap the play button.

| You see | Meaning |
|---|---|
| FamilyFinance (home-screen app) opens on Add expense, 12.50, "Test shop" | Best case. Go to test 2. |
| Safari opens the form, already signed in | Works. Note it. |
| Safari asks you to sign in, then shows the form | Works, but sign-in is separate from the app. Tell me: I can look at alternatives. |
| Nothing is filled in, the form is empty | Tell me what the screen says. |

Also check: nothing is saved until you tap Save, and the address bar (if Safari) no longer shows `#add=1…` after the form opens.

## Test 2: the real automation

1. Shortcuts, **Automation**, **+**, **Transaction**.
2. Choose your card, tick **Apple Pay**, set **Run Immediately** if offered.
3. Add **Open URLs**. Paste your link, then replace `[Amount]` and `[Merchant]` with the Amount and Merchant variables (tap the word, pick them from the list).
4. Make a small real Apple Pay payment (or wait for the next one).

Write down:
- Did it open on its own, or did you get a notification to tap first?
- Is the **amount** right? Wrong, empty or "could not read"? Say what you see (for example `12,50 €`, `€12.50`, `1,000`).
- Is the **shop name** right, or empty?
- Did it open the app or Safari?

## Test 3: safety checks (quick)

- Pay the same amount at the same shop twice: you should see "Possible duplicate" with "Save anyway" and "Go back".
- Sign out in the app, run the shortcut again: you should see "Sign in to add €… from Apple Pay", and after signing in the form opens once.

Send me the answers to the lists above and I will adjust the app (amount reading, wording, or the Safari case).
