// The document model: assets inside assets, overrides that survive changes,
// duplicates, where-used, timeline tracks, and saves that never overwrite newer work.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { kinds } from '../src/objects/index.ts'
import {
  animate,
  childSettings,
  duplicateAsset,
  makeUnique,
  newPlace,
  newSpread,
  sample,
  setKey,
  whereUsed,
  wouldCycle,
} from '../src/scene/model.ts'
import { Evaluator } from '../src/scene/evaluate.ts'
import { readAsset, readScene } from '../src/scene/validate.ts'
import type { Asset, Scene } from '../src/scene/types.ts'
import { Store, Conflict } from '../server/store.ts'

const flower = (id: string, p: Record<string, number>): Asset => ({
  version: 1,
  id,
  name: id,
  category: 'Plants',
  kind: 'flower',
  params: { p, mods: {} },
  children: [],
})
const group = (id: string, children: Asset['children']): Asset => ({
  version: 1,
  id,
  name: id,
  category: 'Fields',
  kind: 'group',
  params: { p: {}, mods: {} },
  children,
})
const scene = (id: string, children: Scene['children']): Scene => ({
  version: 1,
  id,
  name: id,
  aspect: 1.5,
  background: null,
  duration: 6,
  fps: 30,
  loop: true,
  seed: 7,
  engine: {},
  motion: { p: {}, mods: {} },
  children,
  tracks: [],
})

test('a local override survives a change to the original', () => {
  const poppy = flower('poppy', { radius: 30, base: 0xd11d0f })
  const over = { p: { base: 0xff9900 } }
  poppy.params.p.radius = 44
  const s = childSettings(poppy, over, kinds)
  assert.equal(s.p.radius, 44, 'follows the original')
  assert.equal(s.p.base, 0xff9900, 'keeps its own change')
})

test('where-used finds direct and indirect users', () => {
  const poppy = flower('poppy', {})
  const field = group('poppy-field', [newSpread(['poppy', 'daisy'])])
  const meadow = group('meadow-mix', [newPlace('poppy-field')])
  const s1 = scene('summer', [newPlace('meadow-mix')])
  const s2 = scene('spring', [newPlace('poppy')])
  const used = whereUsed('poppy', [poppy, field, meadow], [s1, s2])
  assert.deepEqual(used.direct.map((u) => u.id).sort(), ['poppy-field', 'spring'])
  assert.deepEqual(used.indirect.map((u) => u.id).sort(), ['meadow-mix', 'summer'])
})

test('an asset can never contain itself', () => {
  const assets = new Map<string, Asset>([
    ['a', group('a', [newPlace('b')])],
    ['b', group('b', [newPlace('c')])],
    ['c', group('c', [])],
  ])
  assert.equal(wouldCycle('c', 'a', assets), true)
  assert.equal(wouldCycle('a', 'c', assets), false)
  assert.equal(wouldCycle('a', 'a', assets), true)
})

test('a duplicate no longer follows the original', () => {
  const poppy = flower('poppy', { radius: 30 })
  const copy = duplicateAsset(poppy, (id) => id === 'poppy')
  assert.notEqual(copy.id, poppy.id)
  poppy.params.p.radius = 50
  assert.equal(copy.params.p.radius, 30)
  const unique = makeUnique(poppy, { p: { petals: 9 } }, kinds, () => false)
  assert.equal(unique.params.p.petals, 9, 'bakes in how it looked in place')
})

test('tracks: keys, easing and holding', () => {
  let keys = setKey([], 0, 0)
  keys = setKey(keys, 2, 10)
  assert.equal(sample(keys, -1), 0)
  assert.equal(sample(keys, 1), 5)
  assert.equal(sample(keys, 3), 10)
  keys[0].ease = 'hold'
  assert.equal(sample(keys, 1.9), 0)
  const sections = kinds.flower.sections
  const s = animate({ p: { radius: 20 }, mods: {} }, sections, [{ id: 't', target: 'x', key: 'p:radius', keys: [{ t: 0, v: 10, ease: 'linear' }, { t: 1, v: 30, ease: 'linear' }] }], 'x', 'p:', 0.5)
  assert.equal(s.p.radius, 20)
})

test('changing a flower repaints every field that uses it', () => {
  const assets = new Map<string, Asset>([
    ['poppy', flower('poppy', { form: 0 })],
    ['daisy', flower('daisy', { form: 1 })],
    ['field', group('field', [newSpread(['poppy', 'daisy'], {}, { count: 12, w: 400, h: 100 })])],
  ])
  const list = [newPlace('field', { x: 100, y: 500 })]
  const ev = new Evaluator(kinds)
  const frame = { time: 0, duration: 6, loop: true, seed: 1, width: 1500, height: 1000, tracks: [] }
  const a = ev.evaluate(list, assets, frame).items[0]
  const same = ev.evaluate(list, assets, frame).items[0]
  assert.equal(a.version, same.version, 'nothing changed, nothing repainted')
  assets.set('poppy', flower('poppy', { form: 0, radius: 60 }))
  const b = ev.evaluate(list, assets, frame).items[0]
  assert.notEqual(a.version, b.version)
  assert.ok(b.count > 0)
  const blooms = ev.evaluate(list, assets, frame).landmarks.filter((l) => l.tag === 'bloom')
  assert.equal(blooms.length, 12, 'each flower publishes where its bloom is')
})

test('untrusted JSON is checked before it is used', () => {
  assert.throws(() => readAsset({ version: 1, id: '../x', name: 'x', kind: 'flower' }))
  const ok = readAsset({ version: 1, id: 'ok', name: 'Ok', category: '', kind: 'flower', params: { p: { radius: 'big' } }, children: [] })
  assert.deepEqual(ok.params.p, {}, 'drops values that are not numbers')
  const s = readScene({ ...scene('s', []), background: null })
  assert.equal(s.background, null, 'keeps a transparent background')
})

test('a save based on an old copy never overwrites newer work', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'library-'))
  try {
    const store = new Store(dir)
    const first = await store.write('assets', 'poppy', flower('poppy', { radius: 30 }), null)
    const second = await store.write('assets', 'poppy', flower('poppy', { radius: 40 }), first.rev)
    await assert.rejects(store.write('assets', 'poppy', flower('poppy', { radius: 99 }), first.rev), Conflict)
    const saved = JSON.parse(await readFile(join(dir, 'assets', 'poppy.json'), 'utf8'))
    assert.equal(saved.params.p.radius, 40)
    // An edit made outside the editor counts as newer work too.
    await writeFile(join(dir, 'assets', 'poppy.json'), JSON.stringify(flower('poppy', { radius: 50 })))
    await assert.rejects(store.write('assets', 'poppy', flower('poppy', { radius: 1 }), second.rev), Conflict)
    await assert.rejects(store.write('assets', 'poppy', flower('poppy', {}), null), Conflict, 'creating over an existing file')
  } finally {
    await rm(dir, { recursive: true })
  }
})
