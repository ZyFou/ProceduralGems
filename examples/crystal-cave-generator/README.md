# Crystal Cave Generator

Procedural crystal cave rendered with WebGPU.

## Run

Open `index.html` in a browser with WebGPU (current Chrome, Edge or Safari). It is a single self-contained file; the only thing loaded from the network is the Geist font, and the page falls back to a system font offline.

## Edit

The page is assembled from `src/`:

- `math.js` – vectors, matrices, random numbers, noise
- `gen.js` – cave shape, boulders, crystal species and formations (also runs in a worker)
- `shaders.js` – WGSL shaders
- `renderer.js` – WebGPU passes
- `ui.js` – parameters, presets, control panel
- `main.js` – camera, frame loop, screenshot
- `style.css`, `body.html` – layout

Rebuild `index.html` with Node 18 or newer:

    node build.mjs
