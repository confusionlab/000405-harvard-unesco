# 000405-harvard-unesco
Harvard UNESCO · Project Manager UUID: 422EBDBC-D535-46FC-9867-68F6D49A0329

## Fieldwork

Fieldwork is a procedural painting studio built with Three.js, WebGL 2, TypeScript and React. The world is a stack of independently seeded layers drawn with screen-space marks. It starts with an animated meadow.

Open [Fieldwork.html](dist/Fieldwork.html) in a WebGL 2 browser. The standalone build includes its scripts, styles, font and icon. It works offline. All of the artwork is generated. The private Pinterest reference directory is excluded from version control and the build.

### View modes

Use the center toolbar or the number keys. All three views follow the same saved layer settings, visibility, seeds and timeline. View changes leave the undo history intact.

| Key | View | Controls |
| --- | --- | --- |
| **1** | **3D** | Orbit the solid scene by dragging, Shift-drag to pan, scroll to dolly and press **0** to reset. Click geometry to inspect its layer. |
| **2** | **Strokes** | Inspect the individual marks with the broad ground fills and finishing effects suppressed. The Width slider affects only this preview. |
| **3** | **Final composite** | See the full flat painting with brush texture, paper, color grading and the active modifiers. |

**Style → Camera painting** is on by default. Press **O** or click the orbit icon in either painted view to orbit the shared camera, Shift-drag to pan and scroll to dolly. Press **0** while orbiting to reset. **V** restores layer editing. The camera angle carries between modes and appears in exported PNGs. It is temporary and excluded from saved scenes. Turn Camera painting off to recover the original fixed 2D composition and its hand-authored layer patterns.

### Starling flight

Open **Poppy Meadow** and press **1** for the 3D view. In the default 24-second loop, 128 black starlings bank over the meadow, dive through flower heads around 8–12 seconds and climb in the colors of the petals. They fade back to black on the return flight. Press **Space** to pause and drag the timeline to revisit the pass.

Open [Flock & Flowers](dist/Flock-and-Flowers.html) directly in 3D or choose **Flock & Flowers** from the scene menu. This study keeps the same flight, flowers, grasses and floor. The studio shows transparent areas against a light surface. PNG exports preserve transparency. **Style → Ground** controls the paper behind the scene. **Meadow → Beyond horizon** controls how far the 3D ground continues behind the flowers.

Each bird steers toward the flock, matches local velocities and keeps its distance from up to seven nearby birds. A shared flight path guides the turns and a brief constraint brings each bird through a chosen bloom. Edit **Starlings** to change the flock size, spread and flight. Moving, recoloring or hiding the flower layers changes the targets. If only wildflowers remain the birds visit those. With all flowers hidden they stay airborne and dark. The same animation appears in the painted views with **Camera painting** enabled.

### Editing trees

Open **Five tree forms** from the scene title to compare five individually editable trees. In **Grove → Tree type**, choose Orchard, Oak, Poplar, Fir or Weeping willow. This changes the growth pattern for the whole layer and retains the palette, spacing and seed. Set Count to 1 and duplicate the layer to mix forms in a grove.

In **Branching**, Clear trunk controls where the first limbs emerge. Adjust Lean, Crookedness, Branch droop, Twig levels and Trunk width. Turn off **Canopy** to inspect the skeleton in 3D. Re-enable it to adjust leaf size and density. The layer seed creates a new variation. The generator in [tree.ts](src/world/tree.ts) supplies both the 3D model and the flat painter.

### Working in the studio

