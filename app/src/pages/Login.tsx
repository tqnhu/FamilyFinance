import { useState, type FormEvent } from 'react'
import { euro } from '../lib/money'
import { peekQuickAdd, quickAddAddress, stashQuickAdd } from '../lib/quickAdd'
import { supabase } from '../lib/supabase'
import { PASSWORD_MIN, RESET_SENT, RESET_WAIT, isRateLimit } from '../lib/profile'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [busy, setBusy] = useState(false)
  const [login, setLogin] = useState('') // email or username (sign-in); email only (sign-up)
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)
  // An Apple Pay link opened while signed out: keep its values for 30 minutes (the sign-in may leave the page) and say so.
  const [quick] = useState(() => { const where = quickAddAddress(window.location); stashQuickAdd(where); return peekQuickAdd(where) })

  async function google() {
    setMsg('')
    setBusy(true)
    // A full-page trip to Google and back; Supabase then finds the session in the address on return.
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    if (error) { setBusy(false); setMsg('Google sign-in did not start. Try again, or use your email.') }
  }

  async function sendReset(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    let email = login.trim()
    if (!email) return setMsg('Please type your email or username.')
    setBusy(true)
    if (!email.includes('@')) {
      const { data: found } = await supabase.rpc('email_for_username', { u: email })
      email = found ?? '' // an unknown username gets the same answer as a known one
    }
    if (email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
      if (error) {
        setBusy(false)
        return setMsg(isRateLimit(error) ? RESET_WAIT : 'The email could not be sent. Please try again in a moment.')
      }
    }
    setBusy(false)
    setSent(true)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    let email = login.trim()
    if (mode === 'in' && !email.includes('@')) {
      // Username: look up the account's email. Unknown usernames get the same
      // message as a wrong password, so the form does not reveal which exist.
      const { data: found } = await supabase.rpc('email_for_username', { u: email })
      if (!found) return setMsg('Wrong username or password.')
      email = found
    }
    const { error, data } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    if (error) setMsg(mode === 'in' && !login.includes('@') ? 'Wrong username or password.' : error.message)
    else if (mode === 'up' && !data.session) setMsg('Check your email to confirm your account, then sign in.')
  }

  function go(next: 'in' | 'up' | 'forgot') { setMode(next); setMsg(''); setSent(false) }

  if (mode === 'forgot') {
    return (
      <main className="card narrow">
        <h1>Forgot your password?</h1>
        {sent ? (
          <>
            <p role="status">{RESET_SENT}</p>
            <button className="primary" onClick={() => go('in')}>Back to sign in</button>
          </>
        ) : (
          <>
            <p className="muted">Type your email or username and we will send you a link to choose a new password.</p>
            <form onSubmit={sendReset}>
              <label>Email or username
                <input type="text" required autoCapitalize="none" autoCorrect="off" autoComplete="username" value={login} onChange={e => setLogin(e.target.value)} />
              </label>
              <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
            </form>
            {msg && <p className="error" role="alert">{msg}</p>}
            <button className="link" onClick={() => go('in')}>Back to sign in</button>
          </>
        )}
      </main>
    )
  }

  return (
    <main className="card narrow">
      <h1><img src="/icon.svg" alt="" className="brand-mark" /> FamilyFinance</h1>
      <p className="muted">Track spending and save together.</p>
      {quick && <p className="status small" role="status">{quick.amount
        ? `Sign in to add ${euro(Math.round(Number(quick.amount) * 100))} from Apple Pay. We carry on to the form afterwards.`
        : 'Sign in to add your Apple Pay payment. We carry on to the form afterwards.'}</p>}
      <form onSubmit={submit}>
        <label>{mode === 'in' ? 'Email or username' : 'Email'}
          <input type={mode === 'in' ? 'text' : 'email'} required autoCapitalize="none" autoCorrect="off" autoComplete={mode === 'in' ? 'username' : 'email'}
            value={login} onChange={e => setLogin(e.target.value)} />
        </label>
        <label>Password
          <input type="password" required minLength={mode === 'up' ? PASSWORD_MIN : undefined} autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {mode === 'up' && <p className="muted small">At least {PASSWORD_MIN} characters.</p>}
        <button className="primary">{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      {msg && <p className="error" role="alert">{msg}</p>}
      <div className="or" aria-hidden="true"><span>or</span></div>
      <button type="button" className="google" disabled={busy} onClick={() => void google()}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
        Continue with Google
      </button>
      {mode === 'in' && <button className="link" onClick={() => go('forgot')}>Forgot your password?</button>}
      <button className="link" onClick={() => go(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
    </main>
  )
}
