// The editor's copy of the library. Every change shows at once and saves to the
// code base shortly after. A save names the revision it was based on, so a copy
// that fell behind another Mac never overwrites newer work: the newer one wins
// and replaces what this window shows.
import { useSyncExternalStore } from 'react'
import type { Asset, EngineDoc, Scene } from '../scene/types.ts'

export type DocType = 'assets' | 'scenes' | 'engine'
type Doc = Asset | Scene | EngineDoc
interface Held<T> {
  doc: T
  rev: string | null
  // Changed here and not yet saved.
  dirty: boolean
  saving: boolean
  timer?: number
}
interface Step {
  type: DocType
  id: string
  before: Doc | null
  after: Doc | null
  merge?: string
  at: number
}
export type Status = 'loading' | 'saved' | 'saving' | 'offline' | 'error'

const json = (r: Response) => r.json().catch(() => ({}))

class Library {
  assets = new Map<string, Held<Asset>>()
  scenes = new Map<string, Held<Scene>>()
  engine: Held<EngineDoc> | null = null
  version = 0
  status: Status = 'loading'
  notice: { text: string; at: number } | null = null
  problems: string[] = []
  private listeners = new Set<() => void>()
  private undoSteps: Step[] = []
  private redoSteps: Step[] = []
  private events?: EventSource
  private failures = 0

  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => {
      this.listeners.delete(f)
    }
  }
  private emit() {
    this.version++
    for (const f of this.listeners) f()
  }
  tell(text: string) {
    this.notice = { text, at: Date.now() }
    this.emit()
  }
  private map(type: 'assets' | 'scenes') {
    return (type === 'assets' ? this.assets : this.scenes) as Map<string, Held<Doc>>
  }
  private held(type: DocType, id: string): Held<Doc> | undefined {
    return type === 'engine' ? (this.engine ?? undefined) : this.map(type).get(id)
  }
  get(type: 'assets', id: string): Asset | undefined
  get(type: 'scenes', id: string): Scene | undefined
  get(type: DocType, id: string) {
    return this.held(type, id)?.doc
  }
  assetMap() {
    return new Map([...this.assets].map(([id, h]) => [id, h.doc]))
  }
  list<T extends 'assets' | 'scenes'>(type: T): (T extends 'assets' ? Asset : Scene)[] {
    return [...this.map(type).values()].map((h) => h.doc) as never
  }
  taken = (id: string) => this.assets.has(id) || this.scenes.has(id)

  async load() {
    try {
      const r = await fetch('/api/library')
      if (!r.ok) throw new Error((await json(r)).error ?? r.statusText)
      const data = await r.json()
      // Keep anything that is still waiting to be saved.
      const merge = <T>(map: Map<string, Held<T>>, entries: { doc: T; rev: string }[]) => {
        const seen = new Set<string>()
        for (const { doc, rev } of entries) {
          const id = (doc as { id: string }).id
          seen.add(id)
          const mine = map.get(id)
          if (mine && (mine.dirty || mine.saving)) continue
          map.set(id, { doc, rev, dirty: false, saving: false })
        }
        for (const [id, h] of map) if (!seen.has(id) && !h.dirty && !h.saving) map.delete(id)
      }
      merge(this.assets, data.assets)
      merge(this.scenes, data.scenes)
      if (!this.engine?.dirty) this.engine = data.engine ? { ...data.engine, dirty: false, saving: false } : null
      this.problems = data.problems ?? []
      this.status = 'saved'
      this.emit()
    } catch (e) {
      this.status = 'offline'
      this.tell('Cannot reach the editor on the Mac Studio. ' + (e as Error).message)
      setTimeout(() => this.load(), 3000)
    }
  }
  // Other Macs (and edits made in the code base) arrive as events.
  listen() {
    if (this.events) return
    let dropped = false
    const es = new EventSource('/api/events')
    es.onopen = () => {
      if (dropped) this.load()
      dropped = false
    }
    es.onerror = () => {
      dropped = true
    }
    es.onmessage = (e) => {
      const change = JSON.parse(e.data) as { type: DocType; id: string; rev: string | null }
      this.remote(change.type, change.id, change.rev)
    }
    this.events = es
  }
  private async remote(type: DocType, id: string, rev: string | null) {
    const mine = this.held(type, id)
    if (mine && mine.rev === rev) return
    // A change of ours is on its way; the server decides which is newer.
    if (mine && (mine.dirty || mine.saving)) return
    if (rev === null) {
      if (type !== 'engine' && this.map(type).delete(id)) this.emit()
      return
    }
    const r = await fetch(`/api/doc/${type}/${id}`)
    if (!r.ok) return
    const entry = await r.json()
    const now = this.held(type, id)
    if (now && (now.dirty || now.saving)) return
    this.put(type, id, { doc: entry.doc, rev: entry.rev, dirty: false, saving: false })
    this.emit()
  }
  private put(type: DocType, id: string, h: Held<Doc>) {
    if (type === 'engine') this.engine = h as Held<EngineDoc>
    else this.map(type).set(id, h)
  }

  // ---------- Changes ----------
  // merge: changes with the same tag in quick succession undo as one step.
  change<T extends Doc>(type: DocType, id: string, next: T | null, merge?: string) {
    const held = this.held(type, id)
    const before = held?.doc ?? null
    if (before === next) return
    const last = this.undoSteps.at(-1)
    if (merge && last && last.merge === merge && last.type === type && last.id === id && Date.now() - last.at < 1200) {
      last.after = next
      last.at = Date.now()
    } else {
      this.undoSteps.push({ type, id, before, after: next, merge, at: Date.now() })
      if (this.undoSteps.length > 300) this.undoSteps.shift()
    }
    this.redoSteps = []
    this.apply(type, id, next)
  }
  private apply(type: DocType, id: string, next: Doc | null) {
    const held = this.held(type, id)
    if (next === null) {
      if (type === 'engine' || !held) return
      this.map(type).delete(id)
      this.emit()
      this.removeRemote(type, id, held)
      return
    }
    const h: Held<Doc> = held ?? { doc: next, rev: null, dirty: true, saving: false }
    h.doc = next
    h.dirty = true
    this.put(type, id, h)
    this.schedule(type, id, h)
    this.emit()
  }
  canUndo() {
    return this.undoSteps.length > 0
  }
  canRedo() {
    return this.redoSteps.length > 0
  }
  undo() {
    const s = this.undoSteps.pop()
    if (!s) return
    this.redoSteps.push(s)
    this.apply(s.type, s.id, s.before)
    return s
  }
  redo() {
    const s = this.redoSteps.pop()
    if (!s) return
    this.undoSteps.push(s)
    this.apply(s.type, s.id, s.after)
    return s
  }

  // ---------- Saving ----------
  private schedule(type: DocType, id: string, h: Held<Doc>) {
    clearTimeout(h.timer)
    h.timer = window.setTimeout(() => this.save(type, id, h), 300)
    this.setStatus()
  }
  private setStatus() {
    const all = [...this.assets.values(), ...this.scenes.values(), ...(this.engine ? [this.engine] : [])]
    const busy = all.some((h) => h.dirty || h.saving)
    if (this.status !== 'offline' && this.status !== 'error') this.status = busy ? 'saving' : 'saved'
  }
  private async save(type: DocType, id: string, h: Held<Doc>) {
    if (h.saving || !h.dirty) return
    h.saving = true
    h.dirty = false
    const doc = h.doc
    try {
      const r = await fetch(`/api/doc/${type}/${type === 'engine' ? 'engine' : id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc, base: h.rev }),
      })
      const body = await json(r)
      if (r.status === 409) {
        // Someone saved newer work first. Show theirs; this change was made on an old copy.
        h.dirty = false
        if (body.current) {
          h.doc = body.current.doc
          h.rev = body.current.rev
        }
        this.tell('This was changed on another Mac. Showing the newer version.')
      } else if (!r.ok) {
        h.dirty = true
        this.status = 'error'
        this.tell('Not saved: ' + (body.error ?? r.statusText))
      } else {
        h.rev = body.rev
        if (this.held(type, id) !== h) this.put(type, id, h)
        if (this.status === 'error' || this.status === 'offline') this.status = 'saving'
        this.failures = 0
      }
    } catch {
      h.dirty = true
      this.status = 'offline'
      this.failures++
      setTimeout(() => this.schedule(type, id, h), Math.min(15000, 1000 * 2 ** this.failures))
    } finally {
      h.saving = false
    }
    if (h.dirty && this.status !== 'offline' && this.status !== 'error') this.schedule(type, id, h)
    else {
      if (this.status === 'error' && !h.dirty) this.status = 'saving'
      this.setStatus()
    }
    this.emit()
  }
  private async removeRemote(type: 'assets' | 'scenes', id: string, held: Held<Doc>) {
    clearTimeout(held.timer)
    if (!held.rev) return
    const r = await fetch(`/api/doc/${type}/${id}?base=${held.rev}`, { method: 'DELETE' })
    if (r.status === 409) {
      this.tell('It was changed on another Mac, so it was kept.')
      this.load()
    }
  }
  // Save anything waiting, before leaving or exporting.
  async flush() {
    const all: [DocType, string, Held<Doc>][] = [
      ...[...this.assets].map(([id, h]) => ['assets', id, h] as [DocType, string, Held<Doc>]),
      ...[...this.scenes].map(([id, h]) => ['scenes', id, h] as [DocType, string, Held<Doc>]),
      ...(this.engine ? [['engine', 'engine', this.engine] as [DocType, string, Held<Doc>]] : []),
    ]
    await Promise.all(
      all.filter(([, , h]) => h.dirty).map(([type, id, h]) => {
        clearTimeout(h.timer)
        return this.save(type, id, h)
      }),
    )
  }
  pending() {
    return [...this.assets.values(), ...this.scenes.values(), ...(this.engine ? [this.engine] : [])].some((h) => h.dirty || h.saving)
  }
}

export const library = new Library()
export function useLibrary() {
  useSyncExternalStore(library.subscribe, () => library.version)
  return library
}
