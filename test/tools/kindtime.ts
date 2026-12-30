// Times one paint of a kind: node test/tools/kindtime.ts <kind> [key=value ...]
import { kinds } from '../../src/objects/index.ts'
import { Brush } from '../../src/marks/brush.ts'
import { settings } from '../../src/fields.ts'
const kind = kinds[process.argv[2]]
const s = settings(kind.sections)
for (const a of process.argv.slice(3)) s.p[a.split('=')[0]] = +a.split('=')[1]
for (const time of [0, 1, 2]) {
  const b = new Brush(1, s)
  const t0 = performance.now()
  kind.paint(b, s, { time, duration: 10, loop: true, landmarks: [] })
  console.log('time', time, 'ms', Math.round(performance.now() - t0), 'marks', b.n)
}
