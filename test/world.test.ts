import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Brush, stride } from '../src/paint/brush.ts'
import { preset } from '../src/presets.ts'
import { type Layer, type Kind, createLayer, specs, readPainting } from '../src/model.ts'
import { painters } from '../src/world/index.ts'

function plan(l: Layer, seed = 3054, aspect = 1.5) {
  const b = new Brush(l, seed, aspect)
  painters[l.kind](b)
  return b.buffer.slice(0, b.n * stride)
}
test('All studies round-trip without losing modifier states or palettes', () => {
  for (let i = 0; i < 5; i++) {
    const w = preset(i)
    assert.deepEqual(readPainting(JSON.parse(JSON.stringify(w))), w)
  }
})
test('Flock & Flowers keeps the meadow, blooms and flight without the scenery', () => {
  const original = preset()
  const cut = preset(4)
  const kinds = ['poppies', 'daisies', 'alliums', 'cornflowers', 'grass', 'wildflowers', 'meadow', 'birds']
  assert.deepEqual(cut.layers.map((l) => l.kind), kinds)
  const expected = original.layers.filter((l) => kinds.includes(l.kind))
  expected.find((l) => l.kind === 'meadow')!.p.extension = 0
  assert.deepEqual(cut.layers, expected)
  assert.equal(cut.seed, original.seed)
  assert.deepEqual(cut.motion, original.motion)
  assert.equal(cut.style.mods.ground, false)
  assert.equal(original.style.mods.ground, true)
})
test('Reject unknown generators, excessive layers and duplicate IDs', () => {
  const world = preset()
  assert.throws(() => readPainting({ ...world, layers: Array(65).fill(world.layers[0]) }))
  assert.throws(() => readPainting({ ...world, layers: [world.layers[0], world.layers[0]] }))
  assert.throws(() => readPainting({ ...world, layers: [{ ...world.layers[0], kind: 'constructor' as Kind }] }))
})
for (const kind of Object.keys(specs) as Kind[]) {
  test(kind + ' is deterministic and emits finite brush marks at varied aspect ratios', () => {
    const l = createLayer(kind)
    const original = plan(l)
    assert(original.length > 0)
    assert.deepEqual(plan(l), original)
    assert.notDeepEqual(plan(l, 8427), original)
    for (const a of [0.8, 16 / 9]) {
      const marks = plan(l, 8944, a)
      assert(marks.every(Number.isFinite))
      for (let i = 0; i < marks.length; i += stride) {
        assert(marks[i + 2] > 0 && marks[i + 3] > 0)
        assert(marks[i + 7] >= 0 && marks[i + 7] <= 0xffffff)
      }
    }
    for (const key of Object.keys(l.mods)) {
      const on = l.mods[key]
      l.mods[key] = !on
      assert(plan(l).every(Number.isFinite))
      l.mods[key] = on
    }
    assert.deepEqual(plan(l), original)
  })
}
