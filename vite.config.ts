import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

// Which copy of the app this build is: the real app (production), the test site (staging) or a preview.
// Vercel sets these while building; on a computer they are empty, which counts as "dev".
function channel(): 'production' | 'test' | 'preview' | 'dev' {
  if (process.env.VERCEL_ENV === 'production') return 'production'
  if (process.env.VERCEL_GIT_COMMIT_REF === 'staging') return 'test'
  if (process.env.VERCEL_ENV === 'preview') return 'preview'
  return 'dev'
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_CHANNEL__: JSON.stringify(channel()),
    __APP_COMMIT__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)),
  },
})
