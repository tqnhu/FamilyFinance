// The app shows its own confirm / notice dialogs (components/Confirm.tsx) instead of the browser's.
// This answers them the way the old `page.on('dialog', ...)` handlers answered the native ones, so scripts keep
// the same shape: `info = { type: 'confirm' | 'alert', msg }` where msg is the dialog's title and text.
// `decline(info)` returns true to press the safe button ("Keep it as it is") instead of the action.
module.exports = async function installDialogs(page, { onDialog = () => {}, decline = () => false } = {}) {
  await page.exposeFunction('__ffDialog', info => { onDialog(info); return Boolean(decline(info)) })
  await page.addInitScript(() => {
    const seen = new WeakSet()
    const handle = el => {
      if (seen.has(el)) return
      const actions = el.querySelector('.dialog-actions'); if (!actions) return
      seen.add(el)
      const btns = [...actions.querySelectorAll('button')]
      const type = btns.length > 1 ? 'confirm' : 'alert'
      const msg = [el.querySelector('h2')?.textContent ?? '', el.querySelector('p')?.textContent ?? ''].join(' ').trim()
      window.__ffDialog({ type, msg }).then(no => setTimeout(() => (type === 'confirm' ? btns[no ? 0 : 1] : btns[0]).click(), 0))
    }
    new MutationObserver(() => document.querySelectorAll('[role=dialog]').forEach(handle)).observe(document, { childList: true, subtree: true })
  })
}
