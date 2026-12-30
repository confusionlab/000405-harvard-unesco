import type { Kind } from '../model.ts'
import type { Painter } from '../paint/brush.ts'
import { sky, clouds, hills, meadow, wildflowers, grass } from './land.ts'
import { trees, flowers } from './botany.ts'
import { fox, cottage, fence, birds } from './subjects.ts'

export const painters: Record<Kind, Painter> = {
  sky,
  clouds,
  hills,
  meadow,
  wildflowers,
  grass,
  trees,
  fox,
  cottage,
  fence,
  birds,
  poppies: flowers,
  daisies: flowers,
  alliums: flowers,
  cornflowers: flowers,
}
