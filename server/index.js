import http from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleApi } from './api.js'

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' }
const PORT = Number(process.env.PORT) || 4173

http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'")
  try {
    if (await handleApi(req, res)) return
    let file = path.join(DIST, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)))
    if (!file.startsWith(DIST)) { res.statusCode = 403; return res.end() }
    const s = await stat(file).catch(() => null)
    if (!s?.isFile()) file = path.join(DIST, 'index.html')
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream')
    res.setHeader('cache-control', file.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    createReadStream(file).on('error', () => { res.statusCode = 500; res.end('Run "npm run build" first.') }).pipe(res)
  } catch { res.statusCode = 400; res.end() }
}).listen(PORT, () => console.log(`Boring Twin is running at http://localhost:${PORT}`))
