// The layers of what is open, front first. Drag to reorder, click to select.
import { useRef, useState } from 'react'
import { Eye, EyeOff, Grid3x3, Shapes, Sprout } from 'lucide-react'
import { newSpread } from '../scene/model.ts'
import type { Asset, Child } from '../scene/types.ts'
import { addChild, moveChild, updateChild, type Holder } from './edit.ts'
import { library, useLibrary } from './library.ts'
import type { View } from './frame.ts'

export function Layers({ view, selected, select }: { view: View | null; selected: string | null; select: (id: string | null) => void }) {
  const lib = useLibrary()
  const dragging = useRef<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  if (!view) return null
  const holder: Holder | undefined = view.type === 'scenes' ? lib.get('scenes', view.id) : lib.get('assets', view.id)
  if (!holder) return null
  if (view.type === 'assets' && (holder as Asset).kind !== 'group') return null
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
        {!list.length && <div className="hint">Drag assets from the library onto the picture.</div>}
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
