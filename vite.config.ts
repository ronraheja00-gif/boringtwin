import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// @ts-ignore plain JS module shared with the production server
import { handleApi } from './server/api.js'

export default defineConfig({
  plugins: [react(), {
    name: 'api',
    configureServer(s) { s.middlewares.use((req, res, next) => { handleApi(req, res).then((done: boolean) => { if (!done) next() }) }) },
  }],
})
