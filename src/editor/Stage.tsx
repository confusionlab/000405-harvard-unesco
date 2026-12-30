// The picture: the open scene or object, painted by the engine. Click to select,
// drag to move, drag the corner to scale, drop assets from the library. Pinch or hold
// ⌘ and scroll to zoom; scroll to move around while zoomed in.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator, invert, apply2, type DrawItem } from '../scene/evaluate.ts'
import type { Placement } from '../scene/types.ts'
import { kinds } from '../objects/index.ts'
import { moveCamera, place, steps, whole, zoomStep } from './camera.ts'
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
  const pan = useRef<[number, number] | null>(null)
  const [panel, setPanel] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState(whole)
  // Selection boxes, in paper units.
  const [rects, setRects] = useState<{ id: string; x: number; y: number; w: number; h: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const at = useMemo(() => place(camera, panel, { width: view.width, height: view.height }), [camera, panel, view.width, view.height])
  const latest = useRef({ view, at, panel, camera, original })
  latest.current = { view, at, panel, camera, original }
  const raf = useRef(0)

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setPanel({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Show all of whatever is opened or framed.
  useLayoutEffect(() => setCamera(whole), [view.type, view.id, view.root])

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
    const { view, at, panel, original } = latest.current
    if (!e || !panel.width) return
    const t0 = performance.now()
    const assets = library.assetMap()
    const { frame, items: list } = paintFrame(evaluator.current, view, assets, clock.time)
    const t1 = performance.now()
    e.setSettings(engineSettings(library.engine?.doc, view.scene, clock.time))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let pw = Math.round(at.shown.width * dpr),
      ph = Math.round(at.shown.height * dpr)
    const cap = 3_200_000
    if (pw * ph > cap) {
      const k = Math.sqrt(cap / (pw * ph))
      pw = Math.round(pw * k)
      ph = Math.round(ph * k)
    }
    e.original = original
    e.crop = at.crop
    e.render(frame, pw, ph)
    const t2 = performance.now()
    items.current = list
    stats.evaluate = t1 - t0
    stats.render = t2 - t1
    stats.marks = e.marks
    stats.items = list.length
    stats.frames++
    setRects(list.flatMap((i) => {
      const r = itemRect(i)
      return r ? [{ id: i.id, ...r }] : []
    }))
  }
  const request = () => {
    if (!raf.current) raf.current = requestAnimationFrame(render)
  }
  useEffect(request, [lib.version, view, selected, original])
  // Paint with the move itself, so the picture never lags behind its place on screen.
  useLayoutEffect(render, [at])
  useEffect(() => clock.subscribe(request), [])

  const toPaper = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect()
    return [(e.clientX - r.left - at.left) / at.scale, (e.clientY - r.top - at.top) / at.scale]
  }

  // Zoom by a factor around a point on screen, or the middle, and move by (dx, dy).
  const look = (factor: number, around?: { clientX: number; clientY: number }, dx = 0, dy = 0) =>
    setCamera((cam) => {
      const { view, panel } = latest.current
      const r = box.current!.getBoundingClientRect()
      const px = around ? around.clientX - r.left : panel.width / 2,
        py = around ? around.clientY - r.top : panel.height / 2
      return moveCamera(cam, panel, { width: view.width, height: view.height }, cam.zoom * factor, px, py, dx, dy)
    })
  const step = (up: boolean) => look(zoomStep(latest.current.camera.zoom, up) / latest.current.camera.zoom)
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      const unit = e.deltaMode === 1 ? 16 : 1
      // A trackpad pinch arrives as a scroll with ctrl held.
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        look(Math.exp(-Math.max(-25, Math.min(25, e.deltaY * unit)) * 0.01), e)
      } else if (latest.current.camera.zoom > 1) {
        e.preventDefault()
        look(1, e, -e.deltaX * unit, -e.deltaY * unit)
      }
    }
    // Safari reports a pinch as its own gesture.
    type Gesture = UIEvent & { scale: number; clientX: number; clientY: number }
    let last = { scale: 1, clientX: 0, clientY: 0 }
    const gesture = (event: Event) => {
      const e = event as Gesture
      e.preventDefault()
      if (e.type === 'gesturestart') drag.current = null
      else look(e.scale / last.scale, last, e.clientX - last.clientX, e.clientY - last.clientY)
      last = { scale: e.scale, clientX: e.clientX, clientY: e.clientY }
    }
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea')) return
      if (e.key === '+' || e.key === '=') step(true)
      else if (e.key === '-') step(false)
      else if (e.key === '0') setCamera(whole)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('gesturestart', gesture)
    el.addEventListener('gesturechange', gesture)
    window.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('gesturestart', gesture)
      el.removeEventListener('gesturechange', gesture)
      window.removeEventListener('keydown', key)
    }
  }, [])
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
    if (ev.button === 1) {
      pan.current = [ev.clientX, ev.clientY]
      ;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
    }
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
    if (pan.current) {
      look(1, ev, ev.clientX - pan.current[0], ev.clientY - pan.current[1])
      pan.current = [ev.clientX, ev.clientY]
      return
    }
    const d = drag.current
    if (!d) return
    const [x, y] = toPaper(ev)
    if (!d.moved && Math.hypot(x - d.start[0], y - d.start[1]) * at.scale < 2) return
    d.moved = true
    // Whole units, or tenths once a unit is wide enough to see.
    const round = (v: number) => (at.scale > 2 ? Math.round(v * 10) / 10 : Math.round(v))
    if (d.mode === 'move') {
      const [dx, dy] = toLocal(x - d.start[0], y - d.start[1])
      onPlace(d.id, { x: round(d.at.x + dx), y: round(d.at.y + dy) }, 'move')
    } else {
      const k = Math.hypot(x - d.center[0], y - d.center[1]) / Math.max(1, Math.hypot(d.start[0] - d.center[0], d.start[1] - d.center[1]))
      onPlace(d.id, { scale: Math.max(1, round(d.at.scale * k)) }, 'move')
    }
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    pan.current = null
    if (d?.moved) onPlace(d.id, {}, 'end')
  }

  const found = rects.find((r) => r.id === selected)
  const sel = found && { x: found.x * at.scale, y: found.y * at.scale, w: found.w * at.scale, h: found.h * at.scale }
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
        style={{ width: at.width, height: at.height, left: at.left, top: at.top }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <canvas ref={canvas} aria-label="Painting" style={at.shown} />
        <svg className="overlay" width={at.width} height={at.height}>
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
      <div className="segmented zoom" role="group" aria-label="Zoom">
        <button aria-label="Zoom out" title="Zoom out (−)" disabled={camera.zoom <= 1} onClick={() => step(false)}>
          <Minus />
        </button>
        <button className="level" title="Show the whole picture (0)" onClick={() => setCamera(whole)}>
          {Math.round(camera.zoom * 100)}%
        </button>
        <button aria-label="Zoom in" title="Zoom in (+). You can also pinch, or hold ⌘ and scroll." disabled={camera.zoom >= steps[steps.length - 1]} onClick={() => step(true)}>
          <Plus />
        </button>
      </div>
      {error && <div className="stage-error">{error}</div>}
    </div>
  )
}
