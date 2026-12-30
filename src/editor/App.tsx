import { useEffect, useMemo, useState } from 'react'
import { Download, Maximize2, Redo2, Scan, Undo2, CloudOff, Check, LoaderCircle } from 'lucide-react'
import { newPlace, wouldCycle } from '../scene/model.ts'
import type { Asset, Child, Placement, Scene } from '../scene/types.ts'
import { identity, type Mat } from '../scene/evaluate.ts'
import { clock } from './clock.ts'
import { addChild, findTrack, removeChildren, setTrackKey, updateChild, type Holder } from './edit.ts'
import { ExportDialog } from './Export.tsx'
import { assetView, frameAsset, sceneView, type View } from './frame.ts'
import { Inspector } from './Inspector.tsx'
import { Layers, Library } from './Library.tsx'
import { library, useLibrary } from './library.ts'
import { Stage } from './Stage.tsx'
import { Timeline } from './Timeline.tsx'

type Open = { type: 'assets' | 'scenes'; id: string } | null
const readHash = (): Open => {
  const m = location.hash.match(/^#\/(assets|scenes)\/([a-z0-9-]+)$/)
  return m ? { type: m[1] as 'assets' | 'scenes', id: m[2] } : null
}

export function App() {
  const lib = useLibrary()
  const [open, setOpen] = useState<Open>(readHash)
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<'object' | 'engine'>('object')
  const [frames, setFrames] = useState<Record<string, Mat>>({})
  const [exporting, setExporting] = useState(false)
  const [original, setOriginal] = useState(false)

  useEffect(() => {
    library.load()
    library.listen()
    const hash = () => setOpen(readHash())
    window.addEventListener('hashchange', hash)
    const leave = (e: BeforeUnloadEvent) => {
      if (library.pending()) e.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('beforeunload', leave)
    }
  }, [])
  const go = (type: 'assets' | 'scenes', id: string) => {
    if (open?.type === type && open.id === id) return
    location.hash = `#/${type}/${id}`
    setOpen({ type, id })
    setSelected(null)
    setTab('object')
  }
  // Open the first scene when nothing is open yet.
  useEffect(() => {
    if (lib.status === 'loading') return
    const exists = open && (open.type === 'scenes' ? lib.scenes.has(open.id) : lib.assets.has(open.id))
    if (!exists) {
      const first = lib.list('scenes').sort((a, b) => a.name.localeCompare(b.name))[0]
      if (first) go('scenes', first.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib.status, lib.version, open?.id])

  const scene = open?.type === 'scenes' ? lib.get('scenes', open.id) : undefined
  const asset = open?.type === 'assets' ? lib.get('assets', open.id) : undefined
  // Frame an object when it is first opened; keep that framing while it is edited.
  const root = asset ? frames[asset.id] : undefined
  useEffect(() => {
    if (asset && !frames[asset.id]) setFrames((f) => ({ ...f, [asset.id]: frameAsset(asset, library.assetMap()) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.id, frames])
  const view: View | null = useMemo(
    () => (scene ? sceneView(scene) : asset ? assetView(asset, root ?? identity) : null),
    [scene, asset, root],
  )
  useEffect(() => {
    if (!view) return
    clock.duration = view.duration
    clock.loop = view.loop
    if (clock.time > view.duration) clock.seek(view.duration)
  }, [view?.duration, view?.loop])
  useEffect(() => {
    if (selected && view && !view.children.some((c) => c.id === selected)) setSelected(null)
  }, [view, selected])

  const holder = (): Holder | undefined => (view ? (view.type === 'scenes' ? library.get('scenes', view.id) : library.get('assets', view.id)) : undefined)
  const changeHolder = (next: Holder, merge?: string) => view && library.change(view.type, view.id, next, merge)
  const place = (assetId: string, x?: number, y?: number) => {
    const h = holder()
    if (!h || !view) return
    if (view.type === 'assets') {
      if ((h as Asset).kind !== 'group') {
        library.tell('Open an object made of assets, or a scene, to place assets in it.')
        return
      }
      if (wouldCycle(h.id, assetId, library.assetMap())) {
        library.tell('An object cannot contain itself.')
        return
      }
    }
    const a = library.get('assets', assetId)
    const center = view.type === 'scenes' ? { x: view.width / 2, y: view.height * 0.6 } : { x: 0, y: 0 }
    const c: Child = newPlace(assetId, { x: x ?? center.x, y: y ?? center.y })
    if (a && view.type === 'scenes' && a.kind !== 'group') {
      // Things painted over the whole scene sit at its origin.
      const k = a.kind
      if (['sky', 'clouds', 'hills', 'meadow', 'grass', 'wildflowers', 'fence'].includes(k) && x === undefined) c.at = { ...c.at, x: 0, y: 0 }
    }
    changeHolder(addChild(h, c))
    setSelected(c.id)
    setTab('object')
  }
  const onPlace = (id: string, at: Partial<Placement>, phase: 'move' | 'end') => {
    const h = holder()
    if (!h || phase === 'end') return
    const s = view?.type === 'scenes' ? (h as Scene) : undefined
    let next: Holder = h
    const plain: Partial<Placement> = {}
    for (const [k, v] of Object.entries(at) as [keyof Placement, number][]) {
      if (s && findTrack(next as Scene, id, 'at:' + k)) next = setTrackKey(next as Scene, id, 'at:' + k, clock.time, v)
      else plain[k] = v
    }
    if (Object.keys(plain).length) next = updateChild(next, id, (c) => ({ ...c, at: { ...c.at, ...plain } }))
    changeHolder(next, 'drag:' + id)
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, select, textarea')
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return
        e.preventDefault()
        if (e.shiftKey) library.redo()
        else library.undo()
        return
      }
      if (typing) return
      if (e.key === ' ') {
        e.preventDefault()
        clock.toggle()
      } else if (e.key === 'Home') clock.seek(0)
      else if (!mod && (e.key === '1' || e.key === '2')) setOriginal(e.key === '2')
      else if (e.key === 'Escape') setSelected(null)
      else if ((e.key === 'Backspace' || e.key === 'Delete') && selected) {
        const h = holder()
        if (h) changeHolder(removeChildren(h, [selected]))
        setSelected(null)
      } else if (mod && e.key.toLowerCase() === 'd' && selected) {
        e.preventDefault()
        const h = holder()
        const c = h?.children.find((x) => x.id === selected)
        if (!h || !c) return
        const copy = { ...structuredClone(c), id: newPlace('x').id, at: { ...c.at, x: c.at.x + 40, y: c.at.y + 20 } }
        changeHolder(addChild(h, copy))
        setSelected(copy.id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const notice = lib.notice && Date.now() - lib.notice.at < 6000 ? lib.notice.text : null
  useEffect(() => {
    if (!lib.notice) return
    const t = setTimeout(() => library.tell(''), 6000)
    return () => clearTimeout(t)
  }, [lib.notice?.at])

  return (
    <div className="app">
      <header>
        <div className="brand">Editor</div>
        <div className="crumb">
          {view && <span className="crumb-type">{view.type === 'scenes' ? 'Scene' : asset?.kind === 'group' ? 'Object made of assets' : 'Object'}</span>}
          <span className="crumb-name">{scene?.name ?? asset?.name ?? ''}</span>
        </div>
        <div className="spacer" />
        <span className={'save ' + lib.status} title={lib.status === 'offline' ? 'Cannot reach the Mac Studio. Changes are kept here and saved when it is back.' : undefined}>
          {lib.status === 'saving' ? <LoaderCircle className="spin" /> : lib.status === 'offline' || lib.status === 'error' ? <CloudOff /> : <Check />}
          {{ loading: 'Loading', saved: 'Saved to the code base', saving: 'Saving', offline: 'Offline', error: 'Not saved' }[lib.status]}
        </span>
        <div className="divider" />
        <button className="icon" aria-label="Undo" title="Undo (⌘Z)" disabled={!library.canUndo()} onClick={() => library.undo()}>
          <Undo2 />
        </button>
        <button className="icon" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!library.canRedo()} onClick={() => library.redo()}>
          <Redo2 />
        </button>
        {asset && (
          <button className="icon" aria-label="Frame the object" title="Frame the object" onClick={() => setFrames((f) => ({ ...f, [asset.id]: frameAsset(asset, library.assetMap()) }))}>
            <Scan />
          </button>
        )}
        <div className="divider" />
        {scene && (
          <>
            <a className="button" href={`/play/${scene.id}`} target="_blank" rel="noreferrer" title="Play full screen in a new window">
              <Maximize2 /> Play
            </a>
            <button className="primary" onClick={() => setExporting(true)}>
              <Download /> Export
            </button>
          </>
        )}
      </header>
      <aside className="left">
        <Layers view={view} selected={selected} select={setSelected} open={go} place={place} />
        <Library view={view} selected={selected} select={setSelected} open={go} place={(id) => place(id)} />
      </aside>
      <main className="center">
        {view ? (
          <Stage view={view} original={original} onOriginal={setOriginal} selected={selected} onSelect={(id) => { setSelected(id); if (id) setTab('object') }} onPlace={onPlace} onDrop={(id, x, y) => place(id, x, y)} />
        ) : (
          <div className="empty">{lib.status === 'loading' ? 'Loading the library…' : 'Make a scene with New in the library.'}</div>
        )}
        {view && <Timeline view={view} select={setSelected} />}
      </main>
      {view ? <Inspector view={view} selected={selected} tab={tab} setTab={setTab} open={go} select={setSelected} /> : <aside className="inspector" />}
      {notice && <div className="toast">{notice}</div>}
      {exporting && scene && <ExportDialog scene={scene} close={() => setExporting(false)} />}
    </div>
  )
}
