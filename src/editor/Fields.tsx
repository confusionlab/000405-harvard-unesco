import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, Dices, RotateCcw } from 'lucide-react'
import type { Field, Section, Settings } from '../model'
import { clamp } from '../paint/brush'

export function randomSeed() {
  return Math.floor(Math.random() * 9999) + 1
}
export function hex(v: number) {
  return '#' + v.toString(16).padStart(6, '0')
}

export function Slider({ f, v, set }: { f: Field; v: number; set: (val: number) => void }) {
  const cancelled = useRef(false)
  const [draft, type] = useState<string | null>(null)
  const apply = (n: number) => {
    if (!Number.isFinite(n)) return
    set(clamp(+(Math.round(n / f.step) * f.step).toFixed(3), f.floor, f.ceiling))
  }
  return (
    <div className="parameter">
      <span onDoubleClick={() => apply(f.start)} title={f.label + ' · Double-click to reset'}>
        {f.label}
      </span>
      <input
        type="range"
        min={f.min}
        max={f.max}
        step={f.step}
        value={v}
        aria-label={f.label}
        style={{ '--progress': clamp((v - f.min) / (f.max - f.min)) * 100 + '%' } as CSSProperties}
        onChange={(e) => apply(+e.target.value)}
      />
      <label className="value">
        <input
          aria-label={f.label + ' value'}
          type="text"
          inputMode="decimal"
          value={draft ?? +v.toFixed(2)}
          onFocus={(e) => {
            type(e.target.value)
            e.target.select()
          }}
          onChange={(e) => type(e.target.value)}
          onBlur={() => {
            if (!cancelled.current && draft?.trim()) apply(Number(draft))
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
              const n = clamp(
                v + f.step * (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1),
                f.floor,
                f.ceiling,
              )
              type(String(+n.toFixed(2)))
              apply(n)
            }
          }}
        />
        {f.unit && <span>{f.unit}</span>}
      </label>
    </div>
  )
}
function Colors({
  fields,
  settings,
  change,
  reset,
}: {
  reset: () => void
  fields: Field[]
  settings: Settings
  change: (f: Field, value: number) => void
}) {
  return (
    <div className="colors">
      <span>{fields.length > 1 ? 'Palette' : fields[0].label}</span>
      <div>
        {fields.map((f) => (
          <label
            key={f.key}
            style={{ backgroundColor: hex(settings.p[f.key]) }}
            title={f.label + ' · ' + hex(settings.p[f.key])}
          >
            <input
              aria-label={f.label + ' color'}
              type="color"
              value={hex(settings.p[f.key])}
              onChange={(e) => change(f, parseInt(e.target.value.slice(1), 16))}
            />
          </label>
        ))}
      </div>
      <button className="icon small" title="Restore palette" aria-label="Restore palette" onClick={reset}>
        <RotateCcw />
      </button>
    </div>
  )
}
export function Fold({
  title,
  children,
  open,
  onToggle,
  enabled,
  onEnable,
}: {
  title: string
  children: ReactNode
  open: boolean
  onToggle: () => void
  enabled?: boolean
  onEnable?: () => void
}) {
  return (
    <section className={'fold' + (enabled === false ? ' muted' : '')}>
      <div className="fold-heading">
        <button aria-expanded={open} onClick={onToggle}>
          <ChevronDown className={open ? '' : 'closed'} />
          {title}
        </button>
        {onEnable && (
          <button role="switch" aria-checked={enabled} aria-label={title} className="switch" onClick={onEnable}>
            <i />
          </button>
        )}
      </div>
      {open && <div className="fields">{children}</div>}
    </section>
  )
}
interface FieldProps {
  groups: Section[]
  settings: Settings
  scope: string
  change: (settings: Settings, group?: string) => void
}
export function Fields({ groups, settings, scope, change }: FieldProps) {
  const [folds, setFolds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('fieldwork.folds') ?? '{}') ?? {}
    } catch {
      return {}
    }
  })
  function toggle(id: string, next: boolean) {
    let nextFolds = { ...folds, [id]: next }
    try {
      nextFolds = { ...JSON.parse(localStorage.getItem('fieldwork.folds') ?? '{}'), ...nextFolds }
      localStorage.setItem('fieldwork.folds', JSON.stringify(nextFolds))
    } catch {
      /* Settings still work without storage. */
    }
    setFolds(nextFolds)
  }
  return groups.map(({ name, fields, modifier }, i) => {
    const colors = fields.filter((f) => f.color),
      id = scope + '/' + name
    const expanded = folds[id] ?? (i === 0 || scope === 'style' || scope === 'motion')
    const swatch = (field: Field, val: number) => {
      const p = { ...settings.p, [field.key]: val }
      change({ ...settings, p }, field.key)
    }
    return (
      <Fold
        key={id}
        title={name}
        open={expanded}
        onToggle={() => toggle(id, !expanded)}
        enabled={modifier ? settings.mods[modifier] : undefined}
        onEnable={
          modifier
            ? () => change({ ...settings, mods: { ...settings.mods, [modifier]: !settings.mods[modifier] } })
            : undefined
        }
      >
        {fields
          .filter((f) => !f.color)
          .map((f) =>
            f.choices ? (
              <label className="choice-field" key={f.key}>
                {f.label}
                <select
                  value={settings.p[f.key]}
                  onChange={(e) =>
                    change({ ...settings, p: { ...settings.p, [f.key]: Number(e.target.value) } })
                  }
                >
                  {f.choices.map((label, index) => (
                    <option key={label} value={index}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ) : f.key === 'seed' ? (
              <div className="seed-field" key={f.key}>
                <Slider f={f} v={settings.p[f.key]} set={(val) => swatch(f, val)} />
                <button
                  className="icon small"
                  aria-label="Shuffle layer seed"
                  title="Shuffle layer seed"
                  onClick={() => swatch(f, randomSeed())}
                >
                  <Dices />
                </button>
              </div>
            ) : (
              <Slider key={f.key} f={f} v={settings.p[f.key]} set={(val) => swatch(f, val)} />
            ),
          )}
        {colors.length > 0 && (
          <Colors
            fields={colors}
            settings={settings}
            change={swatch}
            reset={() => {
              const p = { ...settings.p }
              for (const f of colors) p[f.key] = f.start
              change({ ...settings, p })
            }}
          />
        )}
      </Fold>
    )
  })
}
