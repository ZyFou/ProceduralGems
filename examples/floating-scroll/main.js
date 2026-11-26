import { floatGems } from 'procedural-gems/dom';

// floatGems returns null when WebGL2 is unavailable: the page simply stays as it is.
const field = floatGems({
  zIndex: 0,   // <main> has z-index 1, so text stays above the gems
  gems: [
    {
      // Follow an element. x / y are fractions of its box.
      anchor: '#hero-gem', x: 0.5, y: 0.5, size: 420,
      // Stops are keyframes. Single stones blend face by face between them.
      stops: [
        { species: 'quartz', shape: 'double', seed: 5 },
        { species: 'amethyst', shape: 'brilliant', seed: 7 },
        { species: 'emerald', shape: 'step', seed: 4 },
      ],
      progress: 'page',   // 0 at the top of the document, 1 at the bottom
      scrollSpin: 1,      // one extra turn across the whole scroll
    },
    // Free-floating: x / y are fractions of the viewport. y above 1 starts below the fold.
    // parallax 0 pins a gem to the screen, 1 makes it scroll with the page.
    { species: 'ruby', shape: 'oval', seed: 3, x: 0.93, y: 1.2, size: 84, parallax: 0.5 },
    { species: 'citrine', shape: 'double', seed: 9, x: 0.07, y: 1.9, size: 96, parallax: 0.65 },
    { species: 'diamond', shape: 'brilliant', seed: 1, x: 0.9, y: 2.8, size: 110, parallax: 0.8, environment: 'void' },
  ],
});

// Everything stays adjustable afterwards.
addEventListener('keydown', (e) => {
  if (e.key === 'g') field?.set(0, { glow: 0.5 });
});
