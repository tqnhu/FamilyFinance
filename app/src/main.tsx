import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lora/500.css'
import '@fontsource/lora/600.css'
import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary'
import { AppFallback } from './components/ErrorFallback'
import { startErrorReporting } from './lib/errorReport'

startErrorReporting()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary screen={() => 'App'} fallback={({ reference }) => <AppFallback reference={reference} />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
