import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function stampServiceWorkerPlugin() {
  return {
    name: 'hackpulse-sw-version-stamp',
    apply: 'build',
    closeBundle() {
      const swPath = path.resolve(process.cwd(), 'dist/sw.js')
      if (!fs.existsSync(swPath)) return
      const hash = crypto
        .createHash('sha256')
        .update(`${Date.now()}-${Math.random()}`)
        .digest('hex')
        .slice(0, 12)
      const content = fs.readFileSync(swPath, 'utf8')
      fs.writeFileSync(
        swPath,
        content.replace('__HACKPULSE_CACHE_VERSION__', `v-${hash}`),
        'utf8'
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stampServiceWorkerPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
