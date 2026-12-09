import { useNavigate } from 'react-router-dom'

const Sprout = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 21v-8c0-2 1-3 2-4" /><path d="M14 9c1-3 4-4 7-3-.4 3-3 5-7 5" /><path d="M12 15c0-2-2-3-5-2 .2 2 2 3.4 5 3" />
  </svg>
)

/** One screen broke: the navigation stays, so a family can leave without reloading. */
export function ScreenFallback({ reference, screen, reset }: { reference: string; screen: string; reset: () => void }) {
  const navigate = useNavigate()
  return (
    <section className="card errfb" role="alert">
      <Sprout size={72} />
      <h1>This screen hit a problem</h1>
      <p>What you saved is still there. Try again, and if it keeps happening, go back Home.</p>
      <div className="errfb-actions">
        <button className="primary" onClick={reset}>Try again</button>
        <button onClick={() => { reset(); navigate('/') }}>Go to Home</button>
      </div>
      <p className="muted small">We have been told about it. Names and amounts are never sent.</p>
      <details><summary className="muted small">Details for support</summary><code>Reference {reference} · {screen}</code></details>
    </section>
  )
}

/** Everything broke before a screen could show: no navigation, one way forward. */
export function AppFallback({ reference }: { reference: string }) {
  return (
    <main className="errfb errfb-app" role="alert">
      <strong className="errfb-brand">FamilyFinance</strong>
      <Sprout size={88} />
      <h1>We could not open the app</h1>
      <p>Reloading usually fixes it. Your family's data is safe.</p>
      <div className="errfb-actions"><button className="primary" onClick={() => window.location.reload()}>Reload the app</button></div>
      <p className="muted small">We have been told about it. Still stuck after a reload? Close the app and open it again.</p>
      <code>Reference {reference}</code>
    </main>
  )
}
