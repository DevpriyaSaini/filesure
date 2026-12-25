import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths, so the build works on any host or sub-path (GitHub Pages, Netlify, Vercel).
  base: './',
  build: {
    // Keep the filings download a real file (byte-identical to the original), never an inlined data URI.
    assetsInlineLimit: (file) => (file.endsWith('.json') ? false : undefined),
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
