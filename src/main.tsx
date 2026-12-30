import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './editor/studio.css'
import { App } from './editor/App.tsx'
import { Play } from './editor/Play.tsx'
import { stats } from './editor/Stage.tsx'
import { library } from './editor/library.ts'
import { clock } from './editor/clock.ts'

// /play/<scene> is live full-screen playback; everything else is the editor.
const play = location.pathname.match(/^\/play\/([a-z0-9-]+)\/?$/)
// A handle for checks run from a browser.
Object.assign(window, { editor: { stats, library, clock } })
createRoot(document.getElementById('root')!).render(<StrictMode>{play ? <Play id={play[1]} /> : <App />}</StrictMode>)
