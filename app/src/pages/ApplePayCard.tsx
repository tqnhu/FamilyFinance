import { useState } from 'react'
import { quickAddLink } from '../lib/quickAdd'

/** Settings → Configuration: the link and the iPhone setup steps for the Apple Pay quick-add (ROADMAP #53). */

export default function ApplePayCard() {
  const link = quickAddLink(window.location.origin)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied('yes') } catch { setCopied('no') }
  }
  return (
    <section className="card">
      <h2>Add from Apple Pay</h2>
      <p className="muted small">After you pay with Apple Pay, your iPhone can open the Add expense form with the amount and shop already filled in. You choose the category and save. Nothing is saved without you.</p>
      <label>Your link
        <input readOnly value={link} onFocus={e => e.currentTarget.select()} />
      </label>
      <div className="saverow-actions">
        <button onClick={copy}>Copy the link</button>
        {copied === 'yes' && <span role="status" className="good small">Copied ✓</span>}
        {copied === 'no' && <span role="alert" className="error small">Could not copy. Select the link and copy it.</span>}
      </div>
      <h3>Set it up on your iPhone</h3>
      <ol className="small">
        <li>Open the Shortcuts app and go to <strong>Automation</strong>.</li>
        <li>Tap <strong>New Automation</strong> and choose <strong>Transaction</strong> (Wallet).</li>
        <li>Pick the cards you want, then choose <strong>Run Immediately</strong>.</li>
        <li>Add the action <strong>Open URLs</strong> and paste your link. Replace <code>[Amount]</code> and <code>[Merchant]</code> with the Amount and Merchant variables Shortcuts offers.</li>
        <li>Save it. Pay with Apple Pay and the form opens.</li>
      </ol>
      <h3>Good to know</h3>
      <ul className="small muted">
        <li>FamilyFinance is a web app, so it does not appear in Shortcuts' list of apps. That is expected: the <strong>Open URLs</strong> action with your link is how Shortcuts reaches it.</li>
        <li>The link may open in Safari instead of the home-screen app. If it asks you to sign in there, do so once.</li>
        <li>The link only fills in the form. It never saves an expense by itself.</li>
        <li>If the amount is unclear (for example 1,000), the form opens empty and asks you to type it.</li>
        <li>If you are signed out, you sign in first and then land on the form.</li>
        <li>The names of Apple's screens change a little between iOS versions.</li>
      </ul>
    </section>
  )
}
