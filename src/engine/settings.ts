// The painting engine's own settings. They set the look of every scene; a scene can
// change any of them on top. Objects have no say in these.
import { group, num, pct, pigment, type Section } from '../fields.ts'

export const engineSections: Section[] = [
  group(
    'Reaction',
    [
      pct('react', 'Strength', 90, 150),
      pct('bleed', 'Color bleed', 80, 200),
      pct('bend', 'Strokes bend around things', 80, 200),
      pct('shade', 'Light and shadow', 65, 200),
      pct('stir', 'Stirred by moving things', 75, 200),
      num('reach', 'Reach', 70, 15, 220),
    ],
    'react',
  ),
  group(
    'Light',
    [
      num('lightAngle', 'Comes from', 135, 0, 360, '°'),
      pct('lightHeight', 'Height', 42),
      pct('split', 'Warm light, cool shade', 40),
      pigment('lightColor', 'Light', 0xffe2a8),
      pigment('shadowColor', 'Shade', 0x34407a),
    ],
    'light',
  ),
  group(
    'Palette',
    [
      pct('pull', 'Pull to palette', 18),
      pigment('c1', 'Palette 1', 0x2c3a5c),
      pigment('c2', 'Palette 2', 0x5f8a4a),
      pigment('c3', 'Palette 3', 0xc8b14a),
      pigment('c4', 'Palette 4', 0xd2492c),
      pigment('c5', 'Palette 5', 0xf2e3c2),
      pigment('c6', 'Palette 6', 0x7da3c4),
    ],
    'palette',
  ),
  group('Brush', [
    num('size', 'Brush size', 100, 45, 220, '%'),
    num('length', 'Stroke length', 100, 40, 220, '%'),
    pct('dry', 'Dry brush', 58),
    pct('bristles', 'Bristles', 61),
    num('scatter', 'Scatter', 0, 0, 12, '', 0.1),
  ]),
  group('Underpainting', [pct('under', 'Coverage', 75), num('underSize', 'Stroke size', 100, 40, 260, '%')], 'under'),
  group(
    'Overpainting',
    [
      pct('over', 'Coverage', 38),
      num('overSize', 'Stroke size', 100, 40, 260, '%'),
      pct('variation', 'Pigment variation', 55),
      pct('dots', 'Color dots', 30),
    ],
    'over',
  ),
  group('Broken edges', [num('warp', 'Displacement', 1.25, 0, 6, '', 0.1), num('tooth', 'Scale', 3, 1, 12, '', 0.1)], 'edge'),
  group(
    'Pigment',
    [
      num('saturation', 'Saturation', 105, 0, 200, '%'),
      num('contrast', 'Contrast', 104, 40, 170, '%'),
      num('warmth', 'Warmth', 3, -50, 50),
    ],
    'color',
  ),
  group('Canvas grain', [pct('grain', 'Amount', 29), num('weave', 'Weave size', 1, 0.5, 4, '', 0.1)], 'grain'),
  group('Glow', [pct('glow', 'Amount', 80, 200), num('glowSize', 'Size', 26, 4, 120)], 'glow'),
  group(
    'Mosaic',
    [pct('tiles', 'Square tips', 68), pct('outline', 'Rim strength', 49), pct('metal', 'Leaf gold', 55), pigment('foil', 'Foil', 0xffcc56)],
    'mosaic',
    { off: true },
  ),
]
