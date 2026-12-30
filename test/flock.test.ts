import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Color, InstancedMesh, Matrix4, Vector3 } from 'three'
import { Brush } from '../src/paint/brush.ts'
import { Layout } from '../src/spatial/layout.ts'
import { Flock } from '../src/spatial/flock.ts'
import { buildModel } from '../src/spatial/models.ts'
import { preset } from '../src/presets.ts'
import { painters } from '../src/world/index.ts'
import type { Layer } from '../src/model.ts'

const meadow = preset()
const layer = meadow.layers.find((l) => l.kind === 'birds')!
function layout(l: Layer) {
  const brush = new Brush(l, meadow.seed, meadow.aspect)
  brush.layout = new Layout()
  painters[l.kind](brush)
  return brush.layout
}

test('each bird reaches a flower before taking on pigment, then returns to black', () => {
  const flowers = meadow.layers.slice(0, 4).flatMap((l) => buildModel(l, layout(l), 1500, meadow.seed).blooms)
  const sim = new Flock(layout(layer), layer, 1500, 100, flowers)
  const colors = new Set<number>()
  const hits = []
  for (const [i, b] of sim.birds.entries()) {
    const flower = b.flower!
    colors.add(flower.pigment)
    hits.push(b.hit)
    assert(sim.sample(i, b.hit / 24, new Vector3()).distanceTo(flower.center) < flower.radius)
    assert.equal(sim.pigment(i, (b.hit - 0.01) / 24), 0)
    assert.equal(sim.pigment(i, (b.hit + 0.25) / 24), 1)
    assert.equal(sim.pigment(i, 0.9999), 0)
    assert.deepEqual(sim.sample(i, 0, new Vector3()), sim.sample(i, 1, new Vector3()))
  }
  assert(Math.max(...hits) - Math.min(...hits) > 2)
  assert(colors.size > 10)
})

test('nearby birds change the trajectory, independent of the order frames are visited', () => {
  const all = layout(layer)
  const solo = new Layout()
  solo.birds = all.birds.slice(0, 1)
  const full = new Flock(all, layer, 1500, 100, [])
  const alone = new Flock(solo, layer, 1500, 100, [])
  const replay = new Flock(all, layer, 1500, 100, [])
  const first = full.sample(0, 0.3, new Vector3())
  assert(first.distanceTo(alone.sample(0, 0.3, new Vector3())) > 1)
  replay.sample(0, 0.95, new Vector3())
  assert.deepEqual(first, replay.sample(0, 0.3, new Vector3()))
  assert.equal(alone.pigment(0, 0.6), 0)
})

test('instanced birds hit transformed, windblown flowers and reset when flowers are hidden', () => {
  const birds = layout(layer)
  const b = birds.birds[0]
  b.x = layer.p.cx * 15
  b.phase = 0
  birds.birds = [b]
  const model = buildModel(
    { ...layer, p: { ...layer.p, scale: 120, rotation: 15, x: 6 } },
    birds,
    1500,
    meadow.seed,
  )
  const bedLayer = meadow.layers[0]
  const bed = buildModel(bedLayer, layout(bedLayer), 1500, meadow.seed)
  bed.blooms = [{ center: new Vector3(100, 80, 320), radius: 20, pigment: 0xff1414 }]
  bed.position.x += 52
  bed.updateMatrix()
  bed.matrix.elements[4] += 0.12
  const sim = model.starlings!
  sim.bind([bed], 100)
  sim.draw(10 / 24)
  const mesh = model.children[0] as InstancedMesh
  const matrix = new Matrix4()
  mesh.getMatrixAt(0, matrix)
  const position = new Vector3().setFromMatrixPosition(matrix).applyMatrix4(model.matrix)
  const target = bed.blooms[0].center.clone().applyMatrix4(bed.matrix)
  assert(position.distanceTo(target) < 8)
  const color = new Color()
  sim.draw(0.6)
  mesh.getColorAt(0, color)
  assert(color.r > 0.8)
  sim.bind([], 100)
  sim.draw(0.6)
  mesh.getColorAt(0, color)
  assert(color.r < 0.1)
  sim.draw(0)
  const start = mesh.instanceMatrix.array.slice()
  sim.draw(1)
  assert.deepEqual(mesh.instanceMatrix.array, start)
  model.dispose()
  bed.dispose()
})
