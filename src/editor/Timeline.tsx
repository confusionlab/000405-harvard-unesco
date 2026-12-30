// Under the picture: play, scrub, and the keys of every animated property.
import { useRef, useState } from 'react'
import { Pause, Play, Repeat, SkipBack, Trash2, ArrowRightToLine } from 'lucide-react'
import { engineSections } from '../engine/settings.ts'
import { kinds } from '../objects/index.ts'
import { motionSections, placementSection, spreadSections } from '../scene/model.ts'
import type { Ease, Scene, Track } from '../scene/types.ts'
import { clock, usePlaying, useTime } from './clock.ts'
import { easeKey, moveKey, removeKey, removeTrack } from './edit.ts'
import { library, useLibrary } from './library.ts'
import type { View } from './frame.ts'

function describe(scene: Scene, track: Track) {
  const [prefix, key] = track.key.split(':')
  const find = (sections: { fields: { key: string; label: string }[] }[]) => sections.flatMap((s) => s.fields).find((f) => f.key === key)?.label ?? key
  if (track.target === 'engine') return { who: 'Painting engine', what: find(engineSections) }
  if (track.target === 'scene') return { who: 'Scene', what: find(motionSections) }
  const c = scene.children.find((c) => c.id === track.target)
  if (!c) return { who: 'Removed', what: key }
  const asset = c.type === 'place' ? library.get('assets', c.asset) : undefined
  const who = c.name ?? asset?.name ?? 'Spread'
  if (prefix === 'at') return { who, what: find([placementSection]) }
  if (prefix === 'spread') return { who, what: find(spreadSections) }
  return { who, what: asset ? find(kinds[asset.kind]?.sections ?? []) : key }
}
const fmt = (t: number) => t.toFixed(2)

