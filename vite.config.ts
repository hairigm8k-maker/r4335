import { defineConfig, type Plugin } from 'vite'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import worker, { type Env } from './worker/index.ts'

// Use the same handler and local D1 storage for the Vite editor and the built preview.
function formsServer(): Plugin {
  const configure: NonNullable<Plugin['configureServer']> = (server) => {
    let local: ReturnType<typeof start> | undefined
    async function start() {
      const { getPlatformProxy } = await import('wrangler')
      const runtime = await getPlatformProxy<Env>()
      const file = '.wrangler/state/forms-local.key'
      mkdirSync('.wrangler/state', { recursive: true })
      if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 })
      const env = { ...runtime.env, FORMS_KEY: readFileSync(file, 'utf8') }
      server.httpServer?.once('close', () => runtime.dispose())
      return { env, ctx: runtime.ctx }
    }
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url || '/', 'http://' + req.headers.host)
      if (url.pathname === '/skydivingMY' || url.pathname === '/skydivingMY/')
        req.url = '/skydivingMY/index.html' + url.search
      if (url.pathname.startsWith('/forms')) res.setHeader('X-Frame-Options', 'DENY')
      if (/^\/forms(?:\/[a-z0-9-]{3,40})?\/?$/.test(url.pathname))
        req.url = '/forms/index.html' + url.search
      if (!url.pathname.startsWith('/api/forms') && url.pathname !== '/api/notify') return next()
      try {
        const { env, ctx } = await (local ??= start())
        const body = req.method === 'POST' ? Readable.toWeb(req) : undefined
        const request = new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half' })
        const reply = await worker.fetch(request, env, ctx)
        res.writeHead(reply.status, {
          ...Object.fromEntries(reply.headers),
          'set-cookie': reply.headers.getSetCookie(),
        })
        res.end(await reply.text())
      } catch {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({ error: 'Local database unavailable. Run npm run db:local and restart Vite.' }),
        )
      }
    })
  }
  return { name: 'forms-api', configureServer: configure, configurePreviewServer: configure }
}

export default defineConfig({
  plugins: [formsServer()],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.wrangler/**', '**/.dev.vars*'] },
  },
  build: { rolldownOptions: { input: ['index.html', 'forms/index.html', 'privacy/index.html', 'hh/admin/index.html', 'skydivingMY/index.html'] } },
})
