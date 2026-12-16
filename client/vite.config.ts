import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// A short id that proves WHICH commit a deployed bundle was built from (Render sets RENDER_GIT_COMMIT).
// It is shown in the admin sidebar footer and written to /version.json, so "is production on the new build?"
// can be answered without guessing about caches.
const buildId =
  (process.env.RENDER_GIT_COMMIT || process.env.BUILD_SHA || process.env.GITHUB_SHA || '').slice(0, 7) ||
  'local-' + new Date().toISOString().slice(0, 16).replace(/\D/g, '')

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'nrx-version-json',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({
            build: buildId,
            builtAt: new Date().toISOString(),
            features: ['certificate-menu', 'company-logos', 'projects', 'signatories', 'bulk-generate'],
          }),
        })
      },
    },
  ],
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  optimizeDeps: {
    include: ['recharts', 'react-icons/fa'],
  },
})
