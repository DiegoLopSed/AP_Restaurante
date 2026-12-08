import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

/** Copia index.html → 404.html para SPA en GitHub Pages. */
function spaFallback() {
  return {
    name: 'spa-github-pages-fallback',
    closeBundle() {
      const dist = resolve(__dirname, 'dist')
      const index = resolve(dist, 'index.html')
      const notFound = resolve(dist, '404.html')
      if (existsSync(index)) {
        copyFileSync(index, notFound)
      }
    },
  }
}

// Landing estática para GitHub Pages (sin backend).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isProd = mode === 'production'
  // Repo: DiegoLopSed/AP_Restaurante → https://diegolopsed.github.io/AP_Restaurante/
  const publicBase = isProd ? (env.VITE_PUBLIC_BASE || '/AP_Restaurante/') : '/'

  return {
    base: publicBase,
    plugins: [react(), spaFallback()],
    server: {
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  }
})
