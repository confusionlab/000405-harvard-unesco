// Prints how many fireflies are lit around a given time.
import { kinds } from '../../src/objects/index.ts'
import { Brush } from '../../src/marks/brush.ts'
import { settings } from '../../src/fields.ts'
const k = kinds.fireflies
const s = settings(k.sections, { p: { count: 90, w: 1300, h: 380, size: 10, halo: 85 } })
const seed = Number(process.argv[2] ?? 1)
const out: string[] = []
for (let t = Number(process.argv[3] ?? 14); t < Number(process.argv[3] ?? 14) + 1.3; t += 0.05) {
  const b = new Brush(seed, s)
  k.paint(b, s, { time: t, duration: 16, loop: false, landmarks: [] })
  let lit = 0
  for (let i = 0; i < b.n; i++) if (b.buffer[i * 12 + 10] > 0.6 && b.buffer[i * 12 + 2] < 10) lit++
  out.push(`${t.toFixed(2)}:${lit}`)
}
console.log(out.join(' '))
