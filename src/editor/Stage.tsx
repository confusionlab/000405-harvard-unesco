// The picture: the open scene or object, painted by the engine. Click to select,
// drag to move, drag the corner to scale, drop assets from the library.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator, invert, apply2, type DrawItem } from '../scene/evaluate.ts'
import type { Placement } from '../scene/types.ts'
import { kinds } from '../objects/index.ts'
import { clock } from './clock.ts'
import { library, useLibrary } from './library.ts'
import { engineSettings, itemRect, paintFrame, selfId, type View } from './frame.ts'

export const stats = { evaluate: 0, render: 0, marks: 0, frames: 0, items: 0 }

interface Props {
  view: View
  // Show the objects' own marks instead of the painting.
  original: boolean
  onOriginal: (on: boolean) => void
  selected: string | null
  onSelect: (id: string | null) => void
  onPlace: (id: string, at: Partial<Placement>, phase: 'move' | 'end') => void
  onDrop: (asset: string, x: number, y: number) => void
}
type Drag = { id: string; mode: 'move' | 'scale'; start: [number, number]; at: Placement; center: [number, number]; moved: boolean }

export function Stage({ view, original, onOriginal, selected, onSelect, onPlace, onDrop }: Props) {
  const lib = useLibrary()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<PaintEngine | null>(null)
  const evaluator = useRef(new Evaluator(kinds))
  const items = useRef<DrawItem[]>([])
  const drag = useRef<Drag | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0, left: 0, top: 0 })
  const [rects, setRects] = useState<{ id: string; x: number; y: number; w: number; h: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const latest = useRef({ view, size, original })
  latest.current = { view, size, original }
  const raf = useRef(0)

  // Fit the paper inside the panel, below the view switch.
  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => {
      const r = el.getBoundingClientRect()
      const pad = 28,
        head = 50
      const s = Math.min((r.width - pad * 2) / view.width, (r.height - pad - head) / view.height)
      const w = Math.max(10, Math.floor(view.width * s)),
        h = Math.max(10, Math.floor(view.height * s))
      setSize({ w, h, left: Math.floor((r.width - w) / 2), top: Math.floor(Math.max(head, (r.height - h) / 2)) })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [view.width, view.height])

  useEffect(() => {
    try {
      engine.current = new PaintEngine(canvas.current!)
    } catch (e) {
      setError('WebGL 2 is needed to paint. ' + (e as Error).message)
    }
    return () => {
      engine.current?.dispose()
      engine.current = null
    }
  }, [])

  const render = () => {
    raf.current = 0
    const e = engine.current
    const { view, size, original } = latest.current
    if (!e || !size.w) return
    const t0 = performance.now()
    const assets = library.assetMap()
    const { frame, items: list } = paintFrame(evaluator.current, view, assets, clock.time)
    const t1 = performance.now()
    e.setSettings(engineSettings(library.engine?.doc, view.scene, clock.time))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let pw = Math.round(size.w * dpr),
      ph = Math.round(size.h * dpr)
    const cap = 3_200_000
    if (pw * ph > cap) {
      const k = Math.sqrt(cap / (pw * ph))
      pw = Math.round(pw * k)
      ph = Math.round(ph * k)
    }
    e.original = original
    e.render(frame, pw, ph)
    const t2 = performance.now()
    items.current = list
    stats.evaluate = t1 - t0
    stats.render = t2 - t1
    stats.marks = e.marks
    stats.items = list.length
    stats.frames++
    const scale = size.w / view.width
    setRects(
      list
        .map((i) => ({ id: i.id, r: itemRect(i) }))
        .filter((x) => x.r)
        .map(({ id, r }) => ({ id, x: r!.x * scale, y: r!.y * scale, w: r!.w * scale, h: r!.h * scale })),
    )
  }
  const request = () => {
    if (!raf.current) raf.current = requestAnimationFrame(render)
  }
  useEffect(request, [lib.version, view, size, selected, original])
  useEffect(() => clock.subscribe(request), [])

  const toPaper = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * view.width, ((e.clientY - r.top) / r.height) * view.height]
  }
  const child = (id: string) => view.children.find((c) => c.id === id)
  // Paper movement → movement in the coordinates of the open document.
  const toLocal = (dx: number, dy: number) => {
    const R = invert({ ...view.root, e: 0, f: 0 })
    return apply2(R, dx, dy)
  }
  const pick = (x: number, y: number) => {
    const e = engine.current
    if (!e) return null
    const { frame } = { frame: { width: view.width, height: view.height, background: null, items: items.current, time: clock.time, duration: view.duration } }
    return e.pick(frame, x, y)
  }

  const down = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return
    const [x, y] = toPaper(ev)
    const scaleHandle = (ev.target as HTMLElement).dataset.handle === 'scale'
    const id = scaleHandle ? selected : pick(x, y)
    if (!id) {
      onSelect(null)
      return
    }
    onSelect(id === selfId ? null : id)
    const c = child(id)
    if (!c || id === selfId) return
    const item = items.current.find((i) => i.id === id)
    const r = item && itemRect(item)
    const center: [number, number] = r ? [r.x + r.w / 2, r.y + r.h / 2] : [x, y]
    drag.current = { id, mode: scaleHandle ? 'scale' : 'move', start: [x, y], at: { ...c.at }, center, moved: false }
    ;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
  }
  const move = (ev: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const [x, y] = toPaper(ev)
    if (!d.moved && Math.hypot(x - d.start[0], y - d.start[1]) < 2) return
    d.moved = true
    if (d.mode === 'move') {
      const [dx, dy] = toLocal(x - d.start[0], y - d.start[1])
      onPlace(d.id, { x: Math.round(d.at.x + dx), y: Math.round(d.at.y + dy) }, 'move')
    } else {
      const k = Math.hypot(x - d.center[0], y - d.center[1]) / Math.max(1, Math.hypot(d.start[0] - d.center[0], d.start[1] - d.center[1]))
      onPlace(d.id, { scale: Math.max(1, Math.round(d.at.scale * k)) }, 'move')
    }
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) onPlace(d.id, {}, 'end')
  }

  const sel = rects.find((r) => r.id === selected)
  const transparent = view.background === null
  return (
    <div
      className="stage"
      ref={box}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-asset')) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData('application/x-asset')
        if (!id) return
        e.preventDefault()
        const [x, y] = toPaper(e)
        const R = invert(view.root)
        const [lx, ly] = apply2(R, x, y)
        onDrop(id, Math.round(lx), Math.round(ly))
      }}
    >
      <div
        className={'paper' + (transparent ? ' transparent' : '')}
        style={{ width: size.w, height: size.h, left: size.left, top: size.top }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <canvas ref={canvas} aria-label="Painting" />
        <svg className="overlay" width={size.w} height={size.h}>
          {sel && (
            <g>
              <rect className="selection" x={sel.x} y={sel.y} width={sel.w} height={sel.h} />
              <rect className="handle" data-handle="scale" x={sel.x + sel.w - 6} y={sel.y + sel.h - 6} width={12} height={12} />
            </g>
          )}
        </svg>
      </div>
      <div className="segmented views" role="group" aria-label="View">
        <button className={original ? '' : 'on'} aria-pressed={!original} title="The scene as the painting engine paints it (1)" onClick={() => onOriginal(false)}>
          Painted
        </button>
        <button className={original ? 'on' : ''} aria-pressed={original} title="The objects as they are, before the painting engine (2)" onClick={() => onOriginal(true)}>
          Original
        </button>
      </div>
      {error && <div className="stage-error">{error}</div>}
    </div>
  )
}
