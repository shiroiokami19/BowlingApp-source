import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const read = (f) => {
  try { return JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')) } catch { return {} }
}
const pkg = read('./package.json')
const upd = read('./update.json')
// Numéro de build = date de compilation : la version la plus récente gagne toujours
const BUILD = Number(process.env.BUILD_TS) || Date.now()

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'build-meta',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ build: BUILD, version: pkg.version }) })
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: BUILD,
    __UPDATE_BASE__: JSON.stringify(upd.base || ''),
  },
})
