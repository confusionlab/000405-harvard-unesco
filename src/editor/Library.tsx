// The left panel: the layers of what is open, and the library of everything made.
import { useMemo, useRef, useState } from 'react'
import { ChevronDown, Eye, EyeOff, Film, Grid3x3, Plus, Search, Shapes, Sprout } from 'lucide-react'
import { kinds } from '../objects/index.ts'
import { topicName, topics } from '../objects/topics.ts'
import { settings } from '../fields.ts'
import { newGroup, newScene, newSpread, uniqueId, whereUsed } from '../scene/model.ts'
import type { Asset, Child, Scene } from '../scene/types.ts'
import { addChild, moveChild, updateChild, type Holder } from './edit.ts'
import { library, useLibrary } from './library.ts'
import { useThumb } from './thumbs.ts'
import type { View } from './frame.ts'

interface Props {
  view: View | null
  selected: string | null
  select: (id: string | null) => void
  open: (type: 'assets' | 'scenes', id: string) => void
  place: (asset: string) => void
}

export function Layers({ view, selected, select }: Props) {
  const lib = useLibrary()
  const dragging = useRef<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  if (!view) return null
  const holder: Holder | undefined = view.type === 'scenes' ? lib.get('scenes', view.id) : lib.get('assets', view.id)
  if (!holder) return null
  if (view.type === 'assets' && holder && (holder as Asset).kind !== 'group') return null
  const list = [...holder.children].reverse()
  const name = (c: Child) => c.name ?? (c.type === 'place' ? (lib.get('assets', c.asset)?.name ?? 'Missing') : 'Spread')
  const change = (next: Holder) => library.change(view.type, view.id, next)
  return (
    <section className="layers">
      <div className="panel-title">
        <span>Layers</span>
        <button
          className="icon small"
          title="Add a spread: assets placed automatically by count, spacing and mix"
          aria-label="Add a spread"
          onClick={() => {
            const s = newSpread([], { x: 0, y: view.type === 'scenes' ? 560 : -100 })
            change(addChild(holder, s))
            select(s.id)
          }}
        >
          <Sprout />
        </button>
      </div>
      <div className="layer-list scroll">
        {!list.length && <div className="hint">Drag assets here from the library below, or onto the picture.</div>}
        {list.map((c, i) => (
          <div
            key={c.id}
            className={'layer' + (c.id === selected ? ' on' : '') + (c.hidden ? ' hidden' : '') + (over === i ? ' drop' : '')}
            draggable
            onDragStart={(e) => {
              dragging.current = c.id
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              if (dragging.current) {
                e.preventDefault()
                setOver(i)
              }
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              const id = dragging.current
              dragging.current = null
              if (id && id !== c.id) change(moveChild(holder, id, holder.children.length - 1 - i))
            }}
            onClick={() => select(c.id)}
          >
            <span className="layer-icon">{c.type === 'spread' ? <Grid3x3 /> : <Shapes />}</span>
            <span className="layer-name">{name(c)}</span>
            <button
              className="icon small"
              aria-label={(c.hidden ? 'Show ' : 'Hide ') + name(c)}
              onClick={(e) => {
                e.stopPropagation()
                change(updateChild(holder, c.id, (x) => ({ ...x, hidden: !x.hidden })))
              }}
            >
              {c.hidden ? <EyeOff /> : <Eye />}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

function Card({ type, doc, active, onOpen, onPlace }: { type: 'assets' | 'scenes'; doc: Asset | Scene; active: boolean; onOpen: () => void; onPlace?: () => void }) {
  const lib = useLibrary()
  const url = useThumb(type, doc)
  const used = type === 'assets' ? whereUsed(doc.id, lib.list('assets'), lib.list('scenes')) : null
  const uses = used ? used.direct.length + used.indirect.length : 0
  const kind = type === 'assets' ? (doc as Asset).kind : null
  const topicsOf = kind && kind !== 'group' ? (kinds[kind]?.topics ?? []) : []
  // A double-click places the asset where you are; so a single click waits a
  // moment before opening it, in case a second click follows.
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const title = used
    ? `${doc.name}\n${uses ? 'Used in ' + [...used.direct, ...used.indirect].map((u) => u.name).join(', ') : 'Not used yet'}\nClick to open · Drag onto the picture · Double-click to place`
    : doc.name
  return (
    <div
      className={'card' + (active ? ' on' : '')}
      draggable={type === 'assets'}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-asset', doc.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onClick={(e) => {
        clearTimeout(pending.current)
        if (!onPlace) return onOpen()
        if (e.detail < 2) pending.current = setTimeout(onOpen, 280)
      }}
      onDoubleClick={() => {
        clearTimeout(pending.current)
        onPlace?.()
      }}
      title={title}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen()
      }}
    >
      <div className="thumb" style={url ? { backgroundImage: `url(${url})` } : undefined}>
        {kind === 'group' && <span className="badge group">Made of assets</span>}
        {uses > 0 && <span className="badge uses">{uses}</span>}
      </div>
      <div className="card-name">{doc.name}</div>
      {topicsOf.length > 0 && <div className="card-topics">{topicsOf.map(topicName).join(' · ')}</div>}
    </div>
  )
}

export function Library({ view, open, place }: Props) {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const q = query.trim().toLowerCase()
  const match = (d: { name: string; category?: string; kind?: string }) =>
    !q || d.name.toLowerCase().includes(q) || (d.category ?? '').toLowerCase().includes(q) || (d.kind ?? '').includes(q)
  const scenes = lib.list('scenes').filter(match).sort((a, b) => a.name.localeCompare(b.name))
  const assets = lib.list('assets').filter((a) => match(a) || (kinds[a.kind]?.topics ?? []).some((t) => topicName(t).toLowerCase().includes(q)))
  const groups = useMemo(() => {
    const m = new Map<string, Asset[]>()
    for (const a of assets) {
      const c = a.category || 'Uncategorized'
      m.set(c, [...(m.get(c) ?? []), a])
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name))
    return [...m].sort((a, b) => a[0].localeCompare(b[0]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib.version, q])
  const create = (asset: Asset) => {
    library.change('assets', asset.id, asset)
    open('assets', asset.id)
    setMenu(false)
  }
  const byTopic = topics.map((t) => ({ t, list: Object.values(kinds).filter((k) => k.topics?.includes(t.id)) })).filter((x) => x.list.length)
  const others = Object.values(kinds).filter((k) => !k.topics?.length)
  const fromKind = (id: string) => {
    const k = kinds[id]
    const asset: Asset = {
      version: 1,
      id: '',
      name: k.name,
      category: k.category,
      kind: id,
      params: settings(k.sections),
      children: [],
    }
    asset.id = uniqueId(k.name, library.taken)
    create(asset)
  }
  const section = (key: string, title: string, body: React.ReactNode, count: number) => (
    <div className="lib-section" key={key}>
      <button className="lib-heading" onClick={() => setClosed({ ...closed, [key]: !closed[key] })} aria-expanded={!closed[key]}>
        <ChevronDown className={closed[key] ? 'closed' : ''} />
        {title}
        <span className="count">{count}</span>
      </button>
      {!closed[key] && <div className="cards">{body}</div>}
    </div>
  )
  return (
    <section className="library">
      <div className="panel-title">
        <span>Library</span>
        <div className="menu-wrap">
          <button className="new" onClick={() => setMenu(!menu)} aria-expanded={menu}>
            <Plus /> New
          </button>
          {menu && (
            <div className="menu scroll" role="menu" onMouseLeave={() => setMenu(false)}>
              <button
                role="menuitem"
                onClick={() => {
                  const s = newScene('New scene', library.taken)
                  library.change('scenes', s.id, s)
                  open('scenes', s.id)
                  setMenu(false)
                }}
              >
                <Film /> Scene
              </button>
              <button role="menuitem" onClick={() => create(newGroup('New object', library.taken))}>
                <Shapes /> Object made of assets
              </button>
              <div className="menu-label">STEM topics</div>
              {byTopic.map(({ t, list }) =>
                list.map((k) => (
                  <button role="menuitem" key={t.id + k.id} onClick={() => fromKind(k.id)}>
                    <span className="menu-topic">{t.name}</span> {k.name}
                  </button>
                )),
              )}
              <div className="menu-label">Fieldwork</div>
              {others.map((k) => (
                <button role="menuitem" key={k.id} onClick={() => fromKind(k.id)}>
                  {k.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <label className="search">
        <Search />
        <input aria-label="Search the library" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="lib-body scroll">
        {section(
          'scenes',
          'Scenes',
          scenes.map((s) => <Card key={s.id} type="scenes" doc={s} active={view?.type === 'scenes' && view.id === s.id} onOpen={() => open('scenes', s.id)} />),
          scenes.length,
        )}
        {groups.map(([category, list]) =>
          section(
            'c:' + category,
            category,
            list.map((a) => (
              <Card key={a.id} type="assets" doc={a} active={view?.type === 'assets' && view.id === a.id} onOpen={() => open('assets', a.id)} onPlace={() => place(a.id)} />
            )),
            list.length,
          ),
        )}
        {lib.problems.length > 0 && (
          <div className="problems">
            {lib.problems.map((p) => (
              <div key={p}>{p}</div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
