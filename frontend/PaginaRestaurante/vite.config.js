import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Prepara el dist para GitHub Pages (SPA fallback + .nojekyll). */
function githubPagesExtras() {
  return {
    name: 'github-pages-extras',
    closeBundle() {
      const dist = resolve(__dirname, 'dist')
      const index = resolve(dist, 'index.html')
      if (existsSync(index)) {
        copyFileSync(index, resolve(dist, '404.html'))
      }
      writeFileSync(resolve(dist, '.nojekyll'), '')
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
    plugins: [react(), githubPagesExtras()],
    server: {
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  }
})