- Click the painting title to open **Poppy Meadow**, **Golden Orchard**, **Blue Hour**, your own saved scenes, a blank canvas, or a JSON file. The aspect menu changes the paper dimensions and recomposes the generators.
- Click a painted mark or a layer row to inspect that layer. In the two painted views, drag on the canvas to move the selected layer. Shift-drag pans the view. Wheel to zoom. Press **0** to fit, **F** for focus mode, **V** for move or **H** for pan.
- Click an eye to hide a layer. Option-click on Mac or Alt-click elsewhere to solo it. Click the eye again to leave solo. The other visibility settings are preserved.
- Geometry depth determines visibility in camera mode. Drag rows to set the paint order for the original 2D mode. Double-click a name to rename it. Use the row menu for duplicate, move, solo, reset and remove. Drag the horizontal divider to give the inspector more space.
- Adjust sliders or type values in their boxes. Some numeric settings support values beyond the slider range. Double-click a label to reset it. Switches keep their parameters when off. The chevron only collapses a section.
- **Common parameters** controls opacity, scale, rotation, offset and layer seed. The dice in the transport change the world seed. For a single extra tree, add a Trees layer, set Count to 1, and position it separately.
- **Style** changes brushwork, canvas texture, edge breakup and color. Try **Mosaic** for gilded square marks. The Trees layer also has a **Spiral ornaments** switch. Enable **Local brush** on any layer to override global brushwork just for that layer.
- **Motion** controls wind, cloud drift, bird flight, animal movement and loop timing. Each participating layer has its own motion switch. Space plays or pauses and dragging the timeline pauses on the selected frame. Reduced-motion browser preferences start the scene paused.
- Undo and redo use Command-Z and Shift-Command-Z, or Control on Windows. **Save** keeps a named snapshot in the current browser. A separate draft autosaves. Browser storage is specific to the location and profile, and may be unavailable in embedded viewers.
- **Export → Download PNG** draws the current frame, including solo state, at the chosen resolution. Canvas zoom and pan in the painted views only change your view. **Export scene JSON** stores the complete editable stack, seeds, style and motion settings. It excludes transient selection, solo, playback position, and undo history. Use JSON to transfer a scene or keep an independent backup.

### Development and testing

Use Node 24+ and npm. The browser tests use an installed Chrome in an isolated Playwright context with networking disabled. Set PLAYWRIGHT_CHANNEL=chromium to use an installed Playwright Chromium browser instead.

```sh
npm ci
npm run dev
npm test
npm run build
npm run test:studio
npm run test:views
node test/trees.mjs
npm run studies
```

The build emits the web app and a single-file copy in dist. Run the studies command after building to render the three example PNGs, the studio view, and a portrait phone layout in dist/studies. A new build replaces that folder. Keep personal exports outside dist.

### Adding a layer

1. Define the parameter groups for its kind in [model.ts](src/model.ts). The same data supplies defaults, UI ranges and imported-value bounds. Give an optional group a modifier ID. Read the switch without overwriting the stored controls.
2. Implement a painter in [world](src/world). Use the layer's Brush to emit dabs, lines, curves or polygon fills. A paper unit is 1/1000 of the image height. X grows right, Y grows down. Use b.r for seeded randomness and b.fork(index) for an independent feature stream. Keep per-frame motion out of the generator.
3. Register the painter in [world/index.ts](src/world/index.ts), add its label and its position in [presets.ts](src/presets.ts), and choose a thumbnail crop in [Thumb.tsx](src/editor/Thumb.tsx). One kind can have many independently editable instances.
4. For a new animated behavior or paint effect, bind uniforms in [renderer.ts](src/paint/renderer.ts) and apply them in [shaders.ts](src/paint/shaders.ts). Exclude uniform-only settings from the geometry cache key. Test the seed, toggle and import round trips.

Add placement data in [Layout](src/spatial/layout.ts) and geometry in [models.ts](src/spatial/models.ts) for the camera views. [Projection](src/paint/projection.ts) reads visible color and layer identity from a depth-tested render of the current camera. The layer selects the brush settings. Three jittered grids stamp washes, directional strokes and fine accents in paper coordinates. Color gradients guide strokes along contours. The lattice stays fixed on the paper during camera motion and across export sizes. The finishing pass adds pigment grading, edge displacement and canvas grain. Strokes mode omits the solid base and finishing pass.
