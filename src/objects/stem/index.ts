// The first object for each STEM topic. Each is a procedural rule with its parameters
// in the inspector; the painting engine paints them like everything else.
import type { Kind } from '../kind.ts'
import { branchingTree } from './tree.ts'
import { dandelion } from './dandelion.ts'
import { sunflower } from './sunflower.ts'
import { fern } from './fern.ts'
import { ripples } from './ripples.ts'
import { swirlingSky } from './sky.ts'
import { galaxy } from './galaxy.ts'
import { riverDelta } from './delta.ts'
import { dragonflyWing } from './wing.ts'
import { patternedFish } from './fish.ts'
import { snowflake } from './snowflake.ts'
import { fireflies } from './fireflies.ts'

export const stemKinds: Kind[] = [branchingTree, dandelion, sunflower, fern, ripples, swirlingSky, galaxy, riverDelta, dragonflyWing, patternedFish, snowflake, fireflies]
