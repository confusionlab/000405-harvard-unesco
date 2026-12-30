import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  type Ref,
  type CSSProperties,
} from 'react'
import {
  Orbit,
  Play,
  Pause,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
  Hand,
  MousePointer2,
  Dices,
  Repeat2,
} from 'lucide-react'
import { StudioRenderer, type ViewMode } from '../paint/renderer'
import { clamp } from '../paint/brush'
import type { Painting, Layer } from '../model'
import { randomSeed } from './Fields'
export interface StageApi {
  png: (width: number) => Promise<Blob>
  play: () => void
  fit: () => void
}
type Props = {
  mode: ViewMode
  world: Painting
  solo: string | null
  selected?: Layer
  focus: boolean
  onFocus: () => void
  setSeed: (seed: number) => void
  select: (id: string) => void
  move: (id: string, x: number, y: number) => void
  ref: Ref<StageApi>
}
const clock = (time: number) =>
  String(Math.floor(time / 60)).padStart(2, '0') + ':' + (time % 60).toFixed(1).padStart(4, '0')
const home = { zoom: 1, x: 0, y: 0 }
export function Stage({ mode, world, solo, selected, focus, onFocus, select, move, ref, setSeed }: Props) {
  const [orbit, setOrbit] = useState(false)
  const spatial = mode === '3D' || (world.style.mods.projection && orbit)
  const [strokeWidth, thin] = useState(34)
  const [marks, count] = useState(0)
  const [orbitZoom, reportZoom] = useState(100)
  const [error, fail] = useState('')
  const mount = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<StudioRenderer | null>(null)
  const [size, resize] = useState({ w: 1, h: 1 })
  const [view, setView] = useState(home),
    [pan, setPan] = useState(false)
  const [playing, play] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [loop, repeat] = useState(true)
  const phase = useRef(0),
    timeline = useRef<HTMLInputElement>(null),
    display = useRef<HTMLSpanElement>(null)
  const [seed, seedDraft] = useState<string | null>(null)
  const dirty = useRef(true),
    saving = useRef(false)
  const { period, timeScale } = world.motion.p
  const grab = useRef<{ x: number; y: number; left: number; top: number; pan: boolean; id: string } | null>(
    null,
  )
  useLayoutEffect(() => {
    const container = mount.current!,
      node = canvas.current!
    try {
      engine.current = new StudioRenderer(node, () => {
        dirty.current = true
        reportZoom(Math.round((engine.current?.spatial?.zoomRatio ?? 1) * 100))
      })
    } catch {
      fail('This painting needs WebGL 2. Enable hardware acceleration, then reopen the studio.')
      return
    }
    const ro = new ResizeObserver(() => {
      resize({ w: Math.max(1, container.clientWidth), h: Math.max(1, container.clientHeight) })
    })
    ro.observe(container)
    const lost = (event: Event) => {
      event.preventDefault()
      fail('Graphics interrupted. Reload to resume from the autosaved scene.')
    }
    node.addEventListener('webglcontextlost', lost)
    return () => {
      ro.disconnect()
      node.removeEventListener('webglcontextlost', lost)
      engine.current?.destroy()
    }
  }, [])
  const width = Math.min(size.w, size.h * world.aspect),
    height = width / world.aspect
  const density = clamp(Math.max(devicePixelRatio, 1.35) * Math.min(2, view.zoom), 1, 2.6)
  useLayoutEffect(() => {
    const scale = Math.min(density, 3200 / Math.max(width, height))
    engine.current?.resize(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)))
    dirty.current = true
  }, [width, height, density])
  useLayoutEffect(() => {
    engine.current?.sync(world, solo, mode, strokeWidth)
    if (engine.current?.spatial) engine.current.spatial.enabled = spatial
    count(engine.current?.marks ?? 0)
    dirty.current = true
  }, [world, solo, mode, strokeWidth, spatial])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !(e.target instanceof HTMLInputElement)) {
        if (e.key === 'o') setOrbit((v) => !v)
        if (e.key === 'v' || e.key === 'h') setOrbit(false)
        if (e.key === 'v') setPan(false)
        if (e.key === 'h') setPan(true)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const fit = () => {
    if (spatial) {
      engine.current?.spatial?.reset()
      reportZoom(100)
    } else setView(home)
  }
  useEffect(fit, [world.aspect])
  useEffect(() => {
    let last = performance.now(),
      frame = 0
    function draw(now: number) {
      const dt = (now - last) * 0.001
      if ((dirty.current || (playing && dt >= 0.029)) && !saving.current) {
        if (playing) {
          phase.current += (Math.min(dt, 0.18) * timeScale) / period
          if (phase.current >= 1) {
            if (loop) phase.current %= 1
            else {
              phase.current = 1
              play(false)
            }
          }
        }
        last = now
        dirty.current = false
        engine.current?.render(phase.current)
        if (timeline.current) {
          timeline.current.value = '' + phase.current
          timeline.current.style.setProperty('--progress', phase.current * 100 + '%')
        }
        if (display.current) display.current.textContent = clock(phase.current * period)
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [timeScale, period, loop, playing])
  function togglePlay() {
    if (phase.current >= 1) phase.current = 0
    play((v) => !v)
  }
  useImperativeHandle(ref, () => ({
    fit,
    play: togglePlay,
    async png(w) {
      if (!engine.current || saving.current) throw Error('Renderer not ready')
      saving.current = true
      try {
        return await engine.current.png(w, world.aspect, phase.current)
      } finally {
        saving.current = false
        dirty.current = true
      }
    },
  }))
  const zoom = (factor: number) =>
    spatial
      ? engine.current?.spatial?.zoom(factor)
      : setView((v) => {
          const zoom = clamp(v.zoom * factor, 0.35, 5)
          return { x: (v.x * zoom) / v.zoom, y: (v.y * zoom) / v.zoom, zoom }
        })
  const canMove = selected && (solo ? solo === selected.id : selected.on)
  const isPan = pan && !spatial
  const title = playing ? 'Pause (Space)' : 'Play (Space)'
  return (
    <main className={'stage' + (focus ? ' focus' : '')}>
      <div className="workspace">
        <div
          ref={mount}
          className="frame"
          onWheel={(e) => {
            if (!spatial) zoom(Math.exp(-e.deltaY * 0.002))
          }}
        >
          <canvas
            className="artwork"
            ref={canvas}
            aria-label={world.title + ' procedural painting'}
            aria-description={
              spatial
                ? 'Drag to orbit · Shift-drag to pan · Scroll to zoom'
                : isPan
                  ? 'Drag to pan'
                  : 'Click to select · Drag to move the selected layer · Shift-drag to pan'
            }
            style={{
              width: spatial ? width : width * view.zoom,
              height: spatial ? height : height * view.zoom,
              transform: spatial ? 'none' : 'translate(' + view.x + 'px,' + view.y + 'px)',
              cursor: spatial || isPan ? 'grab' : 'move',
            }}
            onPointerDown={(e) => {
              const hand = isPan || e.shiftKey || e.button === 1
              if (!spatial) e.currentTarget.setPointerCapture(e.pointerId)
              grab.current = {
                x: e.clientX,
                y: e.clientY,
                left: hand ? view.x : (selected?.p.x ?? 0),
                top: hand ? view.y : (selected?.p.y ?? 0),
                pan: hand,
                id: selected?.id ?? '',
              }
            }}
            onPointerMove={(e) => {
              const g = grab.current
              if (!g || spatial) return
              const dx = e.clientX - g.x,
                dy = e.clientY - g.y
              if (Math.abs(dx) + Math.abs(dy) < 3) return
              if (g.pan) setView({ ...view, x: g.left + dx, y: g.top + dy })
              else if (canMove)
                move(
                  g.id,
                  clamp(g.left + (100 * dx) / (width * view.zoom), -300, 300),
                  clamp(g.top + (100 * dy) / (height * view.zoom), -300, 300),
                )
            }}
            onPointerUp={(e) => {
              const g = grab.current
              if (g && !g.pan && Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) < 3) {
                const box = e.currentTarget.getBoundingClientRect()
                const hit = engine.current?.pick(
                  (e.clientX - box.x) / box.width,
                  (e.clientY - box.y) / box.height,
                )
                if (hit) select(hit)
              }
            }}
            onLostPointerCapture={() => (grab.current = null)}
          />
          {error && <div className="graphics-error">{error}</div>}
        </div>
      </div>
      {!focus && mode === 'Strokes' && (
        <div className="stroke-panel">
          <span>{marks.toLocaleString()} marks</span>
          <label>
            Width
            <input
              aria-label="Stroke preview width"
              type="range"
              min={8}
              max={100}
              value={strokeWidth}
              style={{ '--progress': (strokeWidth - 8) / 0.92 + '%' } as CSSProperties}
              onChange={(e) => thin(+e.target.value)}
            />
            <output>{strokeWidth}%</output>
          </label>
        </div>
      )}
      <div className="transport">
        <button className="icon play" aria-label={title} title={title} onClick={togglePlay}>
          {playing ? <Pause /> : <Play />}
        </button>
        <span ref={display} className="time">
          00:00.0
        </span>
        <input
          ref={timeline}
          type="range"
          step=".0001"
          min="0"
          max="1"
          defaultValue="0"
          aria-label="Timeline"
          onChange={(e) => {
            play(false)
            phase.current = +e.target.value
            dirty.current = true
          }}
        />
        <span className="time total">{clock(period)}</span>
        <button
          className={'icon loop' + (loop ? ' active' : '')}
          aria-label="Loop"
          title="Loop"
          aria-pressed={loop}
          onClick={() => repeat(!loop)}
        >
          <Repeat2 />
        </button>
        <i className="divider" />
        <div className="world-seed">
          <button
            className="icon"
            title="Shuffle world seed"
            aria-label="Shuffle world seed"
            onClick={() => setSeed(randomSeed())}
          >
            <Dices />
          </button>
          <label>
            Seed
            <input
              type="text"
              aria-label="World seed"
              inputMode="numeric"
              value={seed ?? world.seed}
              onFocus={(e) => e.target.select()}
              onChange={(e) => seedDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') seedDraft(null)
              }}
              onBlur={() => {
                if (seed && /^\d{1,6}$/.test(seed)) setSeed(Number(seed))
                seedDraft(null)
              }}
            />
          </label>
        </div>
        <i className="divider" />
        {mode !== '3D' && world.style.mods.projection && (
          <button
            className={'icon' + (orbit ? ' active' : '')}
            aria-label="Orbit camera"
            aria-pressed={orbit}
            title="Orbit camera (O)"
            onClick={() => setOrbit((v) => !v)}
          >
            <Orbit />
          </button>
        )}
        {spatial ? (
          <span className="orbit-note">Drag to orbit · Shift-drag to pan</span>
        ) : (
          <div className="tools">
            <button
              className={'icon' + (!pan ? ' active' : '')}
              aria-label="Move selected layer"
              title="Move selected layer (V)"
              onClick={() => setPan(false)}
            >
              <MousePointer2 />
            </button>
            <button
              className={'icon' + (pan ? ' active' : '')}
              aria-label="Pan canvas"
              title="Pan canvas (H)"
              onClick={() => setPan(true)}
            >
              <Hand />
            </button>
          </div>
        )}
        <div className="zoom">
          <button className="icon" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}>
            <Minus />
          </button>
          <button className="level" title="Fit painting (0)" onClick={fit}>
            {spatial ? orbitZoom : Math.round(view.zoom * 100)}%
          </button>
          <button className="icon" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.2)}>
            <Plus />
          </button>
          <button className="icon fit" title="Fit painting (0)" aria-label="Fit painting" onClick={fit}>
            <Scan />
          </button>
        </div>
        <button className="icon" title="Focus mode (F)" aria-label="Focus mode" onClick={onFocus}>
          {focus ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </main>
  )
}
