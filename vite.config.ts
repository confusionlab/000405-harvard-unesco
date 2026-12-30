import { defineConfig } from 'vite'

export default defineConfig({
  // The library is fetched through the editor's API, never bundled.
  server: { watch: { ignored: ['**/library/**', '**/test-results/**'] } },
  build: { target: 'es2023', chunkSizeWarningLimit: 2000 },
})
