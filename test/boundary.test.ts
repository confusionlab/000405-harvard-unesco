// The painting engine and the content are independent: the engine knows only marks
// and its own settings, and objects, topics and scenes never reach into the engine.
// Only the editor's frame.ts connects the two.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'

const src = resolve(import.meta.dirname, '../src')
const files = (dir: string) =>
  readdirSync(join(src, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(src, dir, f))
const imports = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/^\s*import\s*'([^']+)'|^\s*(?:import|export)\s[^;=]*?\sfrom\s*'([^']+)'|\bimport\(\s*'([^']+)'\s*\)/gm)].map(([, a, b, c]) => a ?? b ?? c).map((spec) =>
    spec.startsWith('.') ? relative(src, resolve(dirname(file), spec)) : spec,
  )

test('the engine imports only marks, fields, its own files and three', () => {
  for (const file of files('engine'))
    for (const spec of imports(file))
      assert.ok(
        spec === 'three' || spec.startsWith('engine/') || spec === 'marks/brush.ts' || spec === 'fields.ts',
        `${relative(src, file)} imports ${spec}`,
      )
})

test('objects, scenes and marks never import the engine or the editor', () => {
  for (const dir of ['objects', 'scene', 'marks'])
    for (const file of files(dir))
      for (const spec of imports(file))
        assert.ok(!spec.startsWith('engine/') && !spec.startsWith('editor/'), `${relative(src, file)} imports ${spec}`)
})
