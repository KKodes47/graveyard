import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// frame-ancestors is ignored on a <meta> CSP. It has to be an HTTP header.
const frameHeaders = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
}

export default defineConfig({
  plugins: [react()],
  server: { headers: frameHeaders },
  preview: { headers: frameHeaders },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.js'],
    include: ['src/**/*.test.js', 'extension/lib/**/*.test.js', 'scripts/**/*.test.js'],
  },
})
