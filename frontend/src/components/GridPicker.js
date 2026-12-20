import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { FRAME_COUNT } from '../bowling';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Placement des 4 coins de la grille des 10 tours sur la photo de l'écran.
// image : ImageBitmap ou HTMLImageElement. onRead(quad, rows) avec les coins en pixels de l'image.
export default function GridPicker({ image, initialRows, maxRows, onRead, onCancel }) {
  const canvasRef = useRef(null);
  const boxRef = useRef(null);
  const [rows, setRows] = useState(Math.max(1, Math.min(maxRows, initialRows)));
  // Coins en fraction de l'image : haut-gauche, haut-droite, bas-droite, bas-gauche
  const [quad, setQuad] = useState([[0.2, 0.3], [0.8, 0.3], [0.8, 0.65], [0.2, 0.65]]);
  const [drag, setDrag] = useState(null);

  useEffect(() => {
    const c = canvasRef.current;
    const scale = Math.min(1, 1400 / image.width);
    c.width = Math.round(image.width * scale);
    c.height = Math.round(image.height * scale);
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
  }, [image]);

  const toFraction = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };

  const onPointerDown = (i) => (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(i);
  };
  const onPointerMove = (e) => {
    if (drag === null) return;
    const p = toFraction(e);
    setQuad((q) => q.map((c, j) => (j === drag ? p : c)));
  };
  const onPointerUp = () => setDrag(null);

  // Lignes de la grille, pour vérifier l'alignement sur l'écran
  const [tl, tr, br, bl] = quad;
  const lines = [];
  for (let f = 1; f < FRAME_COUNT; f++) {
    const t = f / FRAME_COUNT;
    lines.push([lerp(tl, tr, t), lerp(bl, br, t)]);
  }
  for (let r = 1; r < rows; r++) {
    const t = r / rows;
    lines.push([lerp(tl, bl, t), lerp(tr, br, t)]);
  }
  const pt = ([x, y]) => `${x * 100} ${y * 100}`;

  const read = () => onRead(quad.map(([x, y]) => [x * image.width, y * image.height]), rows);

  return (
    <div className="bg-slate-900 p-3 rounded-2xl border border-slate-700 space-y-3">
      <p className="text-xs text-slate-300 leading-snug">
        Place les 4 poignées aux coins des cases des 10 tours, du 1er joueur au dernier
        (sans les noms ni la colonne des totaux). Les lignes doivent tomber sur les séparations des cases.
      </p>
      <div
        ref={boxRef}
        className="relative w-full select-none touch-none"
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <canvas ref={canvasRef} className="block w-full h-auto rounded-lg" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          <polygon points={quad.map(pt).join(' ')} fill="rgba(34,211,238,0.12)" stroke="#22d3ee" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          {lines.map(([a, b], i) => (
            <line key={i} x1={a[0] * 100} y1={a[1] * 100} x2={b[0] * 100} y2={b[1] * 100} stroke="#22d3ee" strokeOpacity="0.8" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {quad.map(([x, y], i) => (
          <button
            key={i}
            type="button"
            aria-label={['Coin haut gauche', 'Coin haut droit', 'Coin bas droit', 'Coin bas gauche'][i]}
            onPointerDown={onPointerDown(i)}
            className="absolute w-9 h-9 -ml-[18px] -mt-[18px] rounded-full border-2 border-cyan-300 bg-cyan-400/30 touch-none cursor-move"
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          >
            <span className="block w-1.5 h-1.5 mx-auto rounded-full bg-cyan-200" />
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-400 uppercase">Joueurs sur l'écran</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setRows((r) => Math.max(1, r - 1))} className="p-2 rounded-lg bg-slate-800 text-slate-300" aria-label="Un joueur de moins">
            <Minus size={14} />
          </button>
          <span className="w-6 text-center font-black text-white">{rows}</span>
          <button type="button" onClick={() => setRows((r) => Math.min(maxRows, r + 1))} className="p-2 rounded-lg bg-slate-800 text-slate-300" aria-label="Un joueur de plus">
            <Plus size={14} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} className="p-3 rounded-xl bg-slate-800 text-slate-300 font-bold text-sm">Annuler</button>
        <button type="button" onClick={read} className="p-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-sm uppercase">Lire la grille</button>
      </div>
    </div>
  );
}
