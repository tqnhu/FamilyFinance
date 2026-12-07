/** Shown when something could not be loaded, so a failed request never looks like "nothing here". */
export default function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <section className="card load-error" role="alert">
      <h2>Could not load {what}</h2>
      <p className="muted">What you saved is safe. We could not reach the server. Check your connection and try again.</p>
      <button className="primary" onClick={onRetry}>Try again</button>
    </section>
  )
}
