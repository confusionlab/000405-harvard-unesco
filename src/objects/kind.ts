import type { Brush, Landmark } from '../marks/brush.ts'
import type { Section, Settings } from '../fields.ts'

export interface KindContext {
  // Seconds since the scene started, and how the scene plays.
  time: number
  duration: number
  loop: boolean
  // Landmarks published by other things in the scene, in this object's own coordinates.
  landmarks: Landmark[]
}
// A kind is a procedural recipe written in code. Assets are saved settings of a kind.
export interface Kind {
  id: string
  name: string
  category: string
  // STEM topics whose rules build this kind, by id from ./topics.ts.
  topics?: string[]
  // 'scene' kinds fill the whole painting in its own coordinates (sky, meadow).
  // 'local' kinds are drawn around their own origin and placed anywhere.
  frame: 'scene' | 'local'
  sections: Section[]
  // True when the marks change with time, so they are painted again every frame.
  animated?: (s: Settings) => boolean
  // Uses landmarks from the rest of the scene (the starlings dive to the blooms).
  listens?: string[]
  paint(b: Brush, s: Settings, ctx: KindContext): void
}
