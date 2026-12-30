import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, Diamond, RotateCcw } from 'lucide-react'
import type { Field as FieldT, Section, Settings } from '../fields.ts'
import { clamp } from '../marks/brush.ts'
import { topicName } from '../objects/topics.ts'

export const hex = (v: number) => '#' + (v >>> 0).toString(16).padStart(6, '0').slice(-6)

// Keyframes for the fields of one target in a scene.
export interface Keying {
  // 'key': a key at the playhead; 'track': animated, no key here.
  state(key: string): 'none' | 'track' | 'key'
  toggle(key: string, value: number): void
}
interface Common {
  overridden?: (key: string) => boolean
  onReset?: (key: string) => void
  keying?: Keying
}

function Mark({ f, v, overridden, onReset, keying }: Common & { f: FieldT; v: number }) {
  const k = keying?.state(f.key) ?? 'none'
  return (
    <span className="marks">
      {overridden?.(f.key) && (
        <button className="dot" title="Changed here. Click to follow the original again." aria-label={'Reset ' + f.label} onClick={() => onReset?.(f.key)} />
      )}
      {keying && (
        <button
          className={'keybtn ' + (k === 'key' ? 'here' : k)}
          title={k === 'key' ? 'Remove the key at the playhead' : 'Add a key at the playhead'}
          aria-label={(k === 'key' ? 'Remove key for ' : 'Key ') + f.label}
          onClick={() => keying.toggle(f.key, v)}
        >
          <Diamond />
        </button>
      )}
    </span>
  )
}

export function Slider({ f, v, set, ...rest }: Common & { f: FieldT; v: number; set: (val: number) => void }) {
  const cancelled = useRef(false)
  const [draft, type] = useState<string | null>(null)
  const put = (n: number) => {
    if (!Number.isFinite(n)) return
    set(clamp(+(Math.round(n / f.step) * f.step).toFixed(4), f.floor, f.ceiling))
  }
  const shown = Math.abs(v) >= 1000 || f.step >= 1 ? Math.round(v) : +v.toFixed(2)
  return (
    <div className={'parameter' + (rest.overridden?.(f.key) ? ' changed' : '')}>
      <span className="label" onDoubleClick={() => put(f.start)} title={f.label + ' · Double-click for the default'}>
        {f.label}
      </span>
      <input
        type="range"
        min={f.min}
        max={f.max}
        step={f.step}
        value={clamp(v, f.min, f.max)}
        aria-label={f.label}
        style={{ '--progress': clamp((v - f.min) / (f.max - f.min)) * 100 + '%' } as CSSProperties}
        onChange={(e) => put(+e.target.value)}
      />
      <label className="value">
        <input
          aria-label={f.label + ' value'}
          type="text"
          inputMode="decimal"
          value={draft ?? shown}
          onFocus={(e) => {
            type(e.target.value)
            e.target.select()
          }}
          onChange={(e) => type(e.target.value)}
          onBlur={() => {
            if (!cancelled.current && draft?.trim()) put(Number(draft))
            cancelled.current = false
            type(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              cancelled.current = true
              e.currentTarget.blur()
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const n = clamp(v + f.step * (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1), f.floor, f.ceiling)
              type(String(+n.toFixed(3)))
              put(n)
            }
          }}
        />
        {f.unit && <span>{f.unit}</span>}
      </label>
      <Mark f={f} v={v} {...rest} />
    </div>
  )
}
function ColorRow({ f, v, set, ...rest }: Common & { f: FieldT; v: number; set: (val: number) => void }) {
  return (
    <div className={'parameter color-row' + (rest.overridden?.(f.key) ? ' changed' : '')}>
      <span className="label">{f.label}</span>
      <label className="swatch" style={{ backgroundColor: hex(v) }} title={hex(v)}>
        <input aria-label={f.label + ' color'} type="color" value={hex(v)} onChange={(e) => set(parseInt(e.target.value.slice(1), 16))} />
      </label>
      <span className="hex">{hex(v)}</span>
      <Mark f={f} v={v} {...rest} />
    </div>
  )
}
function Choice({ f, v, set, ...rest }: Common & { f: FieldT; v: number; set: (val: number) => void }) {
  return (
    <div className={'parameter choice' + (rest.overridden?.(f.key) ? ' changed' : '')}>
      <span className="label">{f.label}</span>
      <select aria-label={f.label} value={Math.round(v)} onChange={(e) => set(Number(e.target.value))}>
        {f.choices!.map((label, index) => (
          <option key={label} value={index}>
            {label}
          </option>
        ))}
      </select>
      <Mark f={f} v={v} {...rest} />
    </div>
  )
}
export function Field({ f, v, set, ...rest }: Common & { f: FieldT; v: number; set: (val: number) => void }) {
  if (f.choices) return <Choice f={f} v={v} set={set} {...rest} />
  if (f.color) return <ColorRow f={f} v={v} set={set} {...rest} />
  return <Slider f={f} v={v} set={set} {...rest} />
}

