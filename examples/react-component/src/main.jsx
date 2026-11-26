import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SPECIES_KEYS } from 'procedural-gems';
import { GemCanvas } from './GemCanvas.jsx';

function App() {
  const [species, setSpecies] = useState('amethyst');
  const [hue, setHue] = useState(0);
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 16 }}>
      <GemCanvas species={species} shape="brilliant" hue={hue} style={{ width: 360, height: 360 }} />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <select value={species} onChange={(e) => setSpecies(e.target.value)} aria-label="Species">
          {SPECIES_KEYS.map((k) => <option key={k}>{k}</option>)}
        </select>
        <label>hue <input type="range" min={-180} max={180} value={hue} onChange={(e) => setHue(Number(e.target.value))} /></label>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
