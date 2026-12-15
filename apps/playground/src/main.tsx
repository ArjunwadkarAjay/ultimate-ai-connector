import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { handleSignInCallback } from '@ultimate-ai-connector/sdk'
import './index.css'
import App from './App.tsx'
import { PrefsProvider } from './prefs'
import { installBenchApi } from './bench'

// This page is also the sign-in callback: in the popup, hand the answer back and close.
if (!handleSignInCallback()) {
  installBenchApi()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <PrefsProvider>
        <App />
      </PrefsProvider>
    </StrictMode>,
  )
}
