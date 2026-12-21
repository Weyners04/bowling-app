import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { FRAME_COUNT } from '../bowling';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Placement des 4 coins de la grille des 10 tours sur la photo de l'écran.
// image : ImageBitmap ou HTMLImageElement. onRead(quad, rows) avec les coins en pixels de l'image.
export default function GridPicker({ image, initialRows, maxRows, onRead, onCancel }) {
  const canvasRef = useRef(null);
  const boxRef = useRef(null);
  const areaRef = useRef(null);
  const loupeRef = useRef(null);
  const [size, setSize] = useState(null);
  const [rows, setRows] = useState(Math.max(1, Math.min(maxRows, initialRows)));
  // Coins en fraction de l'image : haut-gauche, haut-droite, bas-droite, bas-gauche
  const [quad, setQuad] = useState([[0.2, 0.3], [0.8, 0.3], [0.8, 0.65], [0.2, 0.65]]);
  const [drag, setDrag] = useState(null);
  // Zoom et déplacement de la photo : z = facteur, x/y = décalage en px
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const quadBeforeDrag = useRef(null);

  useEffect(() => {
    const c = canvasRef.current;
    const scale = Math.min(1, 3000 / image.width);
    c.width = Math.round(image.width * scale);
    c.height = Math.round(image.height * scale);
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
  }, [image]);

  // Plein écran : bloque le défilement de la page derrière
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Image la plus grande possible dans la zone disponible, proportions gardées
  useEffect(() => {
    const area = areaRef.current;
    const fit = () => {
      const s = Math.min(area.clientWidth / image.width, area.clientHeight / image.height);
      setSize({ w: Math.floor(image.width * s), h: Math.floor(image.height * s) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(area);
    return () => ro.disconnect();
  }, [image]);

  // Loupe autour du coin déplacé, le doigt le cache
  useEffect(() => {
    const l = loupeRef.current;
    if (drag === null || !l) return;
    const src = canvasRef.current;
    const [x, y] = quad[drag];
    const d = l.width;
    // Grossit 2 fois par rapport à l'affichage (cercle de 112 px à l'écran)
    const span = (112 / 2) * (src.width / (boxRef.current.clientWidth * view.z));
    const ctx = l.getContext('2d');
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, d, d);
    ctx.drawImage(src, x * src.width - span / 2, y * src.height - span / 2, span, span, 0, 0, d, d);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(d / 2, 0); ctx.lineTo(d / 2, d);
    ctx.moveTo(0, d / 2); ctx.lineTo(d, d / 2);
    ctx.stroke();
  }, [drag, quad, view.z]);

  const toFraction = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };

  const onPointerDown = (i) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (size) pointers.current.set(e.pointerId, local(e));
    quadBeforeDrag.current = quad;
    setDrag(i);
  };

  // Garde la photo zoomée sur sa zone d'origine
  const clampView = (z, x, y) => {
    if (!size || z <= 1) return { z: 1, x: 0, y: 0 };
    return {
      z,
      x: Math.min(0, Math.max(size.w * (1 - z), x)),
      y: Math.min(0, Math.max(size.h * (1 - z), y)),
    };
  };
  // Position du pointeur dans le repère de la photo non zoomée
  const local = (e) => {
    const r = areaRef.current.getBoundingClientRect();
    return [e.clientX - r.left - (r.width - size.w) / 2, e.clientY - r.top - (r.height - size.h) / 2];
  };
  const startGesture = () => {
    const pts = [...pointers.current.values()];
    gesture.current = { view, pts };
  };
  const onAreaPointerDown = (e) => {
    if (!size) return;
    areaRef.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    // Deuxième doigt pendant qu'un coin bouge : c'est un zoom, le coin reprend sa place
    if (drag !== null) {
      setQuad(quadBeforeDrag.current);
      setDrag(null);
    }
    startGesture();
  };
  const onPointerMove = (e) => {
    if (drag !== null) {
      if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, local(e));
      const p = toFraction(e);
      setQuad((q) => q.map((c, j) => (j === drag ? p : c)));
      return;
    }
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const now = [...pointers.current.values()];
    const { view: v0, pts } = gesture.current;
    if (now.length === 1 && pts.length === 1) {
      setView(clampView(v0.z, v0.x + now[0][0] - pts[0][0], v0.y + now[0][1] - pts[0][1]));
    } else if (now.length >= 2 && pts.length >= 2) {
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const c0 = mid(pts[0], pts[1]);
      const c = mid(now[0], now[1]);
      const z = Math.min(5, Math.max(1, v0.z * dist(now[0], now[1]) / dist(pts[0], pts[1])));
      const u = [(c0[0] - v0.x) / v0.z, (c0[1] - v0.y) / v0.z];
      setView(clampView(z, c[0] - z * u[0], c[1] - z * u[1]));
    }
  };
  const onPointerUp = (e) => {
    setDrag(null);
    pointers.current.delete(e.pointerId);
    startGesture();
  };
  // Molette (ordinateur) : zoom autour du curseur
  const onWheel = (e) => {
    if (!size) return;
    const c = local(e);
    setView((v) => {
      const z = Math.min(5, Math.max(1, v.z * Math.exp(-e.deltaY / 400)));
      const u = [(c[0] - v.x) / v.z, (c[1] - v.y) / v.z];
      return clampView(z, c[0] - z * u[0], c[1] - z * u[1]);
    });
  };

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

  // Loupe du côté opposé au coin déplacé, tel qu'il apparaît à l'écran
  const loupeLeft = drag !== null && size && quad[drag][0] * size.w * view.z + view.x > size.w / 2;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col p-3 gap-3" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))', paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
      <p className="text-xs text-slate-300 leading-snug">
        Place les 4 poignées aux coins des cases des 10 tours, du 1er joueur au dernier
        (sans les noms ni la colonne des totaux). Les lignes doivent tomber sur les séparations des cases.
        <span className="text-slate-500"> Écarte deux doigts pour zoomer.</span>
      </p>
      <div
        ref={areaRef}
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden touch-none select-none"
        onPointerDown={onAreaPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <div
          ref={boxRef}
          className="relative shrink-0"
          style={size
            ? { width: size.w, height: size.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: '0 0' }
            : { visibility: 'hidden' }}
        >
          <canvas ref={canvasRef} className="block w-full h-full rounded-lg" />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            <polygon points={quad.map(pt).join(' ')} fill="rgba(34,211,238,0.12)" stroke="#22d3ee" strokeWidth={1.5 / view.z} vectorEffect="non-scaling-stroke" />
            {lines.map(([a, b], i) => (
              <line key={i} x1={a[0] * 100} y1={a[1] * 100} x2={b[0] * 100} y2={b[1] * 100} stroke="#22d3ee" strokeOpacity="0.8" strokeWidth={1 / view.z} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {quad.map(([x, y], i) => (
            <button
              key={i}
              type="button"
              aria-label={['Coin haut gauche', 'Coin haut droit', 'Coin bas droit', 'Coin bas gauche'][i]}
              onPointerDown={onPointerDown(i)}
              className="absolute w-9 h-9 -ml-[18px] -mt-[18px] rounded-full border-2 border-cyan-300 bg-cyan-400/30 touch-none cursor-move"
              style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: `scale(${1 / view.z})` }}
            >
              <span className="block w-1.5 h-1.5 mx-auto rounded-full bg-cyan-200" />
            </button>
          ))}
        </div>
        {drag !== null && (
          <canvas
            ref={loupeRef}
            width={240}
            height={240}
            className={`absolute top-0 ${loupeLeft ? 'left-0' : 'right-0'} w-28 h-28 rounded-full border-2 border-cyan-300 shadow-xl pointer-events-none`}
          />
        )}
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
