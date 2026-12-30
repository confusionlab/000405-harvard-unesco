// Zoom and pan for the picture. Zoom 1 shows all of it.
import type { Crop } from '../engine/engine.ts'
import { clamp } from '../marks/brush.ts'

export interface Camera {
  zoom: number
  // The point of the picture in the middle of the panel, as fractions of its size.
  x: number
  y: number
}
interface Size {
  width: number
  height: number
}
export const whole: Camera = { zoom: 1, x: 0.5, y: 0.5 }
export const steps = [1, 1.5, 2, 3, 4, 6, 8, 12, 16]
const most = steps[steps.length - 1]
// Room around the picture, with the view switch above it.
const pad = 28,
  head = 50

function measure(cam: Camera, panel: Size, paper: Size) {
  const fit = Math.min((panel.width - pad * 2) / paper.width, (panel.height - pad - head) / paper.height) * cam.zoom
  const w = Math.max(10, Math.floor(paper.width * fit)),
    h = Math.max(10, Math.floor(paper.height * fit))
  // Center what fits. Otherwise stop at the picture's own edges.
  const along = (middle: number, size: number, room: number, before: number, after: number) =>
    size <= room - before - after ? Math.max(before, (room - size) / 2) : clamp(room / 2 - middle * size, room - after - size, before)
  return { w, h, left: along(cam.x, w, panel.width, pad, pad), top: along(cam.y, h, panel.height, head, pad) }
}
// Where the picture sits in the panel, and the part of it that shows, in screen pixels.
export function place(cam: Camera, panel: Size, paper: Size) {
  const m = measure(cam, panel, paper)
  const left = Math.floor(m.left),
    top = Math.floor(m.top)
  const x = Math.max(0, -left),
    y = Math.max(0, -top)
  const w = Math.max(1, Math.min(m.w, panel.width - left) - x),
    h = Math.max(1, Math.min(m.h, panel.height - top) - y)
  const scale = m.w / paper.width
  const crop: Crop | null =
    w === m.w && h === m.h
      ? null
      : { x: (x / m.w) * paper.width, y: (y / m.h) * paper.height, w: (w / m.w) * paper.width, h: (h / m.h) * paper.height }
  return { left, top, width: m.w, height: m.h, scale, shown: { left: x, top: y, width: w, height: h }, crop }
}
// Zoom so that the point of the picture under (px, py) in the panel stays there, then
// move by (dx, dy).
export function moveCamera(cam: Camera, panel: Size, paper: Size, zoom: number, px: number, py: number, dx = 0, dy = 0): Camera {
  const from = measure(cam, panel, paper)
  const next = { zoom: clamp(zoom, 1, most), x: 0, y: 0 }
  const to = measure(next, panel, paper)
  const left = px + dx - ((px - from.left) / from.w) * to.w,
    top = py + dy - ((py - from.top) / from.h) * to.h
  next.x = (panel.width / 2 - left) / to.w
  next.y = (panel.height / 2 - top) / to.h
  // Keep what the edges allow, so moving back answers at once.
  const kept = measure(next, panel, paper)
  return { zoom: next.zoom, x: (panel.width / 2 - kept.left) / kept.w, y: (panel.height / 2 - kept.top) / kept.h }
}
export const zoomStep = (zoom: number, up: boolean) =>
  up ? (steps.find((s) => s > zoom * 1.01) ?? most) : ([...steps].reverse().find((s) => s < zoom * 0.99) ?? 1)
