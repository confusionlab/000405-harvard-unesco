// The right panel: properties of whatever is selected, and the engine's own settings.
import { useState, type ReactNode } from 'react'
import { Copy, ExternalLink, Layers, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react'
import { apply, settings, type Field as FieldT, type Section, type Settings } from '../fields.ts'
import { engineSections } from '../engine/settings.ts'
import { kinds } from '../objects/index.ts'
import {
  aspects,
  assetSections,
  assetSettings,
  childSettings,
  duplicateAsset,
  makeUnique,
  motionSections,
  placementSection,
  spreadSections,
  trackValue,
  wouldCycle,
  whereUsed,
} from '../scene/model.ts'
import type { Asset, Child, PlaceChild, Scene, SpreadChild } from '../scene/types.ts'
import { useSlowTime } from './clock.ts'
import { findTrack, keyAt, override, removeKey, setTrackKey, updateChild, withoutKey, type Holder } from './edit.ts'
import { Field, Fields, Fold, hex, type Keying } from './Fields.tsx'
import { library, useLibrary } from './library.ts'
import type { View } from './frame.ts'

interface Props {
  view: View
  selected: string | null
  tab: 'object' | 'engine'
  setTab: (t: 'object' | 'engine') => void
  open: (type: 'assets' | 'scenes', id: string) => void
  select: (id: string | null) => void
}
const fieldsOf = (sections: Section[]) => sections.flatMap((s) => s.fields)
// Take only what changed (one field, one switch or a palette) from an edited copy.
function take(sections: Section[], base: Settings, next: Settings, key: string): Settings {
  const out = { p: { ...base.p }, mods: { ...base.mods } }
  if (key === 'palette') {
    for (const f of fieldsOf(sections)) if (f.color) out.p[f.key] = next.p[f.key]
  } else if (key in next.mods && sections.some((s) => s.modifier === key)) out.mods[key] = next.mods[key]
  else out.p[key] = next.p[key]
  return out
}
// Show tracked values at the playhead.
function animated(scene: Scene | undefined, sections: Section[], s: Settings, target: string, prefix: string, t: number) {
  if (!scene) return s
  let out = s
  for (const f of fieldsOf(sections)) {
    const track = findTrack(scene, target, prefix + f.key)
    if (!track?.keys.length) continue
    if (out === s) out = { p: { ...s.p }, mods: { ...s.mods } }
    out.p[f.key] = trackValue(track, t, f)
  }
  return out
}
function keying(scene: Scene | undefined, target: string, prefix: string, t: number): Keying | undefined {
  if (!scene) return undefined
  return {
    state: (key) => {
      const track = findTrack(scene, target, prefix + key)
      if (!track) return 'none'
      return keyAt(track, t) ? 'key' : 'track'
    },
    toggle: (key, value) => {
      const now = library.get('scenes', scene.id)!
      const track = findTrack(now, target, prefix + key)
      const next = track && keyAt(track, t) ? removeKey(now, track.id, t) : setTrackKey(now, target, prefix + key, t, value)
      library.change('scenes', now.id, next)
    },
  }
}
// When a field has a track, a change sets a key at the playhead instead.
function keyed(scene: Scene | undefined, target: string, prefix: string, key: string, t: number, v: number) {
  if (!scene) return false
  const now = library.get('scenes', scene.id)!
  if (!findTrack(now, target, prefix + key)) return false
  library.change('scenes', now.id, setTrackKey(now, target, prefix + key, t, v), 'key:' + target + key)
  return true
}

function Uses({ id, label = 'Used in' }: { id: string; label?: string }) {
  const lib = useLibrary()
  const used = whereUsed(id, lib.list('assets'), lib.list('scenes'))
  const all = [...used.direct, ...used.indirect]
  return (
    <div className="uses">
      <div className="uses-title">
        {label} {all.length ? <b>{all.length}</b> : null}
      </div>
      {!all.length && <div className="subtle">Not used yet</div>}
      {all.map((u) => (
        <div className="use" key={u.type + u.id}>
          <span className={'use-type ' + u.type}>{u.type === 'scenes' ? 'Scene' : 'Object'}</span>
          <span className="use-name">{u.name}</span>
          {u.via && <span className="subtle">through {u.via}</span>}
        </div>
      ))}
    </div>
  )
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="parameter row">
      <span className="label">{label}</span>
      {children}
    </div>
  )
}
function Text({ value, set, label }: { value: string; set: (v: string) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className="text"
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() && draft !== value) set(draft.trim().slice(0, 80))
        setDraft(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(null)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

export function Inspector({ view, selected, tab, setTab, open, select }: Props) {
  useLibrary()
  return (
    <section className="inspector">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'object'} className={tab === 'object' ? 'on' : ''} onClick={() => setTab('object')}>
          {selected ? 'Selection' : view.type === 'scenes' ? 'Scene' : 'Object'}
        </button>
        <button role="tab" aria-selected={tab === 'engine'} className={tab === 'engine' ? 'on' : ''} onClick={() => setTab('engine')}>
          Painting engine
        </button>
      </div>
      <div className="inspector-body scroll">
        {tab === 'engine' ? <EnginePanel view={view} /> : <ObjectPanel view={view} selected={selected} open={open} select={select} />}
      </div>
    </section>
  )
}

function ObjectPanel({ view, selected, open, select }: { view: View; selected: string | null; open: Props['open']; select: Props['select'] }) {
  const holder: Holder | undefined = view.type === 'scenes' ? library.get('scenes', view.id) : library.get('assets', view.id)
  if (!holder) return null
  const c = selected ? holder.children.find((x) => x.id === selected) : undefined
  if (c) return <ChildPanel key={c.id} view={view} holder={holder} c={c} open={open} select={select} />
  if (view.type === 'scenes') return <ScenePanel scene={holder as Scene} />
  return <AssetPanel asset={holder as Asset} open={open} />
}

function ScenePanel({ scene }: { scene: Scene }) {
  const t = useSlowTime()
  const set = (patch: Partial<Scene>, merge?: string) => library.change('scenes', scene.id, { ...library.get('scenes', scene.id)!, ...patch }, merge)
  const motion = settings(motionSections, scene.motion)
  const f = (key: string, label: string, start: number, min: number, max: number, unit = '', step = 1): FieldT => ({ key, label, start, min, max, unit, step, floor: min, ceiling: max })
  return (
    <>
      <div className="panel-head">
        <span className="kind-label">Scene</span>
        <Text label="Scene name" value={scene.name} set={(name) => set({ name })} />
      </div>
      <Fold id="scene/picture" title="Picture">
        <Row label="Shape">
          <select aria-label="Shape" value={Object.entries(aspects).find(([, v]) => Math.abs(v - scene.aspect) < 1e-3)?.[0] ?? ''} onChange={(e) => set({ aspect: aspects[e.target.value] })}>
            {Object.keys(aspects).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Row>
        <Row label="Background">
          <label className={'swatch' + (scene.background === null ? ' none' : '')} style={{ backgroundColor: scene.background === null ? undefined : hex(scene.background) }}>
            <input aria-label="Background color" type="color" value={hex(scene.background ?? 0xf3ead6)} onChange={(e) => set({ background: parseInt(e.target.value.slice(1), 16) }, 'bg')} />
          </label>
          <button className={'toggle' + (scene.background === null ? ' on' : '')} onClick={() => set({ background: scene.background === null ? 0xf3ead6 : null })}>
            Transparent
          </button>
        </Row>
      </Fold>
      <Fold id="scene/time" title="Time">
        <Field f={f('duration', 'Length', 12, 1, 60, 's', 0.5)} v={scene.duration} set={(duration) => set({ duration }, 'duration')} />
        <Field f={f('fps', 'Frame rate', 30, 12, 60, 'fps')} v={scene.fps} set={(fps) => set({ fps }, 'fps')} />
        <Row label="Plays">
          <div className="segmented">
            <button className={scene.loop ? 'on' : ''} onClick={() => set({ loop: true })}>
              In a loop
            </button>
            <button className={!scene.loop ? 'on' : ''} onClick={() => set({ loop: false })}>
              Once
            </button>
          </div>
        </Row>
        <Field f={f('seed', 'Variation', 1000, 1, 9999)} v={scene.seed} set={(seed) => set({ seed }, 'seed')} />
      </Fold>
      <Fields
        scope="scene/motion"
        sections={motionSections}
        value={animated(scene, motionSections, motion, 'scene', 'motion:', t)}
        keying={keying(scene, 'scene', 'motion:', t)}
        onChange={(next, key) => {
          if (key in next.p && keyed(scene, 'scene', 'motion:', key, t, next.p[key])) return
          set({ motion: take(motionSections, motion, next, key) }, 'motion:' + key)
        }}
      />
    </>
  )
}

function AssetPanel({ asset, open }: { asset: Asset; open: Props['open'] }) {
  const lib = useLibrary()
  const kind = kinds[asset.kind]
  const sections = assetSections(asset, kinds)
  const s = assetSettings(asset, kinds)
  const set = (patch: Partial<Asset>, merge?: string) => library.change('assets', asset.id, { ...library.get('assets', asset.id)!, ...patch }, merge)
  const used = whereUsed(asset.id, lib.list('assets'), lib.list('scenes'))
  const count = used.direct.length + used.indirect.length
  return (
    <>
      <div className="panel-head">
        <span className="kind-label">{asset.kind === 'group' ? 'Object made of assets' : (kind?.name ?? asset.kind)}</span>
        <Text label="Object name" value={asset.name} set={(name) => set({ name })} />
        <Row label="Category">
          <Text label="Category" value={asset.category || 'Uncategorized'} set={(category) => set({ category })} />
        </Row>
      </div>
      {count > 0 && (
        <div className="notice">
          Changes here update <b>{count}</b> {count === 1 ? 'place' : 'places'} that use {asset.name}. Places that changed it themselves keep their own changes.
        </div>
      )}
      <Uses id={asset.id} label="Used in" />
      {asset.kind === 'group' ? (
        <div className="hint">This object is made of other assets. Drag assets from the library onto the picture to add them, and select one to change it.</div>
      ) : (
        <Fields
          scope={'kind/' + asset.kind}
          sections={sections}
          value={s}
          onChange={(next, key) => set({ params: take(sections, s, next, key) }, 'p:' + key)}
        />
      )}
      <div className="actions">
        <button
          onClick={() => {
            const copy = duplicateAsset(asset, library.taken)
            library.change('assets', copy.id, copy)
            open('assets', copy.id)
          }}
        >
          <Copy /> Duplicate
        </button>
        <button
          disabled={count > 0}
          title={count ? 'Still used. Remove it from those places first.' : 'Delete this object'}
          onClick={() => {
            if (confirm(`Delete ${asset.name}? It is not used anywhere.`)) library.change('assets', asset.id, null)
          }}
        >
          <Trash2 /> Delete
        </button>
      </div>
    </>
  )
}

function ChildPanel({ view, holder, c, open, select }: { view: View; holder: Holder; c: Child; open: Props['open']; select: Props['select'] }) {
  const lib = useLibrary()
  const t = useSlowTime()
  const scene = view.type === 'scenes' ? (holder as Scene) : undefined
  const type = view.type
  const change = (fn: (c: Child) => Child, merge?: string) => {
    const now = (type === 'scenes' ? library.get('scenes', view.id) : library.get('assets', view.id)) as Holder
    library.change(type, view.id, updateChild(now, c.id, fn), merge)
  }
  const at = settings([placementSection], { p: c.at as unknown as Record<string, number> })
  const asset = c.type === 'place' ? lib.get('assets', c.asset) : undefined
  const name = c.name ?? asset?.name ?? (c.type === 'spread' ? 'Spread' : 'Missing asset')
  return (
    <>
      <div className="panel-head">
        <span className="kind-label">{c.type === 'spread' ? 'Spread of assets' : asset ? (asset.kind === 'group' ? 'Object made of assets' : kinds[asset.kind]?.name) : 'Missing'}</span>
        <Text label="Name here" value={name} set={(n) => change((x) => ({ ...x, name: n }))} />
        <div className="head-actions">
          <button className="icon small" title="Deselect" aria-label="Deselect" onClick={() => select(null)}>
            <X />
          </button>
        </div>
      </div>
      {c.type === 'place' && asset && (
        <div className="source">
          <span>
            Uses <b>{asset.name}</b> from the library
          </span>
          <button onClick={() => open('assets', asset.id)} title="Open the original. Changes there update every place it is used.">
            <ExternalLink /> Edit original
          </button>
        </div>
      )}
      <Fields
        scope="placement"
        sections={[placementSection]}
        value={animated(scene, [placementSection], at, c.id, 'at:', t)}
        keying={keying(scene, c.id, 'at:', t)}
        onChange={(next, key) => {
          if (keyed(scene, c.id, 'at:', key, t, next.p[key])) return
          change((x) => ({ ...x, at: { ...x.at, [key]: next.p[key] } }), 'at:' + key)
        }}
        open={1}
      />
      {c.type === 'place' && asset && asset.kind !== 'group' && <Props c={c} asset={asset} scene={scene} t={t} change={change} />}
      {c.type === 'spread' && <Spread c={c} scene={scene} t={t} change={change} holder={holder} view={view} />}
      {c.type === 'place' && asset && (
        <div className="actions">
          <button
            title="Make a new asset from this one, as it looks here. It no longer follows the original."
            onClick={() => {
              const copy = makeUnique(asset, c.over, kinds, library.taken)
              copy.name = (c.name ?? asset.name) + ' (own)'
              library.change('assets', copy.id, copy)
              change((x) => ({ ...x, asset: copy.id, over: {}, name: undefined }) as PlaceChild)
            }}
          >
            <Copy /> Make its own asset
          </button>
        </div>
      )}
    </>
  )
}

// The asset's own properties, as they are here. Changes stay local to this place.
function Props({ c, asset, scene, t, change }: { c: PlaceChild; asset: Asset; scene?: Scene; t: number; change: (fn: (c: Child) => Child, merge?: string) => void }) {
  const lib = useLibrary()
  const sections = assetSections(asset, kinds)
  const base = assetSettings(asset, kinds)
  const here = childSettings(asset, c.over, kinds)
  const local = Object.keys(c.over.p ?? {}).length + Object.keys(c.over.mods ?? {}).length
  const used = whereUsed(asset.id, lib.list('assets'), lib.list('scenes'))
  const others = used.direct.length + used.indirect.length
  const isOver = (key: string) => key in (c.over.p ?? {}) || key in (c.over.mods ?? {})
  return (
    <>
      <div className="props-head">
        <span>Properties here</span>
        {local > 0 && (
          <>
            <span className="chip changed">{local} changed here</span>
            <button
              className="icon small"
              title={`Save these changes to ${asset.name} itself. That updates ${others} ${others === 1 ? 'place' : 'places'}.`}
              aria-label="Save changes to the original"
              onClick={() => {
                if (others > 1 && !confirm(`Change ${asset.name} everywhere? It is used in ${others} places.`)) return
                library.change('assets', asset.id, { ...library.get('assets', asset.id)!, params: here })
                change((x) => ({ ...x, over: {} }) as PlaceChild)
              }}
            >
              <Upload />
            </button>
            <button className="icon small" title="Follow the original again" aria-label="Clear changes here" onClick={() => change((x) => ({ ...x, over: {} }) as PlaceChild)}>
              <RotateCcw />
            </button>
          </>
        )}
      </div>
      <Fields
        scope={'kind/' + asset.kind}
        sections={sections}
        value={animated(scene, sections, here, c.id, 'p:', t)}
        keying={keying(scene, c.id, 'p:', t)}
        overridden={isOver}
        onReset={(key) => change((x) => ({ ...x, over: withoutKey((x as PlaceChild).over, key) }) as PlaceChild)}
        onChange={(next, key) => {
          if (key in next.p && keyed(scene, c.id, 'p:', key, t, next.p[key])) return
          const s = take(sections, here, next, key)
          change((x) => ({ ...x, over: override(sections, base, s) }) as PlaceChild, 'p:' + key)
        }}
      />
    </>
  )
}

function Spread({ c, scene, t, change, holder, view }: { c: SpreadChild; scene?: Scene; t: number; change: (fn: (c: Child) => Child, merge?: string) => void; holder: Holder; view: View }) {
  const lib = useLibrary()
  const [entry, setEntry] = useState<number | null>(null)
  const p = settings(spreadSections, { p: c.p })
  const options = lib.list('assets').filter((a) => !(view.type === 'assets' && wouldCycle(holder.id, a.id, lib.assetMap())))
  const total = c.mix.reduce((s, m) => s + m.weight, 0)
  return (
    <>
      <Fields
        scope="spread"
        sections={spreadSections}
        value={animated(scene, spreadSections, p, c.id, 'spread:', t)}
        keying={keying(scene, c.id, 'spread:', t)}
        onChange={(next, key) => {
          if (keyed(scene, c.id, 'spread:', key, t, next.p[key])) return
          change((x) => ({ ...x, p: { ...(x as SpreadChild).p, [key]: next.p[key] } }) as SpreadChild, 'spread:' + key)
        }}
      />
      <Fold id="spread/mix" title="Mix">
        {c.mix.map((m, i) => {
          const a = lib.get('assets', m.asset)
          const local = Object.keys(m.over.p ?? {}).length + Object.keys(m.over.mods ?? {}).length
          return (
            <div className="mix" key={i}>
              <div className="mix-row">
                <button className="mix-name" onClick={() => setEntry(entry === i ? null : i)} title="Change how this asset looks in this spread">
                  <Layers /> {a?.name ?? m.asset}
                  {local > 0 && <span className="chip changed">{local} changed</span>}
                </button>
                <span className="share">{total ? Math.round((m.weight / total) * 100) : 0}%</span>
                <button className="icon small" aria-label={'Remove ' + (a?.name ?? m.asset)} title="Remove from the mix" onClick={() => change((x) => ({ ...x, mix: (x as SpreadChild).mix.filter((_, j) => j !== i) }) as SpreadChild)}>
                  <Trash2 />
                </button>
              </div>
              <Field
                f={{ key: 'weight', label: 'Share', start: 1, min: 0, max: 10, step: 0.1, unit: '', floor: 0, ceiling: 100 }}
                v={m.weight}
                set={(w) => change((x) => ({ ...x, mix: (x as SpreadChild).mix.map((e, j) => (j === i ? { ...e, weight: w } : e)) }) as SpreadChild, 'mix' + i)}
              />
              {entry === i && a && a.kind !== 'group' && (
                <div className="mix-over">
                  <Fields
                    scope={'kind/' + a.kind}
                    sections={assetSections(a, kinds)}
                    value={childSettings(a, m.over, kinds)}
                    open={1}
                    overridden={(key) => key in (m.over.p ?? {}) || key in (m.over.mods ?? {})}
                    onReset={(key) => change((x) => ({ ...x, mix: (x as SpreadChild).mix.map((e, j) => (j === i ? { ...e, over: withoutKey(e.over, key) } : e)) }) as SpreadChild)}
                    onChange={(next, key) => {
                      const sections = assetSections(a, kinds)
                      const here = childSettings(a, m.over, kinds)
                      const s = take(sections, here, next, key)
                      const over = override(sections, assetSettings(a, kinds), s)
                      change((x) => ({ ...x, mix: (x as SpreadChild).mix.map((e, j) => (j === i ? { ...e, over } : e)) }) as SpreadChild, 'mix-over' + i + key)
                    }}
                  />
                </div>
              )}
            </div>
          )
        })}
        <Row label="Add">
          <select
            aria-label="Add an asset to the mix"
            value=""
            onChange={(e) => {
              const id = e.target.value
              if (id) change((x) => ({ ...x, mix: [...(x as SpreadChild).mix, { asset: id, weight: 1, over: {} }] }) as SpreadChild)
            }}
          >
            <option value="">Choose an asset…</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Plus className="faint" />
        </Row>
      </Fold>
    </>
  )
}

function EnginePanel({ view }: { view: View }) {
  const lib = useLibrary()
  const t = useSlowTime()
  const scene = view.type === 'scenes' ? lib.get('scenes', view.id) : undefined
  const [mode, setMode] = useState<'all' | 'scene'>(scene && Object.keys(scene.engine.p ?? {}).length ? 'scene' : 'all')
  const base = settings(engineSections, lib.engine?.doc.settings)
  const ownChanges = scene ? Object.keys(scene.engine.p ?? {}).length + Object.keys(scene.engine.mods ?? {}).length : 0
  const scoped = scene && mode === 'scene'
  const here = scoped ? apply(engineSections, base, scene.engine) : base
  const isOver = (key: string) => !!scoped && (key in (scene!.engine.p ?? {}) || key in (scene!.engine.mods ?? {}))
  return (
    <>
      <div className="panel-head">
        <span className="kind-label">Painting engine</span>
        {scene ? (
          <div className="segmented wide">
            <button className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>
              Every scene
            </button>
            <button className={mode === 'scene' ? 'on' : ''} onClick={() => setMode('scene')}>
              This scene{ownChanges ? ` · ${ownChanges}` : ''}
            </button>
          </div>
        ) : null}
        <div className="hint">
          {scoped
            ? 'Changes for this scene only, on top of the look every scene shares.'
            : 'One brush, light and palette for everything. Changes here repaint every scene without touching any object.'}
        </div>
      </div>
      <Fields
        scope="engine"
        sections={engineSections}
        value={scoped ? animated(scene, engineSections, here, 'engine', 'p:', t) : here}
        keying={scoped ? keying(scene, 'engine', 'p:', t) : undefined}
        overridden={scoped ? isOver : undefined}
        onReset={(key) => scene && library.change('scenes', scene.id, { ...library.get('scenes', scene.id)!, engine: withoutKey(scene.engine, key) })}
        onChange={(next, key) => {
          if (scoped) {
            if (key in next.p && keyed(scene, 'engine', 'p:', key, t, next.p[key])) return
            const s = take(engineSections, here, next, key)
            library.change('scenes', scene!.id, { ...library.get('scenes', scene!.id)!, engine: override(engineSections, base, s) }, 'engine:' + key)
          } else {
            library.change('engine', 'engine', { version: 1, settings: take(engineSections, base, next, key) }, 'engine:' + key)
          }
        }}
      />
    </>
  )
}
