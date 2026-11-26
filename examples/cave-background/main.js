import { CAVE_PRESETS, mountCave } from 'procedural-gems/cave';

const ids = Object.keys(CAVE_PRESETS);
let index = ids.indexOf('amethyst');

// Resolves to null when the browser has no WebGPU. Nothing else on the page depends on it.
const cave = await mountCave('#backdrop', {
  preset: ids[index],
  interactive: false,   // click-through: the page keeps its pointer events
  quality: 'medium',
  glow: 0.3,
  fog: 0.02,
});

const button = document.getElementById('next');
if (!cave) button.hidden = true;
button.addEventListener('click', () => {
  index = (index + 1) % ids.length;
  cave.setPreset(ids[index]);   // the current cave keeps rendering while the next one grows in a worker
});
