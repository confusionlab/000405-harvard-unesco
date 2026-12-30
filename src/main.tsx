import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Undo2,
  Redo2,
  Check,
  Download,
  Save,
  Upload,
  FileJson,
  X,
  Trash2,
  Layers3,
  Image as ImageIcon,
  Proportions,
  Keyboard,
  AlertTriangle,
  Box,
  Brush,
  Blend,
} from 'lucide-react'
import { type Painting, ratios, readPainting } from './model'
import { preset } from './presets'
import { useHistory } from './editor/history'
import { Stage, type StageApi } from './editor/Stage'
import { Inspector } from './editor/Inspector'
import '@fontsource-variable/inter'
import './studio.css'

const samples = [preset(0), preset(1), preset(2), preset(3), preset(4)]
const openingStudy = samples.find((s) => s.title === document.documentElement.dataset.study)
const palette = [
  ['#7596ab', '#edc437', '#719132', '#db3416'],
  ['#31545a', '#ffda81', '#cc8126', '#923016'],
  ['#181d4d', '#766b92', '#bfb3cc', '#ffeaba'],
  ['#cd642e', '#859135', '#e9ad26', '#286154'],
  ['#181826', '#f6f3eb', '#d11d0f', '#719132'],
]
import type { ViewMode } from './paint/renderer'
const modes = { '3D': Box, Strokes: Brush, 'Final composite': Blend }
const labels = Object.keys(modes) as ViewMode[]
const shortcuts = [
  ['3D / Strokes / Final composite', '1 / 2 / 3'],
  ['Orbit in 3D', 'Drag'],
  ['Orbit while painting', 'O'],
  ['Play or pause', 'Space'],
  ['Toggle focus mode', 'F'],
  ['Fit painting', '0'],
  ['Select layer', 'Click its paint'],
  ['Move / pan tools', 'V / H'],
  ['Pan painting', 'Shift + drag'],
  ['Solo a layer', 'Alt / ⌥ + eye'],
  ['Change layer order', 'Drag row'],
  ['Reset parameter', 'Double-click label'],
  ['Undo', '⌘ / Ctrl Z'],
  ['Redo', '⌘ / Ctrl ⇧ Z'],
  ['Save scene', '⌘ / Ctrl S'],
]
function download(data: Blob, name: string) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(data)
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
function App() {
  const { history, edit, travel, saved, saveLibrary, writeError } = useHistory(openingStudy)
  const world = history.present
  const [mode, setMode] = useState<ViewMode>(openingStudy ? '3D' : 'Final composite')
  const [selection, select] = useState(world.layers[0]?.id ?? ''),
    [solo, isolate] = useState<string | null>(null)
  const [pickVersion, bump] = useState(0)
  const active = world.layers.find((l) => l.id === selection) ?? world.layers[0]
  const [focus, setFocus] = useState(false),
    [mobile, setMobile] = useState(false)
  const [popup, setPopup] = useState(''),
    [dialog, modal] = useState('')
  const [name, rename] = useState(''),
    [size, resolution] = useState(2400),
    [busy, setBusy] = useState(false)
  const [message, tell] = useState('')
  const stage = useRef<StageApi>(null),
    file = useRef<HTMLInputElement>(null)
  const fileName = world.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'Painting'
  const presetSelected = samples.findIndex((w) => w.title === world.title)
  const soloId = world.layers.some((l) => l.id === solo) ? solo : null
  const open = (id: string) => setPopup(id === popup ? '' : id)
  function load(w: Painting) {
    edit(() => w)
    select(w.layers[0]?.id ?? '')
    isolate(null)
    setPopup('')
    stage.current?.fit()
  }
  function save() {
    rename(world.title)
    modal('save')
    setPopup('')
  }
  function write() {
    const title = name.trim()
    if (!title) return
    const next = { ...world, title }
    try {
      saveLibrary([next, ...saved.filter((w) => w.title !== title)])
      if (title !== world.title) edit(() => next)
      modal('')
      tell('Scene saved in this browser')
    } catch {
      tell('Storage is full. Export scene JSON to keep your work.')
    }
  }
  async function png() {
    setBusy(true)
    try {
      const blob = await stage.current!.png(size)
      download(blob, fileName + (mode === 'Final composite' ? '' : ' - ' + mode) + '.png')
      setPopup('')
    } catch {
      tell('Could not export this size. Try a smaller image.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!message) return
    const id = setTimeout(() => tell(''), 3500)
    return () => clearTimeout(id)
  }, [message])
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest('.top-menu')) setPopup('')
    }
    function key(e: KeyboardEvent) {
      const cmd = e.metaKey || e.ctrlKey,
        k = e.key.toLowerCase()
      if (e.key === 'Escape') {
        if (dialog) modal('')
        else if (popup) setPopup('')
        else if (focus) setFocus(false)
        else if (solo) isolate(null)
        return
      }
      if (
        dialog ||
        (e.target instanceof HTMLInputElement && e.target.type !== 'range') ||
        e.target instanceof HTMLSelectElement
      )
        return
      if (cmd && k === 'z') {
        e.preventDefault()
        travel(e.shiftKey ? 'redo' : 'undo')
      }
      if (cmd && k === 's') {
        e.preventDefault()
        save()
      }
      if (cmd || e.altKey) return
      if (['1', '2', '3'].includes(k)) setMode(labels[Number(k) - 1])
      if (k === ' ') {
        e.preventDefault()
        stage.current?.play()
      }
      if (k === 'f') {
        setFocus((f) => !f)
        setMobile(false)
      }
      if (k === '0') stage.current?.fit()
      if (k === '?') modal('keys')
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', outside)
    }
  })
  return (
    <div className={'app' + (focus ? ' focused' : '') + (mobile ? ' inspect' : '')}>
      <header>
        <div className="brand">
          <img src="/flower.svg" alt="" />
          Fieldwork
        </div>
        <i className="divider" />
        <div className="top-menu project">
          <button className="project-title" onClick={() => open('library')} aria-expanded={popup === 'library'}>
            <span>{world.title}</span>
            <ChevronDown />
          </button>
          {popup === 'library' && (
            <div className="popup library scroll">
              <h3>Studies</h3>
              {samples.map((s, i) => (
                <button key={s.title} onClick={() => load(s)}>
                  <span className="paint-chips">
                    {palette[i].map((c) => (
                      <i key={c} style={{ backgroundColor: c }} />
                    ))}
                  </span>
                  {s.title}
                  {presetSelected === i && <Check />}
                </button>
              ))}
              {saved.length > 0 && (
                <>
                  <hr />
                  <h3>Saved in this browser</h3>
                  {saved.map((s) => (
                    <div className="saved" key={s.title}>
                      <button onClick={() => load(s)}>{s.title}</button>
                      <button
                        className="icon"
                        aria-label={'Delete saved ' + s.title}
                        onClick={() => {
                          if (confirm('Delete saved scene “' + s.title + '” from this browser?'))
                            saveLibrary(saved.filter((w) => w !== s))
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                </>
              )}
              <hr />
              <button onClick={() => file.current?.click()}>
                <Upload />
                Import scene JSON
              </button>
              <button onClick={() => load({ ...preset(), title: 'Untitled', layers: [] })}>
                <Proportions />
                Blank canvas
              </button>
            </div>
          )}
        </div>
        <input
          hidden
          type="file"
          accept=".json,application/json"
          ref={file}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 2000000) throw Error()
              load(readPainting(JSON.parse(await f.text())))
              tell('Scene imported')
            } catch {
              tell('Choose a valid Fieldwork scene JSON file.')
            }
          }}
        />
        {writeError && (
          <span className="warning" title="Local autosave unavailable">
            <AlertTriangle />
          </span>
        )}
        <div className="history">
          <button
            className="icon"
            title="Undo (⌘ Z)"
            aria-label="Undo"
            disabled={!history.past.length}
            onClick={() => travel('undo')}
          >
            <Undo2 />
          </button>
          <button
            className="icon"
            title="Redo (⌘ ⇧ Z)"
            aria-label="Redo"
            disabled={!history.future.length}
            onClick={() => travel('redo')}
          >
            <Redo2 />
          </button>
        </div>
        <div className="view-tabs" role="group" aria-label="View mode">
          {labels.map((label, i) => {
            const Icon = modes[label]
            return (
              <button
                key={label}
                title={label + ' (' + (i + 1) + ')'}
                aria-label={label}
                aria-pressed={mode === label}
                onClick={() => setMode(label)}
              >
                <Icon />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
        <div className="top-menu ratio">
          <button className="subtle" aria-label="Canvas format" onClick={() => open('format')}>
            <Proportions />
            {
              Object.entries(ratios)
                .find(([, v]) => v === world.aspect)?.[0]
                .split(' · ')[1]
            }
            <ChevronDown />
          </button>
          {popup === 'format' && (
            <div className="popup format">
              <h3>Canvas format</h3>
              {Object.entries(ratios).map(([label, a]) => (
                <button
                  key={a}
                  onClick={() => {
                    edit((w) => ({ ...w, aspect: a }))
                    setPopup('')
                  }}
                >
                  {label}
                  {a === world.aspect && <Check />}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="icon keys"
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          onClick={() => modal('keys')}
        >
          <Keyboard />
        </button>
        <i className="divider end" />
        <button className="save" aria-label="Save scene" onClick={save}>
          <Save />
          <span>Save</span>
        </button>
        <div className="top-menu">
          <button className="export" aria-label="Export" onClick={() => open('export')}>
            <Download />
            <span>Export</span>
            <ChevronDown />
          </button>
          {popup === 'export' && (
            <div className="popup exports">
              <h3>Export painting</h3>
              <label>
                Resolution
                <select aria-label="Resolution" value={size} onChange={(e) => resolution(+e.target.value)}>
                  {[1200, 2400, 3600].map((n) => (
                    <option key={n} value={n}>
                      {n} × {Math.round(n / world.aspect)} px
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy} onClick={png}>
                <ImageIcon />
                {busy ? 'Rendering…' : soloId ? 'Download solo PNG' : 'Download PNG'}
              </button>
              <hr />
              <button
                onClick={() => {
                  download(
                    new Blob([JSON.stringify(world, null, 2)], { type: 'application/json' }),
                    fileName + '.json',
                  )
                  setPopup('')
                }}
              >
                <FileJson />
                Export scene JSON
              </button>
            </div>
          )}
        </div>
        <button aria-label="Open inspector" className="mobile-open icon" onClick={() => setMobile(!mobile)}>
          <Layers3 />
        </button>
      </header>
      <Stage
        mode={mode}
        select={(id) => {
          select(id)
          bump((v) => v + 1)
        }}
        ref={stage}
        world={world}
        solo={soloId}
        focus={focus}
        onFocus={() => {
          setFocus(!focus)
          setMobile(false)
        }}
        selected={active}
        setSeed={(seed) => edit((w) => ({ ...w, seed }))}
        move={(id, x, y) =>
          edit(
            (w) => ({ ...w, layers: w.layers.map((l) => (l.id !== id ? l : { ...l, p: { ...l.p, x, y } })) }),
            'move' + id,
          )
        }
      />
      {mobile && <div className="backdrop" onClick={() => setMobile(false)} />}
      <Inspector
        pickVersion={pickVersion}
        world={world}
        edit={edit}
        selected={active}
        select={select}
        solo={soloId}
        isolate={isolate}
        close={() => setMobile(false)}
      />
      {dialog && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) modal('')
          }}
        >
          <div className="dialog" role="dialog" aria-modal="true">
            <div className="section-title">
              <strong>{dialog === 'save' ? 'Save scene' : 'Keyboard & mouse'}</strong>
              <button className="icon" aria-label="Close" onClick={() => modal('')}>
                <X />
              </button>
            </div>
            {dialog === 'save' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  write()
                }}
              >
                <label>
                  Scene name
                  <input
                    aria-label="Scene name"
                    autoFocus
                    maxLength={52}
                    value={name}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <p>Saved in this browser. Export scene JSON to move it to another device.</p>
                <button className="export" disabled={!name.trim()}>
                  {saved.some((s) => s.title === name.trim()) ? 'Replace saved scene' : 'Save scene'}
                </button>
              </form>
            ) : (
              <div className="shortcuts">
                {shortcuts.map(([a, b]) => (
                  <div key={a}>
                    <span>{a}</span>
                    <kbd>{b}</kbd>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
