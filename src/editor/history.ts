import { type Painting, readPainting } from '../model.ts'
import { preset } from '../presets.ts'
import { useCallback, useEffect, useReducer, useState } from 'react'

export interface EditState {
  present: Painting
  past: Painting[]
  future: Painting[]
  group?: string
  stamp?: number
}
type Action =
  { step: 'undo' | 'redo' } | { step: 'edit'; apply: (w: Painting) => Painting; group?: string; stamp: number }
function reduce(s: EditState, a: Action): EditState {
  if (a.step === 'edit') {
    const next = a.apply(s.present)
    if (s.present === next) return s
    const merge = a.group && a.group === s.group && a.stamp - (s.stamp ?? 0) < 650
    return {
      present: next,
      past: merge ? s.past : [...s.past.slice(-79), s.present],
      future: [],
      stamp: a.stamp,
      group: a.group,
    }
  }
  const undo = a.step === 'undo'
  const next = undo ? s.past.at(-1) : s.future[0]
  if (!next) return s
  return {
    present: next,
    past: undo ? s.past.slice(0, -1) : [...s.past, s.present],
    future: undo ? [s.present, ...s.future] : s.future.slice(1),
  }
}
const library = 'fieldwork.scenes.v1'
function loadDraft(autosave: string, initial?: Painting) {
  try {
    const source = localStorage.getItem(autosave)
    if (source) return readPainting(JSON.parse(source))
  } catch {
    /* A damaged draft need not block a fresh canvas. */
  }
  return initial ?? preset()
}
function loadSaved(): Painting[] {
  try {
    return JSON.parse(localStorage.getItem(library) ?? '[]').map(readPainting)
  } catch {
    return []
  }
}
export function useHistory(initial?: Painting) {
  const autosave = 'fieldwork.draft.v1' + (initial ? '.' + initial.title : '')
  const [history, dispatch] = useReducer(reduce, null, () => ({
    present: loadDraft(autosave, initial),
    past: [],
    future: [],
  }))
  const [saved, setSaved] = useState(loadSaved)
  const [writeError, setWriteError] = useState(false)
  const edit = useCallback(
    (apply: (w: Painting) => Painting, group?: string) =>
      dispatch({ step: 'edit', apply, group, stamp: performance.now() }),
    [],
  )
  const travel = useCallback((step: 'undo' | 'redo') => dispatch({ step }), [])
  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(autosave, JSON.stringify(history.present))
        setWriteError(false)
      } catch {
        setWriteError(true)
      }
    }
    const id = setTimeout(save, 250)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(id)
      window.removeEventListener('pagehide', save)
    }
  }, [history.present, autosave])
  const saveLibrary = (scenes: Painting[]) => {
    localStorage.setItem(library, JSON.stringify(scenes))
    setSaved(scenes)
  }
  return { history, edit, travel, saved, saveLibrary, writeError }
}
