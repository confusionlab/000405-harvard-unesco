import { useEffect, useRef, useState } from 'react'
import { Image, Video, X } from 'lucide-react'
import type { Scene } from '../scene/types.ts'
import { clock } from './clock.ts'
import { exportSize, exportStill, exportVideo, frameTimes, type VideoFormat } from './exporter.ts'

const widths = [1280, 1920, 2560, 3840]
export function ExportDialog({ scene, close }: { scene: Scene; close: () => void }) {
  const transparent = scene.background === null
  const [kind, setKind] = useState<'still' | 'video'>('video')
  const [width, setWidth] = useState(1920)
  const [format, setFormat] = useState<VideoFormat>(transparent ? 'mov' : 'mp4')
  const [state, setState] = useState<{ busy: boolean; done?: string; error?: string; progress?: [number, number] }>({ busy: false })
  const [nas, setNas] = useState<{ nas: boolean; exports: string } | null>(null)
  const cancel = useRef(false)
  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then(setNas)
      .catch(() => setNas(null))
  }, [])
  const size = exportSize(scene, width)
  const run = async () => {
    cancel.current = false
    setState({ busy: true })
    try {
      const path =
        kind === 'still'
          ? await exportStill(scene, width * 2, clock.time)
          : await exportVideo(scene, width, format, (d, t) => setState({ busy: true, progress: [d, t] }), () => cancel.current)
      setState({ busy: false, done: path ?? undefined, error: path ? undefined : 'Cancelled' })
    } catch (e) {
      setState({ busy: false, error: (e as Error).message })
    }
  }
  return (
    <div className="dialog-back" onClick={() => !state.busy && close()}>
      <div className="dialog" role="dialog" aria-label="Export" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <span>Export {scene.name}</span>
          <button className="icon small" aria-label="Close" onClick={close} disabled={state.busy}>
            <X />
          </button>
        </div>
        <div className="segmented wide">
          <button className={kind === 'video' ? 'on' : ''} onClick={() => setKind('video')}>
            <Video /> Video
          </button>
          <button className={kind === 'still' ? 'on' : ''} onClick={() => setKind('still')}>
            <Image /> Still
          </button>
        </div>
        <div className="parameter row">
          <span className="label">Size</span>
          <select aria-label="Size" value={width} onChange={(e) => setWidth(Number(e.target.value))}>
            {widths.map((w) => {
              const s = exportSize(scene, kind === 'still' ? w * 2 : w)
              return (
                <option key={w} value={w}>
                  {s.width} × {s.height}
                </option>
              )
            })}
          </select>
        </div>
        {kind === 'video' ? (
          <>
            <div className="parameter row">
              <span className="label">Format</span>
              <select aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as VideoFormat)}>
                <option value="mp4">MP4 (H.264)</option>
                <option value="mov">MOV (ProRes 4444, keeps transparency)</option>
                <option value="webm">WebM (VP9, keeps transparency)</option>
              </select>
            </div>
            <div className="hint">
              {frameTimes(scene).length} frames at {scene.fps} fps, {scene.loop ? 'one full loop' : 'start to end'}, painted exactly as playback paints them.
              {transparent && format === 'mp4' && ' This scene has no background; MP4 cannot keep transparency, so use MOV or WebM.'}
            </div>
          </>
        ) : (
          <div className="hint">
            The picture at the playhead ({clock.time.toFixed(2)} s) as a PNG{transparent ? ' with a transparent background' : ''}.
          </div>
        )}
        <div className="hint path">
          {nas?.nas === false ? (
            <span className="warn">The NAS is not mounted. Nothing can be exported until it is.</span>
          ) : (
            <>Saved to {nas?.exports ?? 'the project folder on the NAS'}/{scene.name}/</>
          )}
        </div>
        {state.progress && state.busy && (
          <div className="progress">
            <i style={{ width: (state.progress[0] / state.progress[1]) * 100 + '%' }} />
            <span>
              Frame {state.progress[0]} of {state.progress[1]}
            </span>
          </div>
        )}
        {state.done && <div className="done">Saved {state.done}</div>}
        {state.error && <div className="warn">{state.error}</div>}
        <div className="dialog-actions">
          {state.busy ? (
            <button onClick={() => (cancel.current = true)}>Cancel</button>
          ) : (
            <button className="primary" onClick={run} disabled={nas?.nas === false}>
              Export {kind === 'still' ? `${exportSize(scene, width * 2).width} px still` : `${size.width} px video`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
