import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The Vercel Sentry integration provides SENTRY_DSN; Vite only exposes VITE_* to the browser,
// so fall back to it here. A DSN is a public client key, safe to ship in the bundle.
const sentryDsn = process.env.VITE_SENTRY_DSN ?? process.env.SENTRY_DSN

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7)),
    ...(sentryDsn ? { 'import.meta.env.VITE_SENTRY_DSN': JSON.stringify(sentryDsn) } : {}),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'FamilyFinance',
        short_name: 'FamilyFin',
        description: 'Shared family expenses and savings',
        theme_color: '#2f5d3a',
        background_color: '#f4f6f0',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
})
