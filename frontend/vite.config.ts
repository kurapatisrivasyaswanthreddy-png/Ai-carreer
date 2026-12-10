/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Read VITE_* variables from the repository-level .env so frontend and backend share one file.
  // Only variables prefixed with VITE_ are exposed to browser code.
  envDir: '..',
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin API: the browser calls /api and Vite forwards it, so one public tunnel URL serves the whole app.
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // Allow the public tunnel hostnames (localhost.run) in addition to localhost.
    allowedHosts: ['.lhr.life', '.localhost.run'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
