// Branching: every branch ends by splitting into smaller copies of itself.
// Levels, the angle between children, how much each one shrinks and how crooked
// they grow set the whole tree. Growth lets it grow level by level on the timeline.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, mix, sin, tint, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Branching',
    [
      num('levels', 'Levels', 8, 1, 11, '', 1, 1, 12),
      num('angle', 'Angle', 26, 0, 90, '°', 0.5, 0, 180),
      pct('shrink', 'Shrink', 74, 95),
      pct('crooked', 'Crookedness', 35),
      pct('growth', 'Growth', 100),
    ],
    undefined,
    { topic: 'branching' },
  ),
  group('Shape', [
    num('forks', 'Children', 2, 2, 4),
    num('height', 'Trunk length', 190, 40, 400),
    num('width', 'Trunk width', 22, 2, 60),
    pct('lean', 'Lean', 0, 100),
    pct('reach', 'Reach for light', 30),
    pigment('bark', 'Bark', 0x3a2d26),
    pigment('barkLight', 'Bark light', 0x8a6a4c),
  ]),
  group('Leaves', [pct('leaves', 'Amount', 70, 150), num('leaf', 'Leaf size', 7, 2, 24), pigment('green', 'Leaves', 0x5d8a2e), pigment('green2', 'Second leaves', 0xc9b437)], 'leaves'),
  group('Blossom', [pct('blossom', 'Amount', 40), pigment('flower', 'Blossom', 0xf6c9d2)], 'blossom', { off: true }),
  group('Wind', [pct('sway', 'Sway', 60, 200)], 'wind'),
]

interface Ctx {
  b: Brush
  p: Record<string, number>
  grown: number
  tips: { x: number; y: number; a: number; d: number }[]
}
// One branch: a slightly crooked, tapering stroke, then its children.
function branch(c: Ctx, x: number, y: number, a: number, len: number, w: number, depth: number, id: number) {
  const { b, p } = c
  const part = clamp(c.grown - depth)
  if (part <= 0) return
  const r = b.fork(id)
  const crook = p.crooked / 100
  const L = len * (0.82 + r() * 0.36) * part
  const steps = Math.max(3, Math.round(L / 9))
  const pts: XY[] = [[x, y]]
  let ang = a,
    px = x,
    py = y
  const bend = (r() - 0.5) * crook * 1.3
  for (let i = 1; i <= steps; i++) {
    ang += bend / steps + (r() - 0.5) * crook * 0.5
    // Upper branches lean toward the light.
    ang += (Math.atan2(-1, 0) - ang) * (p.reach / 100) * 0.05
    px += cos(ang) * (L / steps)
    py += sin(ang) * (L / steps)
    pts.push([px, py])
  }
  const tipW = w * Math.pow(p.shrink / 100, 1.3) * (part < 1 ? 0.4 : 1)
  b.motion = depth * depth * 0.5 * (p.sway / 60)
  // Shaded side, then the lit side of the bark.
  b.path(pts, w, tipW, p.bark)
  const lit = pts.map(([u, v], i): XY => [u - w * 0.22 * (1 - i / pts.length), v - w * 0.12])
  if (w > 2.5) b.path(lit, w * 0.4, tipW * 0.4, mix(p.bark, p.barkLight, 0.55), 0.8)
  if (part < 1 || depth + 1 >= p.levels) {
    if (part >= 0.999) c.tips.push({ x: px, y: py, a: ang, d: depth })
    return
  }
  const n = Math.round(p.forks)
  const spread = (p.angle * Math.PI) / 180
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1) - 0.5
    const turn = u * 2 * spread + (r() - 0.5) * crook * 0.6
    branch(c, px, py, ang + turn, len * (p.shrink / 100), tipW, depth + 1, id * 4 + k + 1)
  }
}

export function paintTree(b: Brush, s: Settings) {
  const p = s.p
  const c: Ctx = { b, p, grown: (p.growth / 100) * p.levels, tips: [] }
  b.relief = 0.85
  const lean = (p.lean / 100) * 0.5
  branch(c, 0, 0, -Math.PI / 2 + lean, p.height, p.width, 0, 1)
  // Leaves gather at the tips once the tree has grown.
  const leafy = clamp((c.grown - p.levels + 1.2) / 1.2)
  if (s.mods.leaves && leafy > 0) {
    b.relief = 0.7
    const r = b.fork(77)
    const per = Math.round((p.leaves / 100) * 13 * leafy)
    for (const t of c.tips) {
      b.motion = (t.d + 2) * (t.d + 2) * 0.5 * (p.sway / 60)
      for (let k = 0; k < per; k++) {
        const a = r() * Math.PI * 2,
          d = Math.sqrt(r()) * p.leaf * 3.2
        const x = t.x + cos(a) * d,
          y = t.y + sin(a) * d * 0.8
        const light = clamp(0.5 - y / 1600 + (r() - 0.5) * 0.6 - cos(a) * 0.15)
        const col = tint(mix(p.green, p.green2, light), (r() - 0.5) * 0.3)
        b.dab(x, y, p.leaf * (0.6 + r() * 0.5), p.leaf * (0.3 + r() * 0.25), t.a + (r() - 0.5) * 1.8, col, 0.95, 2)
      }
      if (s.mods.blossom && r() < p.blossom / 100) b.dab(t.x, t.y, p.leaf * 0.55, p.leaf * 0.5, r() * 3, mix(p.flower, 0xffffff, r() * 0.4))
    }
  }
}

export const branchingTree: Kind = {
  id: 'branching-tree',
  name: 'Branching tree',
  category: 'Trees',
  topics: ['branching'],
  frame: 'local',
  sections,
  paint: paintTree,
}
