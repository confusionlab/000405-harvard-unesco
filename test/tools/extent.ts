// Prints each kind's extent around its origin at default settings.
import { kinds } from '../../src/objects/index.ts'
import { Brush, bounds } from '../../src/marks/brush.ts'
import { settings } from '../../src/fields.ts'
for (const k of Object.values(kinds)) {
  const s = settings(k.sections)
  const b = new Brush(7, s, 1500, 1000)
  k.paint(b, s, { time: 2, duration: 12, loop: true, landmarks: [] })
  const m = b.marks()
  const bb = bounds(m)
  console.log(k.id.padEnd(16), k.frame, JSON.stringify(bb, (_, v) => (typeof v === 'number' ? Math.round(v) : v)))
}
