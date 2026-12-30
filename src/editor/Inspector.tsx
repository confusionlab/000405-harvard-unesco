import { useState, useRef, useEffect, type ReactNode } from 'react'
import {
  Layers3,
  SlidersHorizontal,
  Plus,
  Eye,
  EyeOff,
  Ellipsis,
  GripVertical,
  Copy,
  Trash2,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Wind,
  Paintbrush,
  SquarePen,
  Check,
  Headphones,
  GripHorizontal,
  Search,
  X,
} from 'lucide-react'
import {
  type Painting,
  type Settings,
  type Layer,
  type Kind,
  names,
  layerFields,
  createLayer,
  styleSpec,
  motionSpec,
  settings,
} from '../model'
import { Fields, randomSeed } from './Fields'
import { Thumb } from './Thumb'
import { stack } from '../presets'
import type { useHistory } from './history'
interface Props {
  pickVersion: number
  world: Painting
  edit: ReturnType<typeof useHistory>['edit']
  selected?: Layer
  select: (id: string) => void
  solo: string | null
  isolate: (id: string | null) => void
  close: () => void
}
type Tab = 'Layers' | 'Style' | 'Motion'
const tabs = { Layers: Layers3, Style: Paintbrush, Motion: Wind }
export function Inspector({ pickVersion, world, edit, selected, select, solo, isolate, close }: Props) {
  const [tab, setTab] = useState<Tab>('Layers')
  useEffect(() => setTab('Layers'), [pickVersion])
  const [add, adding] = useState(false),
    [query, search] = useState('')
  const [menu, show] = useState<{ id: string; y: number } | null>(null)
  const [renaming, rename] = useState('')
  const [drag, dragging] = useState<string | null>(null),
    [over, dragOver] = useState(-1)
  const [split, divide] = useState(49)
  const container = useRef<HTMLElement>(null),
    panels = useRef<HTMLDivElement>(null),
    list = useRef<HTMLDivElement>(null)
  const options = world.layers.find((l) => l.id === menu?.id)
  useEffect(() => {
    const dismiss = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.layer-menu,.add-menu,.add-layer,.more')) {
        show(null)
        adding(false)
      }
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        show(null)
        adding(false)
        rename('')
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    if (tab === 'Layers') list.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected?.id, tab])
  function change(id: string, apply: (l: Layer) => Layer, group?: string) {
    edit(
      (w) => ({ ...w, layers: w.layers.map((l) => (l.id === id ? apply(l) : l)) }),
      group ? id + group : undefined,
    )
  }
  function patch(id: string, values: Partial<Layer>, group?: string) {
    change(id, (l) => ({ ...l, ...values }), group)
  }
  function move(id: string, to: number) {
    edit((w) => {
      const layers = [...w.layers],
        n = layers.findIndex((l) => l.id === id)
      if (n < 0 || n === to || to < 0 || to >= layers.length) return w
      layers.splice(to, 0, ...layers.splice(n, 1))
      return { ...w, layers }
    })
  }
  function insert(k: Kind, copy?: Layer) {
    const id = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
      l = copy ? { ...copy, id, name: copy.name + ' copy' } : createLayer(k, id)
    if (!copy) l.p.seed = randomSeed()
    const same = world.layers.findIndex((l) => l.kind === k)
    const behind = world.layers.findIndex((l) => stack.indexOf(l.kind) > stack.indexOf(k))
    const index = copy
      ? world.layers.indexOf(copy)
      : same >= 0
        ? same
        : behind >= 0
          ? behind
          : world.layers.length
    edit((w) => ({ ...w, layers: w.layers.toSpliced(index, 0, l) }))
    select(id)
    isolate(null)
    adding(false)
    show(null)
  }
  function remove(l: Layer) {
    const layers = world.layers.filter((a) => a.id !== l.id)
    if (selected === l) select(layers[Math.min(world.layers.indexOf(l), layers.length - 1)]?.id ?? '')
    if (solo === l.id) isolate(null)
    edit((w) => ({ ...w, layers }))
    show(null)
  }
  function reset(l: Layer) {
    const { p, mods } = createLayer(l.kind)
    patch(l.id, { p, mods })
    show(null)
  }
  function openMenu(id: string, y: number) {
    const box = container.current!.getBoundingClientRect()
    show(menu?.id === id ? null : { id, y: Math.max(6, Math.min(y - box.top, box.height - 265)) })
    adding(false)
  }
  function option(label: string, icon: ReactNode, action: () => void, disabled = false) {
    return (
      <button
        disabled={disabled}
        onClick={() => {
          action()
          show(null)
        }}
      >
        {icon}
        {label}
      </button>
    )
  }
  const title = tab === 'Style' ? 'Painting style' : 'Scene motion',
    groups = tab === 'Style' ? styleSpec : motionSpec
  const setting = tab === 'Style' ? 'style' : 'motion'
  const applyGlobal = (s: Settings, key?: string) =>
    edit((w) => ({ ...w, [setting]: s }), key ? setting + key : undefined)
  const matches = (Object.keys(names) as Kind[]).filter((k) =>
    names[k].toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <aside ref={container}>
      <div className="tabs">
        {(Object.keys(tabs) as Tab[]).map((t) => {
          const Icon = tabs[t]
          return (
            <button
              key={t}
              className={tab === t ? 'current' : ''}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t)
                show(null)
                adding(false)
              }}
            >
              <Icon />
              {t}
            </button>
          )
        })}
        <button className="mobile-close" aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      {tab === 'Layers' ? (
        <div className="panels" ref={panels}>
          <div className="stack" style={{ height: split + '%' }}>
            <div className="stack-heading">
              <span>
                {solo ? (
                  <button className="solo-clear" onClick={() => isolate(null)}>
                    Exit solo <X />
                  </button>
                ) : (
                  <>
                    World layers <em>{world.layers.length}</em>
                  </>
                )}
              </span>
              <button
                className="add-layer"
                disabled={world.layers.length >= 64}
                onClick={() => {
                  adding(!add)
                  search('')
                  show(null)
                }}
              >
                <Plus /> Add layer
              </button>
            </div>
            <div className="layer-list scroll" ref={list}>
              {world.layers.map((l, i) => {
                const on = solo ? solo === l.id : l.on,
                  active = l === selected
                return (
                  <div
                    key={l.id}
                    className={
                      'layer' +
                      (active ? ' selected' : '') +
                      (on ? '' : ' off') +
                      (over === i
                        ? i > world.layers.findIndex((a) => a.id === drag)
                          ? ' after'
                          : ' before'
                        : '')
                    }
                    data-layer={l.kind}
                    draggable={!renaming}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', l.id)
                      e.dataTransfer.effectAllowed = 'move'
                      dragging(l.id)
                    }}
                    onDragOver={(e) => {
                      if (drag) {
                        e.preventDefault()
                        dragOver(i)
                      }
                    }}
                    onDragEnd={() => {
                      dragging(null)
                      dragOver(-1)
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (drag) move(drag, i)
                      dragging(null)
                      dragOver(-1)
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      openMenu(l.id, e.clientY)
                    }}
                  >
                    <GripVertical className="drag" />
                    <button
                      className={'icon visible' + (solo === l.id ? ' active' : '')}
                      aria-label={'Show ' + l.name}
                      aria-pressed={on}
                      title="Show layer · Option/Alt-click to solo"
                      onClick={(e) => {
                        if (e.altKey || solo) {
                          isolate(solo === l.id ? null : l.id)
                          select(l.id)
                        } else {
                          patch(l.id, { on: !l.on })
                        }
                      }}
                    >
                      {on ? <Eye /> : <EyeOff />}
                    </button>
                    {renaming === l.id ? (
                      <input
                        className="rename"
                        autoFocus
                        defaultValue={l.name}
                        maxLength={52}
                        onFocus={(e) => e.target.select()}
                        onBlur={(e) => {
                          if (e.target.value.trim()) patch(l.id, { name: e.target.value.trim() })
                          rename('')
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') {
                            e.currentTarget.value = l.name
                            rename('')
                          }
                        }}
                      />
                    ) : (
                      <button
                        className="layer-name"
                        aria-pressed={active}
                        onClick={() => select(l.id)}
                        onDoubleClick={() => rename(l.id)}
                      >
                        <Thumb layer={l} />
                        <span>{l.name}</span>
                        {solo === l.id && <em>Solo</em>}
                      </button>
                    )}
                    <button
                      className="icon more"
                      aria-label={l.name + ' options'}
                      title="Layer options"
                      onClick={(e) => openMenu(l.id, e.currentTarget.getBoundingClientRect().bottom)}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                )
              })}
              {!world.layers.length && <p className="empty">Add a layer to begin painting.</p>}
            </div>
          </div>
          <div
            className="splitter"
            title="Drag to resize layers"
            onDoubleClick={() => divide(49)}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const rect = panels.current!.getBoundingClientRect()
              divide(Math.max(20, Math.min(82, ((e.clientY - rect.top) * 100) / rect.height)))
            }}
          >
            <GripHorizontal />
          </div>
          {selected && (
            <div className="inspector">
              <div className="section-title">
                <SlidersHorizontal />
                <strong>{selected.name}</strong>
                <button
                  className="icon"
                  title="Reset layer"
                  aria-label="Reset layer"
                  onClick={() => reset(selected)}
                >
                  <RotateCcw />
                </button>
              </div>
              <div className="scroll properties" key={selected.id + '/' + selected.kind}>
                <Fields
                  groups={layerFields(selected.kind)}
                  scope={selected.id}
                  settings={selected}
                  change={(s, group) => patch(selected.id, s, group)}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="global scroll">
          <div className="section-title">
            <strong>{title}</strong>
            <button
              className="icon"
              title={'Reset ' + tab}
              aria-label={'Reset ' + tab}
              onClick={() => applyGlobal(settings(groups))}
            >
              <RotateCcw />
            </button>
          </div>
          <Fields
            scope={setting}
            key={setting}
            groups={groups}
            settings={world[setting]}
            change={applyGlobal}
          />
        </div>
      )}
      {add && (
        <div className="popup add-menu">
          <label>
            <Search />
            <input
              autoFocus
              placeholder="Search layers"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="scroll">
            {matches.map((k) => (
              <button key={k} onClick={() => insert(k)}>
                <Thumb layer={createLayer(k)} />
                {names[k]}
                <Plus />
              </button>
            ))}
            {!matches.length && <p className="empty">No matching layers.</p>}
          </div>
        </div>
      )}
      {options && menu && (
        <div className="popup layer-menu" style={{ top: menu.y }}>
          {option('Rename', <SquarePen />, () => rename(options.id))}
          {option('Duplicate', <Copy />, () => insert(options.kind, options), world.layers.length >= 64)}
          {option(
            solo === options.id ? 'Exit solo' : 'Solo layer',
            solo === options.id ? <Check /> : <Headphones />,
            () => isolate(solo === options.id ? null : options.id),
          )}
          {option(
            'Move up',
            <ArrowUp />,
            () => move(options.id, world.layers.indexOf(options) - 1),
            options === world.layers[0],
          )}
          {option(
            'Move down',
            <ArrowDown />,
            () => move(options.id, world.layers.indexOf(options) + 1),
            options === world.layers.at(-1),
          )}
          {option('Reset layer', <RotateCcw />, () => reset(options))}
          {option('Remove', <Trash2 />, () => remove(options))}
        </div>
      )}
    </aside>
  )
}
