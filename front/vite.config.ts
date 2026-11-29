import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { createAiMiddleware, rejectPublicSecrets } from './server/aiProxy'
import { createAuthMiddleware } from './server/localAuth'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  rejectPublicSecrets(env)
  const aiProxy: Plugin = {
    name: 'local-ai-proxy',
    configureServer(server) { server.middlewares.use(createAuthMiddleware(env)); server.middlewares.use(createAiMiddleware(env)) },
    configurePreviewServer(server) { server.middlewares.use(createAuthMiddleware(env)); server.middlewares.use(createAiMiddleware(env)) },
  }
  return {
  plugins: [react(), tailwindcss(), aiProxy],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://localhost:3747',
    },
  },
  preview: { host: '127.0.0.1' },
  }
})
