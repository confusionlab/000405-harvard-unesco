// The playhead. Kept apart from React state so playback does not re-render the editor.
import { useEffect, useState, useSyncExternalStore } from 'react'

class Clock {
  time = 0
  playing = false
  duration = 12
  loop = true
  private listeners = new Set<() => void>()
  private started = 0
  private from = 0
  private raf = 0
  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => {
      this.listeners.delete(f)
    }
  }
  private emit() {
    for (const f of this.listeners) f()
  }
  seek(t: number) {
    this.time = Math.max(0, Math.min(this.duration, t))
    this.from = this.time
    this.started = performance.now()
    this.emit()
  }
  play() {
    if (this.playing) return
    if (!this.loop && this.time >= this.duration - 1e-3) this.time = 0
    this.playing = true
    this.from = this.time
    this.started = performance.now()
    const tick = () => {
      if (!this.playing) return
      let t = this.from + (performance.now() - this.started) / 1000
      if (t >= this.duration) {
        if (this.loop) {
          t %= this.duration
          this.from = t
          this.started = performance.now()
        } else {
          t = this.duration
          this.playing = false
        }
      }
      this.time = t
      this.emit()
      if (this.playing) this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
    this.emit()
  }
  pause() {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.emit()
  }
  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }
}
export const clock = new Clock()

export function useTime() {
  return useSyncExternalStore(clock.subscribe, () => clock.time)
}
export function usePlaying() {
  return useSyncExternalStore(clock.subscribe, () => clock.playing)
}
// The playhead, at most a few times a second while playing: for panels that show values.
export function useSlowTime(hz = 6) {
  const [t, set] = useState(clock.time)
  useEffect(() => {
    let last = 0
    return clock.subscribe(() => {
      const now = performance.now()
      if (!clock.playing || now - last > 1000 / hz) {
        last = now
        set(clock.time)
      }
    })
  }, [hz])
  return t
}
