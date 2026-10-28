import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin in dev so the session cookie stays first-party.
    proxy: { '/api': 'http://127.0.0.1:8788' },
  },
  test: {
    environment: 'node',
  },
})
