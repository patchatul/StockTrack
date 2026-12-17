import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content Security Policy for production builds: only this site's own scripts can run,
 * and the page can only talk to itself and Supabase. Not applied in dev because Vite's
 * hot reload needs inline scripts. Add the FastAPI backend's origin to connect-src in M3.
 */
const cspFor = (supabaseUrl: string, apiUrl: string) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseUrl} ${apiUrl} ${apiUrl.replace(/^http/, 'ws')}`.replace(/\s+/g, ' ').trim(),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

const cspPlugin = (supabaseUrl: string, apiUrl: string) => ({
  name: 'csp-meta',
  apply: 'build' as const,
  transformIndexHtml: (html: string) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${cspFor(supabaseUrl, apiUrl)}" />`),
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [
      react(),
      tailwindcss(),
      cspPlugin(env.VITE_SUPABASE_URL ?? '', env.VITE_API_URL ?? ''),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'StockTrack',
          short_name: 'StockTrack',
          description: 'Personal stock portfolio tracker',
          theme_color: '#050d06',
          background_color: '#050d06',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    test: { environment: 'node' },
  } as any
})
