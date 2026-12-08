import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CUSTOM_DOMAIN = 'ikigaisushi.com.mx'

/** Prepara el dist para GitHub Pages (SPA fallback + dominio + .nojekyll). */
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
      writeFileSync(resolve(dist, 'CNAME'), `${CUSTOM_DOMAIN}\n`)
    },
  }
}

// Landing estática para dominio propio / GitHub Pages (sin backend).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isProd = mode === 'production'
  // Con dominio custom (ikigaisushi.com.mx) la base es `/`.
  const publicBase = isProd ? (env.VITE_PUBLIC_BASE || '/') : '/'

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
