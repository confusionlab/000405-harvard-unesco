import { useLayoutEffect, useRef } from 'react'
import { Brush, clamp } from '../paint/brush'
import { painters } from '../world'
import { createLayer, type Layer, type Kind, specs } from '../model'
import { hex } from './Fields'

// Small swatches use the same generators as the artwork. Isolate one bloom or tree
// and crop to its natural bounds so even thin layers are identifiable in the stack.
const views: Partial<Record<Kind, [number, number, number]>> = {
  sky: [820, 150, 640],
  clouds: [213, 169, 500],
  meadow: [770, 623, 486],
  grass: [640, 883, 218],
  wildflowers: [690, 700, 190],
  hills: [550, 367, 350],
  fence: [705, 385, 144],
  birds: [700, 145, 215],
}
const cache = new Map<string, HTMLCanvasElement>()
function miniature(layer: Layer) {
  const k = layer.kind,
    l = createLayer(k),
    p = l.p
  const swatches = specs[k].flatMap((s) => s.fields.filter((f) => f.color).map((f) => f.key))
  const id = k + swatches.map((key) => layer.p[key]).join('-')
  if (cache.has(id)) return cache.get(id)!
  for (const key of swatches) p[key] = layer.p[key]
  const flower = ['poppies', 'daisies', 'alliums', 'cornflowers'].includes(k)
  if (flower || k === 'trees' || k === 'birds') p.count = 1
  if (flower) {
    p.variance = 0
    p.start = p.end = 82
  }
  if (k === 'birds') p.spread = p.arc = 0
  const b = new Brush(l, 183, 1.5)
  painters[k](b)
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 68
  const ctx = canvas.getContext('2d')!
  const [x, y, width] =
    views[k] ??
    (flower
      ? [b.buffer[0], b.buffer[1], 90]
      : k === 'fox'
        ? [b.anchor[0], b.anchor[1] - 21, 192]
        : k === 'trees'
          ? [b.anchor[0], b.anchor[1] - 197, 435]
          : [b.anchor[0], b.anchor[1] - 61, 282])
  let cx = x,
    cy = y,
    span = width
  if (flower) {
    l.mods.stems = false
    const head = new Brush(l, 183, 1.5)
    painters[k](head)
    cx = head.buffer[0]
    cy = head.buffer[1]
    if (k !== 'alliums' && k !== 'poppies') {
      cx = head.buffer[(head.n - 1) * 12]
      cy = head.buffer[(head.n - 1) * 12 + 1]
    }
    span = p.radius * 1.92
  }
  if (k === 'birds') {
    cx = b.buffer[0]
    cy = b.buffer[1]
    span = 75
  }
  ctx.fillStyle = flower
    ? '#3f4d2d'
    : k === 'cottage'
      ? '#86977b'
      : k === 'fox'
        ? '#818535'
        : k === 'birds' || k === 'clouds'
          ? '#8ba6b9'
          : k === 'fence'
            ? '#95954f'
            : '#7f9279'
  ctx.fillRect(0, 0, 96, 68)
  const d = b.buffer,
    z = 96 / span
  for (let i = 0; i < b.n * 12; i += 12) {
    const u = 48 + (d[i] - cx) * z,
      v = 34 + (d[i + 1] - cy) * z,
      R = d[i + 2] * z,
      S = d[i + 3] * z
    if (u + R + S < 0 || v + R + S < 0 || u - R - S > 96 || v - R - S > 68) continue
    ctx.fillStyle = hex(d[i + 7])
    ctx.globalAlpha = clamp(d[i + 5])
    ctx.beginPath()
    ctx.ellipse(u, v, R, S, d[i + 4], 0, Math.PI * 2)
    ctx.fill()
  }
  if (cache.size > 80) cache.delete(cache.keys().next().value!)
  cache.set(id, canvas)
  return canvas
}
export function Thumb({ layer }: { layer: Layer }) {
  const el = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    el.current!.getContext('2d')!.drawImage(miniature(layer), 0, 0)
  }, [layer])
  return <canvas aria-hidden="true" width={96} height={68} className="thumb" ref={el} />
}
