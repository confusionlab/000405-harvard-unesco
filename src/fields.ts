// Fields describe the inspector, the defaults and the bounds for untrusted JSON.
// A slider has a suggested range and, where useful, a wider range for typing.
export interface Field {
  key: string
  label: string
  start: number
  min: number
  max: number
  step: number
  unit: string
  floor: number
  ceiling: number
  color?: boolean
  choices?: string[]
}
export interface Section {
  name: string
  fields: Field[]
  // A switch for the whole section. Its controls keep their values while it is off.
  modifier?: string
  // Shown as a chip beside the section: the STEM topic this section's rule belongs to.
  topic?: string
  // Sections that start switched off.
  off?: boolean
}
export interface Settings {
  p: Record<string, number>
  mods: Record<string, boolean>
}
export type Override = { p?: Record<string, number>; mods?: Record<string, boolean> }

export const num = (
  key: string,
  label: string,
  start: number,
  min = 0,
  max = 100,
  unit = '',
  step = 1,
  floor = min,
  ceiling = max,
): Field => ({ key, label, start, min, max, step, unit, floor, ceiling })
export const pigment = (key: string, label: string, start: number): Field => ({
  ...num(key, label, start, 0, 0xffffff),
  color: true,
})
export const pct = (key: string, label: string, v: number, max = 100) =>
  num(key, label, v, 0, max, '%', 1, 0, max === 100 ? 100 : max * 2)
export const choice = (key: string, label: string, choices: string[], start = 0): Field => ({
  ...num(key, label, start, 0, choices.length - 1),
  choices,
})
export const group = (name: string, fields: Field[], modifier?: string, extra: Partial<Section> = {}): Section => ({
  name,
  fields,
  modifier,
  ...extra,
})

export function fieldMap(sections: Section[]) {
  const map = new Map<string, Field>()
  for (const s of sections) for (const f of s.fields) map.set(f.key, f)
  return map
}
export function clampTo(f: Field, v: number) {
  const n = Math.max(f.floor, Math.min(f.ceiling, v))
  return f.step >= 1 && Number.isInteger(f.step) ? Math.round(n) : n
}
// Fill every field from a source, falling back to its default. Unknown keys are dropped.
export function settings(sections: Section[], source?: Partial<Settings> | Override): Settings {
  const target: Settings = { p: {}, mods: {} }
  for (const { modifier, fields, off } of sections) {
    if (modifier) {
      const enabled = source?.mods?.[modifier]
      target.mods[modifier] = typeof enabled === 'boolean' ? enabled : !off
    }
    for (const f of fields) {
      const v = source?.p?.[f.key]
      target.p[f.key] = typeof v === 'number' && Number.isFinite(v) ? clampTo(f, v) : f.start
    }
  }
  return target
}
// Lay an override over a base. Only keys the sections know are applied.
export function apply(sections: Section[], base: Settings, over?: Override): Settings {
  if (!over || (!over.p && !over.mods)) return base
  const fields = fieldMap(sections)
  const out: Settings = { p: { ...base.p }, mods: { ...base.mods } }
  for (const [k, v] of Object.entries(over.p ?? {})) {
    const f = fields.get(k)
    if (f && typeof v === 'number' && Number.isFinite(v)) out.p[k] = clampTo(f, v)
  }
  for (const [k, v] of Object.entries(over.mods ?? {})) if (k in base.mods && typeof v === 'boolean') out.mods[k] = v
  return out
}
// Keep only the keys whose value differs from the base: what an override stores.
export function diff(base: Settings, next: Settings): Override {
  const out: Override = {}
  for (const [k, v] of Object.entries(next.p))
    if (base.p[k] !== v) (out.p ??= {})[k] = v
  for (const [k, v] of Object.entries(next.mods))
    if (base.mods[k] !== v) (out.mods ??= {})[k] = v
  return out
}
export function isEmpty(o?: Override) {
  return !o || (!Object.keys(o.p ?? {}).length && !Object.keys(o.mods ?? {}).length)
}
export function cleanOverride(sections: Section[], o?: Override): Override {
  const fields = fieldMap(sections),
    mods = new Set(sections.map((s) => s.modifier).filter(Boolean))
  const out: Override = {}
  for (const [k, v] of Object.entries(o?.p ?? {}))
    if (fields.has(k) && typeof v === 'number' && Number.isFinite(v)) (out.p ??= {})[k] = clampTo(fields.get(k)!, v)
  for (const [k, v] of Object.entries(o?.mods ?? {})) if (mods.has(k) && typeof v === 'boolean') (out.mods ??= {})[k] = v
  return out
}
