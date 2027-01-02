import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { buildMarker } from './scripts/vite/buildMarker.mjs'
import { mediapipeNoLog } from './scripts/vite/mediapipeNoLog.mjs'
import { minifyStaticUiCss } from './scripts/vite/minifyStaticUiCss.mjs'

// https://vitejs.dev/config/
export default defineConfig({
  // Workers branch builds are static demos. Never bake a production backend
  // override into preview JS, even when the dashboard shares build variables.
  define: process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== 'main'
    ? { 'import.meta.env.VITE_API_URL': '""', 'import.meta.env.VITE_STATIC_BODY_PREVIEW': 'true' }
    : {},
  server: {
    allowedHosts: true,
    proxy: {
      // The broad versioned API prefix also matches /api/visual-consult.
      '/api/visual-consult/': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/api/v': {
        target: 'http://127.0.0.1:4040',
        changeOrigin: true,
      },
      '/body-exposure-cockpit': {
        target: 'http://127.0.0.1:4040',
        changeOrigin: true,
        rewrite: () => '/body-exposure',
      },
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:8787',
        ws: true,
      },
    },
  },
  preview: {
    allowedHosts: true,
    proxy: {
      // The broad versioned API prefix also matches /api/visual-consult.
      '/api/visual-consult/': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/api/v': {
        target: 'http://127.0.0.1:4040',
        changeOrigin: true,
      },
      '/body-exposure-cockpit': {
        target: 'http://127.0.0.1:4040',
        changeOrigin: true,
        rewrite: () => '/body-exposure',
      },
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:8787',
        ws: true,
      },
    },
  },
  // Relative base so the build works under any path (e.g. GitHub Pages subfolder).
  base: './',
  plugins: [mediapipeNoLog(), react(), tailwindcss(), buildMarker(), minifyStaticUiCss()],
  build: {
    // Preserve the Vite 5 browser baseline when upgrading the build tool.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    rollupOptions: {
      // Dua halaman: aplikasi utama dan Klinik Lapangan offline (Project Nusantara, /nusantara/),
      // yang punya service worker sendiri dan tidak memuat shell aplikasi utama.
      input: {
        // Kunci 'index' menjaga nama bundel utama (assets/index-*.js/css) yang dirujuk skrip QA dan CI.
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        nusantara: fileURLToPath(new URL('./nusantara/index.html', import.meta.url)),
      },
      output: {
        // Home's lazy CSS must keep a stable URL across deployments; old tabs
        // must not request deleted Home-<hash>.css. Other assets remain hashed.
        assetFileNames: (asset) => asset.name === 'Home.css' ? 'assets/Home.css' : 'assets/[name]-[hash][extname]',
        // Split rarely-changing vendor code into its own chunk so returning
        // visitors re-download only app code on each deploy (better caching).
        manualChunks: {
          // useModalFocus is shared by the search, bell, dock and widget chunks the signed-in shell always loads. On its own
          // it would be one more request on every page (perf-audit counts them); here it rides along with React.
          'react-vendor': ['react', 'react-dom', 'react-router-dom', fileURLToPath(new URL('./src/shared/hooks/useModalFocus.ts', import.meta.url))],
        },
      },
    },
  },
})
