// Every STEM topic has its first object, a study scene that uses it, and params
// that change what it paints. Objects that move on their own keep moving.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { kinds } from '../src/objects/index.ts'
import { topics } from '../src/objects/topics.ts'
import { Brush } from '../src/marks/brush.ts'
import { settings, clampTo } from '../src/fields.ts'
import type { Kind } from '../src/objects/kind.ts'
import type { Settings } from '../src/fields.ts'

const library = new URL('../library/', import.meta.url)
const json = (path: string) => JSON.parse(readFileSync(new URL(path, library), 'utf8'))

function paint(kind: Kind, s: Settings, time: number) {
  const b = new Brush(11, s)
  kind.paint(b, s, { time, duration: 12, loop: true, landmarks: [] })
  return createHash('sha256').update(new Uint8Array(b.marks().buffer, 0, b.n * 12 * 4)).digest('hex')
}

for (const topic of topics) {
  const kind = Object.values(kinds).find((k) => k.topics?.[0] === topic.id)
  test(`${topic.name}: its first object answers to its params`, () => {
    assert.ok(kind, `no object is built on ${topic.id}`)
    const scene = json(`scenes/study-${topic.id}.json`)
    const used = scene.children.flatMap((c: { asset?: string; mix?: { asset: string }[] }) => [c.asset, ...(c.mix ?? []).map((m) => m.asset)])
    assert.ok(
      used.some((id: string) => id && json(`assets/${id}.json`).kind === kind.id),
      `study-${topic.id} does not use ${kind.id}`,
    )
    const base = settings(kind.sections)
    const time = 4
    const fields = kind.sections.filter((s) => s.topic === topic.id).flatMap((s) => s.fields)
    assert.ok(fields.length > 0, `${kind.id} has no ${topic.id} params`)
    const set = (from: Settings, key: string, v: number): Settings => ({ p: { ...from.p, [key]: v }, mods: { ...from.mods } })
    // Some params only matter in some states: how fast a pattern forms shows only
    // while it is still forming. So each param may also be tried with another of
    // the same rule's params at its lowest.
    const states = [base, ...fields.map((g) => set(base, g.key, g.min))]
    for (const f of fields) {
      const span = f.max - f.min
      const up = clampTo(f, f.start + span * 0.35)
      const v = up !== f.start ? up : clampTo(f, f.start - span * 0.35)
      const answers = states.some((st) => st.p[f.key] === f.start && paint(kind, set(st, f.key, v), time) !== paint(kind, st, time))
      assert.ok(answers, `${kind.id}: ${f.label} ${f.start} → ${v} changed nothing`)
    }
    if (kind.animated?.(base)) assert.notEqual(paint(kind, base, 1), paint(kind, base, 3), `${kind.id} stands still`)
  })
}
