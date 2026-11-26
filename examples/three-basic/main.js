import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Gem, SPECIES_KEYS } from 'procedural-gems';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;   // gems output HDR; let three tone-map them

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
camera.position.set(0, 1.1, 4.2);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

// A Gem is a THREE.Mesh: position, rotate and scale it like any other object.
const hero = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7, size: 1.4 });
hero.rotation.x = 0.35;
scene.add(hero);

// Each gem has its own geometry and material, but they all compile to one shader program.
const ring = ['emerald', 'ruby', 'sapphire', 'citrine', 'diamond', 'tourmaline'].map((species, i, all) => {
  const gem = new Gem({ species, shape: i % 2 ? 'double' : 'crystal', seed: i + 1, size: 0.7 });
  const a = (i / all.length) * Math.PI * 2;
  gem.position.set(Math.cos(a) * 1.9, -0.2, Math.sin(a) * 1.9);
  scene.add(gem);
  return gem;
});

let index = SPECIES_KEYS.indexOf('amethyst');
addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    index = (index + 1) % SPECIES_KEYS.length;
    hero.set({ species: SPECIES_KEYS[index] });          // regrows the mesh (about a millisecond)
  } else if (e.key === 'r') {
    hero.set({ seed: 1 + Math.floor(Math.random() * 9999) });
  }
});

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta(), t = clock.elapsedTime;
  hero.rotation.y += dt * 0.3;
  ring.forEach((gem, i) => { gem.rotation.y = t * 0.4 + i; });
  // Turning the lighting rig is nearly free and makes still gems scintillate.
  for (const gem of [hero, ...ring]) gem.material.envRotation = t * 0.15;
  controls.update();
  renderer.render(scene, camera);
});
