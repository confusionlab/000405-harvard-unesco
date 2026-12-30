// Every kind of object the editor can make. A completely new kind is written in code.
import type { Kind } from './kind.ts'
import { fieldworkKinds } from './fieldwork/index.ts'
import { stemKinds } from './stem/index.ts'

const all: Kind[] = [...fieldworkKinds, ...stemKinds]
export const kinds: Record<string, Kind> = Object.fromEntries(all.map((k) => [k.id, k]))
export type { Kind }