export function Timeline({ view, select }: { view: View; select: (id: string | null) => void }) {
  const lib = useLibrary()
  const time = useTime()
  const playing = usePlaying()
  const lane = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<{ track: string; t: number } | null>(null)
  const scene = view.type === 'scenes' ? lib.get('scenes', view.id) : undefined
  const duration = view.duration
  const fps = scene?.fps ?? 30
  const toTime = (clientX: number) => {
    const r = lane.current!.getBoundingClientRect()
    return Math.max(0, Math.min(duration, ((clientX - r.left) / r.width) * duration))
  }
  const snap = (t: number) => Math.round(t * fps) / fps
  const scrub = (e: React.PointerEvent) => {
    clock.pause()
    clock.seek(snap(toTime(e.clientX)))
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => clock.seek(snap(toTime(ev.clientX)))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const dragKey = (e: React.PointerEvent, track: Track, t: number) => {
    e.stopPropagation()
    setPicked({ track: track.id, t })
    clock.pause()
    clock.seek(t)
    let from = t
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const to = snap(toTime(ev.clientX))
      if (Math.abs(to - from) < 1e-6) return
      const now = library.get('scenes', scene!.id)!
      library.change('scenes', now.id, moveKey(now, track.id, from, to), 'move-key' + track.id)
      from = to
      setPicked({ track: track.id, t: to })
      clock.seek(to)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const ticks: number[] = []
  const step = duration > 30 ? 5 : duration > 12 ? 2 : 1
  for (let s = 0; s <= duration + 1e-6; s += step) ticks.push(s)
  const pickedKey = picked && scene?.tracks.find((t) => t.id === picked.track)?.keys.find((k) => Math.abs(k.t - picked.t) < 1e-4)
  const tracks = scene?.tracks ?? []
  return (
    <section
      className="timeline"
      onKeyDown={(e) => {
        if ((e.key === 'Backspace' || e.key === 'Delete') && picked && scene) {
          e.stopPropagation()
          library.change('scenes', scene.id, removeKey(library.get('scenes', scene.id)!, picked.track, picked.t))
          setPicked(null)
        }
      }}
      tabIndex={-1}
    >
      <div className="transport">
        <button className="icon" aria-label="Go to start" title="Go to start (Home)" onClick={() => clock.seek(0)}>
          <SkipBack />
        </button>
        <button className="icon play" aria-label={playing ? 'Pause' : 'Play'} title="Play or pause (Space)" onClick={() => clock.toggle()}>
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="clock-readout">
          {fmt(time)} <span className="subtle">/ {fmt(duration)} s</span>
        </span>
        {scene && (
          <button
            className={'toggle small' + (scene.loop ? ' on' : '')}
            title={scene.loop ? 'Plays in a loop' : 'Plays once, from start to end'}
            onClick={() => library.change('scenes', scene.id, { ...scene, loop: !scene.loop })}
          >
            {scene.loop ? <Repeat /> : <ArrowRightToLine />} {scene.loop ? 'Loop' : 'Once'}
          </button>
        )}
        {pickedKey && scene && (
          <div className="key-tools">
            <span className="subtle">Key at {fmt(pickedKey.t)} s</span>
            <select
              aria-label="Easing"
              value={pickedKey.ease}
              onChange={(e) => library.change('scenes', scene.id, easeKey(scene, picked!.track, pickedKey.t, e.target.value as Ease))}
            >
              <option value="smooth">Smooth</option>
              <option value="linear">Linear</option>
              <option value="hold">Hold</option>
            </select>
            <button
              className="icon small"
              aria-label="Delete key"
              title="Delete key (Delete)"
              onClick={() => {
                library.change('scenes', scene.id, removeKey(scene, picked!.track, pickedKey.t))
                setPicked(null)
              }}
            >
              <Trash2 />
            </button>
          </div>
        )}
      </div>
      <div className="tracks scroll">
        <div className="track-row ruler-row">
          <div className="track-label" />
          <div className="lane ruler" ref={lane} onPointerDown={scrub}>
            {ticks.map((s) => (
              <span key={s} className="tick" style={{ left: (s / duration) * 100 + '%' }}>
                {s}s
              </span>
            ))}
            <i className="playhead" style={{ left: (time / duration) * 100 + '%' }} />
          </div>
        </div>
        {!tracks.length && (
          <div className="hint timeline-hint">
            {scene ? 'Click the ◆ beside any property in the inspector to animate it. Keys appear here.' : 'Open a scene to animate its properties.'}
          </div>
        )}
        {scene &&
          tracks.map((track) => {
            const d = describe(scene, track)
            return (
              <div className="track-row" key={track.id}>
                <div className="track-label" onClick={() => track.target !== 'engine' && track.target !== 'scene' && select(track.target)}>
                  <span className="who">{d.who}</span>
                  <span className="what">{d.what}</span>
                  <button className="icon small" aria-label={'Remove animation of ' + d.what} title="Remove this animation" onClick={() => library.change('scenes', scene.id, removeTrack(scene, track.id))}>
                    <Trash2 />
                  </button>
                </div>
                <div className="lane" onPointerDown={scrub}>
                  {track.keys.slice(1).map((k, i) => (
                    <span key={i} className="span" style={{ left: (track.keys[i].t / duration) * 100 + '%', width: ((k.t - track.keys[i].t) / duration) * 100 + '%' }} />
                  ))}
                  {track.keys.map((k) => (
                    <button
                      key={k.t}
                      className={'keyframe' + (picked?.track === track.id && Math.abs(picked.t - k.t) < 1e-4 ? ' on' : '')}
                      style={{ left: (k.t / duration) * 100 + '%' }}
                      aria-label={`Key at ${fmt(k.t)} seconds`}
                      onPointerDown={(e) => dragKey(e, track, k.t)}
                    />
                  ))}
                  <i className="playhead" style={{ left: (time / duration) * 100 + '%' }} />
                </div>
              </div>
            )
          })}
      </div>
    </section>
  )
}