const folds: Record<string, boolean> = (() => {
  try {
    return JSON.parse(localStorage.getItem('editor.folds') ?? '{}') ?? {}
  } catch {
    return {}
  }
})()
export function Fold({
  id,
  title,
  children,
  defaultOpen = true,
  enabled,
  onEnable,
  chip,
  extra,
  enableChanged,
}: {
  id: string
  title: string
  children: ReactNode
  defaultOpen?: boolean
  enabled?: boolean
  onEnable?: () => void
  chip?: string
  extra?: ReactNode
  enableChanged?: boolean
}) {
  const [open, setOpen] = useState(folds[id] ?? defaultOpen)
  const toggle = () => {
    folds[id] = !open
    try {
      localStorage.setItem('editor.folds', JSON.stringify(folds))
    } catch {
      /* Folding still works without storage. */
    }
    setOpen(!open)
  }
  return (
    <section className={'fold' + (enabled === false ? ' muted' : '')}>
      <div className="fold-heading">
        <button aria-expanded={open} onClick={toggle} className="fold-title">
          <ChevronDown className={open ? '' : 'closed'} />
          {title}
        </button>
        {chip && <span className="chip">{chip}</span>}
        {extra}
        {onEnable && (
          <button role="switch" aria-checked={enabled} aria-label={title} className={'switch' + (enableChanged ? ' changed' : '')} onClick={onEnable}>
            <i />
          </button>
        )}
      </div>
      {open && <div className="fields">{children}</div>}
    </section>
  )
}

export interface FieldsProps extends Common {
  sections: Section[]
  value: Settings
  scope: string
  onChange: (next: Settings, key: string) => void
  open?: number
}
// Every section of a kind, the engine or a spread, with switches, overrides and keys.
export function Fields({ sections, value, scope, onChange, open = 2, ...rest }: FieldsProps) {
  return sections.map(({ name, fields, modifier, topic }, i) => {
    const id = scope + '/' + name
    const set = (f: FieldT) => (v: number) => onChange({ ...value, p: { ...value.p, [f.key]: v } }, f.key)
    const palette = fields.filter((f) => f.color).length >= 4
    return (
      <Fold
        key={id}
        id={id}
        title={name}
        defaultOpen={i < open}
        chip={topic ? topicName(topic) : undefined}
        enabled={modifier ? value.mods[modifier] : undefined}
        enableChanged={modifier ? rest.overridden?.(modifier) : false}
        onEnable={modifier ? () => onChange({ ...value, mods: { ...value.mods, [modifier]: !value.mods[modifier] } }, modifier) : undefined}
      >
        {fields
          .filter((f) => !(palette && f.color))
          .map((f) => (
            <Field key={f.key} f={f} v={value.p[f.key] ?? f.start} set={set(f)} {...rest} />
          ))}
        {palette && (
          <div className="parameter palette">
            <span className="label">Palette</span>
            <div className="swatches">
              {fields
                .filter((f) => f.color)
                .map((f) => (
                  <label key={f.key} className={'swatch' + (rest.overridden?.(f.key) ? ' changed' : '')} style={{ backgroundColor: hex(value.p[f.key]) }} title={f.label + ' · ' + hex(value.p[f.key])}>
                    <input aria-label={f.label + ' color'} type="color" value={hex(value.p[f.key])} onChange={(e) => set(f)(parseInt(e.target.value.slice(1), 16))} />
                  </label>
                ))}
            </div>
            <button
              className="icon small"
              title="Default palette"
              aria-label="Default palette"
              onClick={() => {
                const p = { ...value.p }
                for (const f of fields) if (f.color) p[f.key] = f.start
                onChange({ ...value, p }, 'palette')
              }}
            >
              <RotateCcw />
            </button>
          </div>
        )}
      </Fold>
    )
  })
}
