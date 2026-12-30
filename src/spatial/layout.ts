import type { Tree } from '../world/tree.ts'
// Capture the same placements used for painting, before they become thousands of
// brush marks. No random draws here: building a model must never change the painting.
export class Layout {
  blooms: { x: number; y: number; size: number; base: number; i: number }[] = []
  grass: { x: number; y: number; dx: number; h: number; col: number; weight: number }[] = []
  posts: { x: number; y: number; dx: number }[] = []
  clouds: { cx: number; cy: number; radius: number; index: number }[] = []
  birds: { x: number; y: number; size: number; col: number; phase: number; angle: number }[] = []
  ridges: { yAt: (x: number) => number; col: number }[] = []
  trees: Tree[] = []
  rim?: (x: number) => number
  hue?: (x: number, y: number) => number
}
