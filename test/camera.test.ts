// Zoom and pan: the point under the pointer stays put and the picture keeps to its edges.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moveCamera, place, steps, whole, zoomStep, type Camera } from '../src/editor/camera.ts'

const paper = { width: 1500, height: 1000 }
const panel = { width: 1000, height: 700 }
const under = (cam: Camera, px: number, py: number) => {
  const p = place(cam, panel, paper)
  return [(px - p.left) / p.scale, (py - p.top) / p.scale]
}

test('zoom 1 shows the whole picture, centered', () => {
  const p = place(whole, panel, paper)
  assert.equal(p.crop, null)
  assert.equal(p.left, Math.floor((panel.width - p.width) / 2))
  assert.ok(p.top >= 50 && p.top + p.height <= panel.height - 28 + 1)
})
test('zooming keeps the point under the pointer', () => {
  let cam = whole
  const [x, y] = under(cam, 620, 380)
  for (let i = 0; i < 40; i++) cam = moveCamera(cam, panel, paper, cam.zoom * 1.07, 620, 380)
  assert.ok(cam.zoom > 14)
  const [x2, y2] = under(cam, 620, 380)
  assert.ok(Math.hypot(x2 - x, y2 - y) < 3, `moved from ${x},${y} to ${x2},${y2}`)
})
test('the part shown matches where it sits on screen', () => {
  const cam = moveCamera(whole, panel, paper, 5, 300, 300)
  const p = place(cam, panel, paper)
  assert.ok(p.crop)
  assert.ok(Math.abs(p.crop.w * p.scale - p.shown.width) < 1e-6)
  const [x, y] = under(cam, p.left + p.shown.left, p.top + p.shown.top)
  assert.ok(Math.abs(x - p.crop.x) < 1e-6 && Math.abs(y - p.crop.y) < 0.2)
})
test('moving stops at the edges and answers at once on the way back', () => {
  let cam = moveCamera(whole, panel, paper, 4, 500, 350)
  for (let i = 0; i < 100; i++) cam = moveCamera(cam, panel, paper, 4, 0, 0, 200, 200)
  const p = place(cam, panel, paper)
  assert.deepEqual([p.left, p.top], [28, 50])
  assert.equal(place(moveCamera(cam, panel, paper, 4, 0, 0, -30, -30), panel, paper).left, -2)
})
test('zooming all the way out shows everything again', () => {
  const cam = moveCamera(moveCamera(whole, panel, paper, 9, 100, 600), panel, paper, 0.2, 900, 100)
  assert.equal(cam.zoom, 1)
  assert.equal(place(cam, panel, paper).crop, null)
})
test('buttons go through the steps and stop at the ends', () => {
  let z = 1
  for (const s of steps.slice(1)) assert.equal((z = zoomStep(z, true)), s)
  assert.equal(zoomStep(z, true), z)
  assert.equal(zoomStep(2.7, false), 2)
  assert.equal(zoomStep(1, false), 1)
})
