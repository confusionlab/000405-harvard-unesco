// The library lives in the code base as plain JSON files, one per document.
// A document's revision is the hash of its file, so edits made outside the
// editor (Git, an agent, a text editor) count as newer work too.
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import { readAsset, readEngine, readScene, idPattern } from '../src/scene/validate.ts'
import type { DocType, LibraryData } from '../src/scene/types.ts'

export const hashOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 20)
const readers = { assets: readAsset, scenes: readScene } as const

export class Conflict extends Error {
  current: { doc: unknown; rev: string } | null
  constructor(current: { doc: unknown; rev: string } | null) {
    super('This was changed somewhere else. The newer version is kept.')
    this.current = current
  }
}
export type Change = { type: DocType; id: string; rev: string | null }

export class Store {
  private queue = Promise.resolve()
  private watcher?: FSWatcher
  private listeners = new Set<(c: Change) => void>()
  private known = new Map<string, string | null>()
  root: string
  constructor(root: string) {
    this.root = root
  }

  path(type: DocType, id: string) {
    if (type === 'engine') return join(this.root, 'engine.json')
    if (!idPattern.test(id)) throw new Error('Invalid id')
    return join(this.root, type, id + '.json')
  }
  private async read(file: string) {
    try {
      const text = await readFile(file, 'utf8')
      return { text, rev: hashOf(text) }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw e
    }
  }
  private parse(type: DocType, id: string, text: string) {
    const json = JSON.parse(text)
    return type === 'engine' ? readEngine(json) : readers[type](json, id)
  }
  async get(type: DocType, id: string) {
    const file = await this.read(this.path(type, id))
    return file ? { doc: this.parse(type, id, file.text), rev: file.rev } : null
  }
  async all(): Promise<LibraryData & { problems: string[] }> {
    const problems: string[] = []
    const list = async (type: 'assets' | 'scenes') => {
      await mkdir(join(this.root, type), { recursive: true })
      const names = (await readdir(join(this.root, type))).filter((n) => n.endsWith('.json')).sort()
      const out = []
      for (const name of names) {
        const id = name.slice(0, -5)
        try {
          const entry = await this.get(type, id)
          if (entry) out.push(entry)
        } catch (e) {
          problems.push(`${type}/${name}: ${(e as Error).message}`)
        }
      }
      return out
    }
    let engine = null
    try {
      engine = await this.get('engine', 'engine')
    } catch (e) {
      problems.push('engine.json: ' + (e as Error).message)
    }
    return { assets: (await list('assets')) as never, scenes: (await list('scenes')) as never, engine: engine as never, problems }
  }
  // Writes are serialized, checked against the caller's revision and atomic.
  write(type: DocType, id: string, doc: unknown, base: string | null) {
    const job = this.queue.then(async () => {
      const file = this.path(type, id)
      const current = await this.read(file)
      if ((current?.rev ?? null) !== base) {
        let parsed = null
        try {
          parsed = current ? { doc: this.parse(type, id, current.text), rev: current.rev } : null
        } catch {
          parsed = null
        }
        throw new Conflict(parsed)
      }
      const clean = type === 'engine' ? readEngine(doc) : readers[type](doc, id)
      const text = JSON.stringify(clean, null, 2) + '\n'
      if (text.length > 4 * 1024 * 1024) throw new Error('Document is too large')
      await mkdir(join(this.root, type === 'engine' ? '' : type), { recursive: true })
      const temporary = file + '.' + randomBytes(6).toString('hex') + '.tmp'
      try {
        await writeFile(temporary, text, 'utf8')
        await rename(temporary, file)
      } finally {
        await unlink(temporary).catch(() => {})
      }
      const rev = hashOf(text)
      this.known.set(file, rev)
      this.emit({ type, id, rev })
      return { doc: clean, rev }
    })
    this.queue = job.then(
      () => {},
      () => {},
    )
    return job
  }
  remove(type: 'assets' | 'scenes', id: string, base: string) {
    const job = this.queue.then(async () => {
      const file = this.path(type, id)
      const current = await this.read(file)
      if (!current) return
      if (current.rev !== base) throw new Conflict({ doc: this.parse(type, id, current.text), rev: current.rev })
      await unlink(file)
      this.known.set(file, null)
      this.emit({ type, id, rev: null })
    })
    this.queue = job.then(
      () => {},
      () => {},
    )
    return job
  }
  subscribe(fn: (c: Change) => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit(c: Change) {
    for (const fn of this.listeners) fn(c)
  }
  // Report files changed outside the editor, debounced per file.
  watch() {
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    this.watcher = watch(this.root, { recursive: true }, (_event, name) => {
      if (!name || !name.endsWith('.json')) return
      const parts = name.split(/[\\/]/)
      let type: DocType, id: string
      if (parts.length === 1 && parts[0] === 'engine.json') [type, id] = ['engine', 'engine']
      else if (parts.length === 2 && (parts[0] === 'assets' || parts[0] === 'scenes'))
        [type, id] = [parts[0], parts[1].slice(0, -5)]
      else return
      if (type !== 'engine' && !idPattern.test(id)) return
      const file = this.path(type, id)
      clearTimeout(timers.get(file))
      timers.set(
        file,
        setTimeout(async () => {
          timers.delete(file)
          const now = await this.read(file).catch(() => null)
          const rev = now?.rev ?? null
          if (this.known.get(file) === rev) return
          this.known.set(file, rev)
          this.emit({ type, id, rev })
        }, 120),
      )
    })
  }
  close() {
    this.watcher?.close()
  }
}
