// Live full-screen playback of one scene. Changes saved anywhere show at once.
import { useEffect, useRef, useState } from 'react'
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator } from '../scene/evaluate.ts'
import { kinds } from '../objects/index.ts'
import { clock } from './clock.ts'
import { engineSettings, paintFrame, sceneView } from './frame.ts'
import { library, useLibrary } from './library.ts'

export const playStats = { frames: 0, render: 0 }

export function Play({ id }: { id: string }) {
  const lib = useLibrary()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight })
  const [hint, setHint] = useState(true)
  const scene = lib.get('scenes', id)
  const latest = useRef({ scene, size })
  latest.current = { scene, size }
  useEffect(() => {
    library.load()
    library.listen()
    const resize = () => setSize({ w: innerWidth, h: innerHeight })
    addEventListener('resize', resize)
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ') clock.toggle()
      if (e.key === 'f') document.documentElement.requestFullscreen?.()
      if (e.key === 'Home') clock.seek(0)
    }
    addEventListener('keydown', key)
    const t = setTimeout(() => setHint(false), 3500)
    return () => {
      removeEventListener('resize', resize)
      removeEventListener('keydown', key)
      clearTimeout(t)
    }
  }, [])
  useEffect(() => {
    if (!scene) return
    document.title = scene.name
    clock.duration = scene.duration
    clock.loop = scene.loop
    clock.play()
  }, [scene?.id, scene?.duration, scene?.loop])
  useEffect(() => {
    const engine = new PaintEngine(canvas.current!)
    const evaluator = new Evaluator(kinds)
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const { scene, size } = latest.current
      if (!scene) return
      const t0 = performance.now()
      const view = sceneView(scene)
      const { frame } = paintFrame(evaluator, view, library.assetMap(), clock.time)
      engine.setSettings(engineSettings(library.engine?.doc, scene, clock.time))
      const s = Math.min(size.w / view.width, size.h / view.height)
      const dpr = Math.min(devicePixelRatio || 1, 2)
      let pw = Math.round(view.width * s * dpr),
        ph = Math.round(view.height * s * dpr)
      const cap = 4_000_000
      if (pw * ph > cap) {
        const k = Math.sqrt(cap / (pw * ph))
        pw = Math.round(pw * k)
        ph = Math.round(ph * k)
      }
      canvas.current!.style.width = Math.round(view.width * s) + 'px'
      canvas.current!.style.height = Math.round(view.height * s) + 'px'
      engine.render(frame, pw, ph)
      playStats.frames++
      playStats.render = performance.now() - t0
    }
    raf = requestAnimationFrame(draw)
    ;(window as unknown as { playStats: typeof playStats }).playStats = playStats
    return () => {
      cancelAnimationFrame(raf)
      engine.dispose()
    }
  }, [])
  return (
    <div className={'player' + (scene?.background === null ? ' transparent' : '')} onClick={() => document.documentElement.requestFullscreen?.()} onDoubleClick={() => clock.toggle()}>
      <canvas ref={canvas} aria-label={scene?.name ?? 'Scene'} />
      {!scene && lib.status !== 'loading' && <div className="play-missing">This scene is not in the library.</div>}
      {hint && <div className="play-hint">Click for full screen · Space to pause</div>}
    </div>
  )
}
