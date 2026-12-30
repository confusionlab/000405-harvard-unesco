# 000405-harvard-unesco
Harvard UNESCO · Project Manager UUID: 422EBDBC-D535-46FC-9867-68F6D49A0329

## Editor

An editor for painted, animated 2D scenes that show STEM topics. A scene is made of procedural objects with editable params, painted by one independent painting engine. It grew out of Fieldwork: Fieldwork's layers are now objects, and its 3D views are gone. The last Fieldwork version is tagged `fieldwork-2026-12-29`.

Open <http://mac-studio.tail082770.ts.net:63232/> from the Mac Studio or any device on the tailnet. Nobody else can open it.

### Using it

- **Library** (left). Assets and scenes by category. Click to open. Drag an asset onto the picture or double-click it to place it in the open scene or object. Use **New** to make a scene or an object. Each card counts the places that use it and names them on hover. Search matches name, category, kind or topic.
- **Picture** (middle). Click a mark to select its object, drag to move it, and Delete removes it. ⌘D duplicates and ⌘Z/⇧⌘Z undo and redo. The switch above it shows the scene **Painted** (1) or **Original** (2): the objects' own flat shapes and colors, before the painting engine. Pinch, or hold ⌘ and scroll, to zoom up to 1600% where the pointer is; the buttons at the top right and the + and − keys zoom too. Scroll or drag with the middle button to move around, and press 0 to see the whole picture again. The part you zoom into is painted again at full sharpness. Play and Export always give the whole painting.
- **Layers** (top right). What is in the open scene or object, front first. Click to select, drag to change what is in front, and use the eye to hide.
- **Inspector** (right, below the layers). The **Selection** tab holds the selected child's place, its params and the changes made only here. A dot marks a local change; click it to follow the original again. **Save changes to the original** applies them everywhere. **Make a new asset** makes an independent copy. **Scene** and **Object** hold the open document's own settings. **Painting engine** holds the engine's settings for every scene, or this scene's changes on top of them.
- **Assets inside assets.** An object can hold placed children and spreads. A spread scatters a mix of assets by count, spacing and clumping. A change to an asset shows everywhere it is used, and the inspector lists those places before you change it. Local changes survive.
- **Timeline** (bottom). Each param has a key button. A key records the value at the playhead, and a param with two keys is animated. Drag keys to move them, pick an easing, and press Delete to remove the selected key. The **Time** section sets the length, frame rate and whether the scene loops or plays once.
- **Play** opens `/play/<scene>` for live full-screen playback. Space plays and pauses, F goes full screen and Home returns to the start.
- **Export** paints stills (PNG) and videos (MP4, or MOV ProRes 4444 and WebM VP9 with transparency when the scene has no background) frame by frame. Files go to `/Volumes/Library/Projects/000405-harvard-unesco/Main/Exports/<scene>/` on the NAS.

Every change saves to `library/` in this checkout within a moment. It shows up live in every other open window. A save is based on a revision of the file, so a window that fell behind never overwrites newer work. The newer copy wins and the stale window reloads it.

### STEM topics

Each of the 13 topics has a first object and a study scene (`study-<topic>`) that animates it on the timeline:

| Topic | First object | | Topic | First object |
| --- | --- | --- | --- | --- |
| Branching | Branching tree | | Gravity and orbits | Galaxy |
| Flocking | Starlings | | Erosion | River delta |
| Entropy | Dandelion | | Cells | Dragonfly wing |
| Golden angle | Sunflower | | Animal patterns | Patterned fish |
| Spiral growth | Fern | | Crystals | Snowflake |
| Waves | Raindrop ripples | | Synchrony | Fireflies |
| Flow and turbulence | Swirling sky | | | |

The rules are simulated, not drawn. The delta is a landscape-evolution model with stream-power erosion. The wing is a Voronoi tessellation that divides cell by cell. The fish runs Gray-Scott reaction-diffusion. The snowflake follows Nakaya's temperature and humidity habits. The fireflies are a Kuramoto model. The starlings use boids with a 2D dive through the flowers.

### Code

| Folder | What it holds |
| --- | --- |
| `src/engine` | The painting engine: WebGL passes, shaders and its own settings. It knows only marks. |
| `src/marks` | The Brush that objects paint marks with. This is the contract between objects and the engine. |
| `src/objects` | Kinds of object. `fieldwork/` holds the meadow, cottage, trees and starlings, and `stem/` holds the topic objects. |
| `src/scene` | The document model: placements, spreads, overrides, tracks, where-used and the evaluator. |
| `src/editor` | The React editor. `frame.ts` is the only place where scenes meet the engine. |
| `server` | The Node server: Vite, the library API, live updates, the Tailscale guard and exports. |
| `library` | Saved assets, scenes and engine settings as JSON. |
| `scripts` | `seed.ts` writes any missing built-in assets and scenes, including the topic studies. |

To add a kind of object, write it in `src/objects/<group>/<name>.ts` with its params as sections of fields. Paint with the Brush in paper units: the picture is 1000 high and y points down. Register it in that group's `index.ts`. Give its rule's section a `topic` if it belongs to a STEM topic. Then add an asset for it with `npm run seed`, or make one in the editor.

### Running and testing

Use Node 26 or later, which runs the TypeScript directly.

```sh
npm ci
npm start          # the editor on port 63232: Tailscale address and 127.0.0.1
npm test           # model, topics, zoom and engine-boundary tests
npm run check      # type checks and a bundle build
npm run seed       # add missing built-in documents to library/
```

These browser checks run against a running editor. They use the installed Chrome. Pass a scratch folder for their screenshots, and set `EDITOR` to test another address:

```sh
EDITOR=http://mac-studio.tail082770.ts.net:63232 node test/browser/criteria.mjs <dir>  # the Spec's success criteria, undone afterwards
node test/browser/export-check.mjs <dir>   # exports through the dialog and compares video with playback
node test/browser/engine-check.mjs <dir>   # reaction around a moved object, calm strokes, the untouched original, and zoomed parts
```

The export check leaves its files on the NAS in `Main/Exports/Golden angle` and `Main/Exports/Export check`.

### The running editor

The Mac Studio keeps the editor running from its own clone at `~/code/000405-harvard-unesco-editor` on `main`. LaunchAgent `net.confusionlab.harvard-unesco-editor` runs `node server/main.ts` there, restarts it if it stops, and logs to `~/Library/Logs/harvard-unesco-editor.log`. Saves from the editor land in that clone's `library/` and appear there as Git changes. Commit them like code. To update the editor, pull in that clone. Vite picks up code changes, and `launchctl kickstart -k gui/$(id -u)/net.confusionlab.harvard-unesco-editor` restarts the server.
