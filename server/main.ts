// The editor's server. It runs on the Mac Studio, listens only on this Mac and its
// tailnet address, serves the editor and writes the library into the code base.
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { stat } from 'node:fs/promises'
import { createServer as createVite } from 'vite'
import { Store, Conflict } from './store.ts'
import { tailnetHost, trustedAddress, trustedOrigin } from './security.ts'
import * as exportsApi from './exports.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.PORT ?? 63232)
const library = process.env.EDITOR_LIBRARY ?? join(root, 'library')
const store = new Store(library)
store.watch()

const send = (res: ServerResponse, code: number, body: unknown) => {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}
async function body(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw Object.assign(new Error('Request is too large'), { status: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
const clients = new Set<ServerResponse>()
store.subscribe((change) => {
  const line = `data: ${JSON.stringify(change)}\n\n`
  for (const res of clients) res.write(line)
})
setInterval(() => {
  for (const res of clients) res.write(': ping\n\n')
}, 20000).unref()

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const method = req.method ?? 'GET'
  if (method !== 'GET' && !trustedOrigin(req.headers.origin, req.headers.host))
    return send(res, 403, { error: 'Expected a request from the editor itself.' })
  const parts = url.pathname.split('/').filter(Boolean).slice(1)
  try {
    if (parts[0] === 'library' && method === 'GET') return send(res, 200, await store.all())
    if (parts[0] === 'status' && method === 'GET') {
      let nas = true
      try {
        await stat(exportsApi.PROJECT)
      } catch {
        nas = false
      }
      return send(res, 200, { nas, exports: exportsApi.EXPORTS, library, tailnet: tailnetHost() })
    }
    if (parts[0] === 'events' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      })
      res.write('retry: 1500\n\n')
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }
    if (parts[0] === 'doc') {
      const type = parts[1] as 'assets' | 'scenes' | 'engine'
      const id = type === 'engine' ? 'engine' : parts[2]
      if (!['assets', 'scenes', 'engine'].includes(type) || !id) return send(res, 404, { error: 'Unknown document' })
      if (method === 'GET') {
        const entry = await store.get(type, id)
        return entry ? send(res, 200, entry) : send(res, 404, { error: 'Not found' })
      }
      if (method === 'PUT') {
        if (!String(req.headers['content-type']).startsWith('application/json'))
          return send(res, 415, { error: 'Expected JSON' })
        const input = JSON.parse((await body(req, 8 * 1024 * 1024)).toString('utf8'))
        const saved = await store.write(type, id, input.doc, typeof input.base === 'string' ? input.base : null)
        return send(res, 200, saved)
      }
      if (method === 'DELETE' && type !== 'engine') {
        await store.remove(type, id, url.searchParams.get('base') ?? '')
        return send(res, 200, { ok: true })
      }
    }
    if (parts[0] === 'export') {
      const scene = url.searchParams.get('scene') ?? 'Untitled'
      if (parts[1] === 'still' && method === 'POST')
        return send(res, 200, { path: await exportsApi.saveStill(scene, await body(req, 256 * 1024 * 1024)) })
      if (parts[1] === 'video' && method === 'POST') {
        if (parts.length === 2) {
          const fps = Math.max(1, Math.min(60, Number(url.searchParams.get('fps')) || 30))
          const format = (url.searchParams.get('format') ?? 'mp4') as exportsApi.Format
          return send(res, 200, await exportsApi.startVideo(scene, fps, format))
        }
        const id = parts[2]
        if (parts[3] === 'frame') return send(res, 200, { frames: await exportsApi.addFrame(id, await body(req, 256 * 1024 * 1024)) })
        if (parts[3] === 'finish') return send(res, 200, await exportsApi.finishVideo(id))
        if (parts[3] === 'abort') {
          await exportsApi.abortVideo(id)
          return send(res, 200, { ok: true })
        }
      }
    }
    return send(res, 404, { error: 'Unknown request' })
  } catch (e) {
    if (e instanceof Conflict) return send(res, 409, { error: e.message, current: e.current })
    if (e instanceof exportsApi.Unavailable) return send(res, 503, { error: e.message })
    const status = (e as { status?: number }).status ?? 400
    return send(res, status, { error: (e as Error).message })
  }
}

const tailnet = process.env.HOST ?? tailnetHost()
if (!tailnet) {
  console.error('No tailnet address yet. Waiting for Tailscale.')
  process.exit(1)
}
function handle(vite: Awaited<ReturnType<typeof createVite>>) {
  return (req: IncomingMessage, res: ServerResponse) => {
    if (!trustedAddress(req.socket.remoteAddress)) {
      res.statusCode = 403
      res.end('This editor opens only from the Mac Studio or a device on its tailnet.')
      return
    }
    const url = new URL(req.url ?? '/', 'http://editor')
    if (url.pathname.startsWith('/api/')) {
      api(req, res, url)
      return
    }
    vite.middlewares(req, res)
  }
}
const main = http.createServer()
const vite = await createVite({
  root,
  configFile: join(root, 'vite.config.ts'),
  server: {
    middlewareMode: true,
    ws: { server: main },
    // The page is opened by its Tailscale name or address, or on this Mac. The
    // connection guard below decides who may connect at all.
    allowedHosts: ['.ts.net', 'localhost', '127.0.0.1', ...(tailnet ? [tailnet] : [])],
  },
  appType: 'spa',
})
main.on('request', handle(vite))
// Only connections from trusted addresses reach the editor at all.
const guard = (server: http.Server) =>
  server.on('connection', (socket) => {
    if (!trustedAddress(socket.remoteAddress)) socket.destroy()
  })
guard(main)
main.listen(port, tailnet, () => console.log(`Editor on http://${tailnet}:${port}/`))
if (tailnet !== '127.0.0.1') {
  const local = http.createServer(handle(vite))
  guard(local)
  // The page's live reload connects to the same port; hand it to the main server.
  local.on('upgrade', (req, socket, head) => main.emit('upgrade', req, socket, head))
  local.listen(port, '127.0.0.1', () => console.log(`Editor on http://127.0.0.1:${port}/`))
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    store.close()
    process.exit(0)
  })
