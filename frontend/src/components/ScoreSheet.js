import { useRef, useState } from 'react';
import { Plus, X, Delete, Camera, Image as ImageIcon, AlertTriangle } from 'lucide-react';
import {
  FRAME_COUNT, emptyGame, pinsStanding, rollsNeeded, isFrameComplete, isGameComplete,
  frameTotals, rollSymbol, gameStats, isSplitPossible, isFreshRack,
} from '../bowling';
import { useGameDate, GameDateControls } from './GameDate';
import GridPicker from './GridPicker';

let nextKey = 1;
const newRow = (playerId = '') => ({ key: nextKey++, playerId, frames: emptyGame(), splits: [] });

// Un tour corrigé à la main n'est plus à vérifier
const reviewed = (scan, f) => (scan ? { ...scan, doubtful: scan.doubtful.filter(d => d !== f) } : scan);

const hasSplit = (splits, f, r) => splits.some(([sf, sr]) => sf === f && sr === r);

// Après une modification des lancers, on oublie les splits devenus impossibles
const cleanSplits = (splits, frames) => splits.filter(([f, r]) => isSplitPossible(frames[f], r));

const LAST = FRAME_COUNT - 1;

// Une case est saisissable si les lancers précédents de la frame le sont et qu'elle est utile
function isEnterable(frame, f, r) {
  return r <= frame.length && r < rollsNeeded(frame, f);
}

// Place la valeur au lancer r et garde les lancers suivants de la frame s'ils restent possibles
function setRoll(frame, f, r, value) {
  const next = [...frame.slice(0, r), value];
  for (let k = r + 1; k < frame.length; k++) {
    if (next.length >= rollsNeeded(next, f)) break;
    if (frame[k] > pinsStanding(next)) break;
    next.push(frame[k]);
  }
  return next;
}

// Première case vide de la ligne à partir de la frame f
function nextEmptySlot(frames, f) {
  for (let g = f; g < FRAME_COUNT; g++) {
    if (!isFrameComplete(frames[g], g)) return { f: g, r: frames[g].length };
  }
  return null;
}

// Garder les photos lues (archive pour améliorer la lecture) : oui par défaut, réglable sur l'appareil
const KEEP_PHOTOS = 'striketracker:keep-photos';
const readKeepPhotos = () => {
  try { return localStorage.getItem(KEEP_PHOTOS) !== 'no'; } catch { return true; }
};

export default function ScoreSheet({ players, onAddScores, onSavePhotoScan }) {
  const [rows, setRows] = useState(() => [newRow()]);
  // Case sélectionnée : { row, f, r }
  const [sel, setSelState] = useState({ row: 0, f: 0, r: 0 });
  // Bouton Split enclenché : le lancer sélectionné laisse (ou a laissé) un split
  const [splitOn, setSplitOn] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Lecture photo gratuite (Tesseract) : { label, progress } pendant la lecture
  const [scan, setScan] = useState(null);
  const [scanError, setScanError] = useState('');
  const cameraInput = useRef(null);
  const galleryInput = useRef(null);
  const gameDate = useGameDate();

  // Photo choisie, en attente du placement de la grille
  const [picking, setPicking] = useState(null);

  const choosePhoto = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    try {
      const { loadImage } = await import('../ocr');
      setPicking(await loadImage(file));
    } catch {
      setScanError("Impossible d'ouvrir cette photo.");
    }
  };

  // Dernière lecture photo : de quoi l'archiver avec le tableau final à l'enregistrement
  const [capture, setCapture] = useState(null);
  const [keepPhotos, setKeepPhotos] = useState(readKeepPhotos);
  const toggleKeepPhotos = (on) => {
    setKeepPhotos(on);
    try { localStorage.setItem(KEEP_PHOTOS, on ? 'yes' : 'no'); } catch { /* réglage gardé le temps de la session */ }
  };

  const readGrid = async (quad, count) => {
    const image = picking;
    setPicking(null);
    setScan({ label: 'Chargement', progress: 0 });
    try {
      const { readScoreGrid } = await import('../ocr');
      const result = await readScoreGrid(image, quad, count, (label, progress) => setScan({ label, progress }));
      const read = result.players.map((p, i) => ({
        ...newRow(rows[i] ? rows[i].playerId : ''),
        frames: p.frames || emptyGame(),
        splits: p.frames ? p.splits : [],
        scan: { line: i, confident: p.confident, readScore: p.readScore, doubtful: p.frames ? p.doubtful : [] },
      }));
      setRows(read);
      setCapture({ image, quad, rows: count, result });
      select(null, read);
    } catch (err) {
      setScanError(err.message || 'Lecture impossible.');
    } finally {
      setScan(null);
    }
  };

  const select = (next, rowsNow = rows) => {
    setSelState(next);
    setSplitOn(!!next && !!rowsNow[next.row] && hasSplit(rowsNow[next.row].splits, next.f, next.r));
  };

  const updateRow = (i, fields) => setRows(rs => rs.map((row, j) => (j === i ? { ...row, ...fields } : row)));

  const addRow = () => {
    const used = new Set(rows.map(r => r.playerId));
    const free = players.find(p => !used.has(p.id));
    setRows(rs => [...rs, newRow(free ? free.id : '')]);
    select({ row: rows.length, f: 0, r: 0 }, [...rows, newRow()]);
  };

  const removeRow = (i) => {
    setRows(rs => rs.filter((_, j) => j !== i));
    select(null);
  };

  const enter = (value) => {
    if (!sel) return;
    const { row, f, r } = sel;
    const frames = rows[row].frames.map((fr, g) => (g === f ? setRoll(fr, f, r, value) : fr));
    let splits = cleanSplits(rows[row].splits, frames).filter(([sf, sr]) => !(sf === f && sr === r));
    if (splitOn && isSplitPossible(frames[f], r)) splits = [...splits, [f, r]];
    const rowsNow = rows.map((rw, j) => (j === row ? { ...rw, frames, splits, scan: reviewed(rw.scan, f) } : rw));
    setRows(rowsNow);
    // On avance dans la frame, sinon à la première case vide suivante de ce joueur
    if (r + 1 < rollsNeeded(frames[f], f)) select({ row, f, r: r + 1 }, rowsNow);
    else {
      const next = nextEmptySlot(frames, f + 1);
      select(next ? { row, ...next } : null, rowsNow);
    }
  };

  // Effacer, comme sur un clavier : une case remplie est vidée ; une case vide renvoie à la
  // case précédente du joueur, qui est vidée à son tour.
  const clearSelected = () => {
    if (!sel) return;
    const { row } = sel;
    let { f, r } = sel;
    const current = rows[row].frames;
    if (r >= current[f].length) {
      if (r > 0) r -= 1;
      else if (f > 0) {
        f -= 1;
        r = Math.max(0, current[f].length - 1);
      } else return;
    }
    const frames = current.map((fr, g) => (g === f ? fr.slice(0, r) : fr));
    const rowsNow = rows.map((rw, j) => (j === row
      ? { ...rw, frames, splits: cleanSplits(rw.splits, frames), scan: reviewed(rw.scan, f) }
      : rw));
    setRows(rowsNow);
    select({ row, f, r }, rowsNow);
  };

  // Sur une case déjà remplie, le bouton marque ou retire le split ; sur une case vide, il vaut pour le prochain chiffre
  const toggleSplit = () => {
    if (!sel) return;
    const { row, f, r } = sel;
    const { frames, splits } = rows[row];
    const on = !splitOn;
    setSplitOn(on);
    if (isSplitPossible(frames[f], r)) {
      const others = splits.filter(([sf, sr]) => !(sf === f && sr === r));
      updateRow(row, { splits: on ? [...others, [f, r]] : others });
    }
  };

  // Touches proposées pour la case sélectionnée
  let keys = [];
  if (sel && rows[sel.row]) {
    const frame = rows[sel.row].frames[sel.f];
    const standing = pinsStanding(frame.slice(0, sel.r));
    keys = Array.from({ length: standing }, (_, n) => ({ label: n === 0 ? '-' : String(n), value: n }));
    keys.push(isFreshRack(frame, sel.r) ? { label: 'X', value: 10 } : { label: '/', value: standing });
  }
  // Un split n'est possible que sur un lancer fait face aux 10 quilles
  const canSplit = !!sel && !!rows[sel.row] && isFreshRack(rows[sel.row].frames[sel.f], sel.r);

  const usedIds = rows.map(r => r.playerId);
  const complete = rows.filter(r => isGameComplete(r.frames));
  const ready = rows.length > 0 && rows.every(r => r.playerId && isGameComplete(r.frames))
    && new Set(usedIds).size === usedIds.length;

  let hint = '';
  if (rows.some(r => !r.playerId)) hint = "Choisis le joueur de chaque ligne.";
  else if (new Set(usedIds).size !== usedIds.length) hint = "Un joueur apparaît sur deux lignes.";
  else if (complete.length < rows.length) hint = "Termine les 10 tours de chaque joueur.";

  // Envoie la photo, l'écran recadré, le tableau proposé et le tableau final (sans bloquer la saisie)
  const archivePhoto = async (cap, finalRows) => {
    try {
      const { originalJpeg } = await import('../ocr');
      await onSavePhotoScan({
        original: originalJpeg(cap.image),
        grid: cap.result.grid,
        width: cap.image.width,
        height: cap.image.height,
        quad: cap.quad,
        refinedQuad: cap.result.refinedQuad,
        rows: cap.rows,
        proposed: cap.result.players.map(p => ({
          frames: p.frames, splits: p.splits || [], doubtful: p.doubtful || [], confident: p.confident,
          readScore: p.readScore, totals: p.totals, observations: p.observations,
        })),
        final: finalRows.map(r => ({ line: r.scan ? r.scan.line : null, playerId: r.playerId, frames: r.frames, splits: r.splits })),
      });
    } catch {
      // L'archive est un plus : la partie est déjà enregistrée
    }
  };

  const submit = async () => {
    if (!ready) return;
    const date = gameDate.resolve();
    if (!date) return;
    setIsSubmitting(true);
    const ok = await onAddScores(rows.map(r => ({ playerId: r.playerId, frames: r.frames, splits: r.splits, date })));
    setIsSubmitting(false);
    if (ok && capture && keepPhotos && onSavePhotoScan) archivePhoto(capture, rows);
    if (ok) {
      setCapture(null);
      // On garde les mêmes joueurs pour la partie suivante
      setRows(rs => rs.map(r => newRow(r.playerId)));
      select({ row: 0, f: 0, r: 0 }, []);
    }
  };

  return (
    <div className="space-y-4">
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={choosePhoto} className="hidden" />
      <input ref={galleryInput} type="file" accept="image/*" onChange={choosePhoto} className="hidden" />
      {picking ? (
        <GridPicker
          image={picking}
          initialRows={rows.length > 1 ? rows.length : Math.min(players.length, 4)}
          maxRows={8}
          onRead={readGrid}
          onCancel={() => setPicking(null)}
        />
      ) : scan ? (
        <div className="bg-slate-900 p-3 rounded-2xl border border-slate-700 space-y-2">
          <p className="text-xs font-bold text-slate-300">{scan.label}…</p>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-cyan-500 transition-all" style={{ width: `${Math.round(scan.progress * 100)}%` }} />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-slate-400 text-center">Remplir depuis une photo de l'écran</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => cameraInput.current && cameraInput.current.click()} className="flex-1 flex items-center justify-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-sm font-bold hover:text-white">
              <Camera size={16} /> Caméra
            </button>
            <button type="button" onClick={() => galleryInput.current && galleryInput.current.click()} className="flex-1 flex items-center justify-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-sm font-bold hover:text-white">
              <ImageIcon size={16} /> Galerie
            </button>
          </div>
        </div>
      )}
      {scanError && <p className="text-xs text-rose-400 text-center">{scanError}</p>}
      {rows.some(r => r.scan) && !scan && (
        <p className="text-[11px] text-slate-500 text-center">
          Lecture automatique : vérifie chaque ligne avant d'enregistrer, tu peux corriger n'importe quelle case.
        </p>
      )}
      {capture && !scan && onSavePhotoScan && (
        <label className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <input type="checkbox" checked={keepPhotos} onChange={e => toggleKeepPhotos(e.target.checked)} className="w-4 h-4 accent-cyan-500" />
          Garder la photo et la lecture pour améliorer la reconnaissance
        </label>
      )}
      <div className="overflow-x-auto pb-1">
        <table className="border-collapse text-white">
          <thead>
            <tr className="text-[9px] font-black text-slate-500 uppercase">
              <th className="sticky left-0 z-10 bg-slate-800 text-left px-1 py-1">Joueur</th>
              {Array.from({ length: FRAME_COUNT }, (_, f) => (
                <th key={f} className="px-0.5 py-1 text-center">{f + 1}</th>
              ))}
              <th className="px-1 py-1 text-center">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const totals = frameTotals(row.frames);
              const done = isGameComplete(row.frames);
              return (
                <tr key={row.key} className="align-top">
                  <td className="sticky left-0 z-10 bg-slate-800 pr-1 py-1">
                    <div className="flex items-center gap-1 w-28">
                      <button onClick={() => removeRow(i)} className="text-slate-600 hover:text-rose-400 shrink-0" aria-label="Retirer la ligne">
                        <X size={14} />
                      </button>
                      <select
                        value={row.playerId}
                        onChange={e => updateRow(i, { playerId: e.target.value })}
                        className="w-full min-w-0 p-1.5 bg-slate-900 rounded-lg border border-slate-700 text-xs text-white outline-none appearance-none"
                      >
                        <option value="">Joueur…</option>
                        {players.map(p => (
                          <option key={p.id} value={p.id} disabled={p.id !== row.playerId && usedIds.includes(p.id)}>
                            {p.emoji} {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {row.scan && (row.scan.doubtful.length > 0 || !row.scan.confident || (row.scan.readScore != null && row.scan.readScore !== totals[LAST])) && (
                      <p className="w-28 mt-0.5 text-[9px] font-bold text-amber-400 leading-tight truncate" title="Lecture photo à vérifier">
                        <AlertTriangle size={9} className="inline -mt-0.5" /> À vérifier
                        {row.scan.readScore != null && row.scan.readScore !== totals[LAST] ? ` · écran ${row.scan.readScore}` : ''}
                      </p>
                    )}
                  </td>
                  {row.frames.map((frame, f) => {
                    const boxes = f === LAST ? 3 : 2;
                    return (
                      <td key={f} className="px-px py-1">
                        <div className={`border bg-slate-900 rounded-md overflow-hidden ${row.scan && row.scan.doubtful.includes(f) ? 'border-amber-400' : 'border-slate-600'}`}>
                          <div className="flex justify-end">
                            {Array.from({ length: boxes }, (_, r) => {
                              const isSel = sel && sel.row === i && sel.f === f && sel.r === r;
                              const can = isEnterable(frame, f, r);
                              return (
                                <button
                                  key={r}
                                  disabled={!can}
                                  onClick={() => select({ row: i, f, r })}
                                  className={`w-5 h-6 text-xs font-black border-l border-b border-slate-600 first:border-l-0 ${
                                    isSel ? 'bg-cyan-500 text-slate-950' : can ? 'hover:bg-slate-700' : 'text-slate-400'
                                  } ${rollSymbol(frame, r) === 'X' ? 'text-amber-300' : ''}`}
                                >
                                  {hasSplit(row.splits, f, r) ? (
                                    <span className={`inline-flex w-4 h-4 items-center justify-center rounded-full ring-1 ${isSel ? 'ring-slate-950' : 'ring-rose-400 text-rose-300'}`}>
                                      {rollSymbol(frame, r)}
                                    </span>
                                  ) : rollSymbol(frame, r)}
                                </button>
                              );
                            })}
                          </div>
                          <div className="h-5 text-center text-[11px] font-bold text-slate-300 leading-5">
                            {totals[f] ?? ''}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                  <td className="pl-1 py-1">
                    <div className={`w-11 h-[46px] rounded-md flex items-center justify-center font-black ${done ? 'bg-cyan-900/60 text-cyan-300' : 'bg-slate-900 text-slate-600'}`}>
                      {totals[LAST] ?? '–'}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <button
        onClick={addRow}
        disabled={rows.length >= players.length}
        className="w-full flex items-center justify-center gap-2 p-2.5 rounded-xl border border-dashed border-slate-600 text-slate-400 text-sm font-bold hover:text-white disabled:opacity-40"
      >
        <Plus size={16} /> Ajouter un joueur
      </button>

      {sel && keys.length > 0 && (
        <div className="bg-slate-900 p-3 rounded-2xl border border-slate-700 space-y-2">
          <p className="text-[10px] font-black uppercase text-slate-500">
            {players.find(p => p.id === rows[sel.row]?.playerId)?.name || `Ligne ${sel.row + 1}`} · tour {sel.f + 1} · lancer {sel.r + 1}
          </p>
          <div className="grid grid-cols-6 gap-1.5">
            {keys.map(k => (
              <button
                key={k.label}
                onClick={() => enter(k.value)}
                className={`p-2.5 rounded-xl font-black text-lg active:scale-95 transition-all ${
                  k.label === 'X' || k.label === '/' ? 'bg-cyan-600 hover:bg-cyan-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                {k.label}
              </button>
            ))}
            <button onClick={clearSelected} className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-900 text-slate-400 flex items-center justify-center" aria-label="Effacer">
              <Delete size={18} />
            </button>
            {canSplit && (
              <button
                onClick={toggleSplit}
                aria-pressed={splitOn}
                className={`col-span-2 p-2.5 rounded-xl font-black text-sm uppercase active:scale-95 transition-all ${
                  splitOn ? 'bg-rose-500 text-white' : 'bg-slate-800 text-rose-300 hover:bg-slate-700'
                }`}
              >
                Split
              </button>
            )}
          </div>
        </div>
      )}

      {complete.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {complete.map(r => {
            const st = gameStats(r.frames, r.splits);
            const p = players.find(pl => pl.id === r.playerId);
            return (
              <span key={r.key} className="text-[10px] font-bold text-slate-400 bg-slate-900 px-2 py-1 rounded-lg">
                {p ? p.name : '?'} : {st.strikes} strike{st.strikes > 1 ? 's' : ''} · {st.spares} spare{st.spares > 1 ? 's' : ''}
                {st.bestStreak > 1 ? ` · série de ${st.bestStreak}` : ''}
                {st.splits > 0 ? ` · ${st.splitsConverted}/${st.splits} split${st.splits > 1 ? 's' : ''} converti${st.splitsConverted > 1 ? 's' : ''}` : ''}
              </span>
            );
          })}
        </div>
      )}

      <GameDateControls state={gameDate} />
      {hint && <p className="text-xs text-slate-500 text-center">{hint}</p>}
      <button
        onClick={submit}
        disabled={isSubmitting || !ready}
        className="w-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black text-lg shadow-lg active:scale-95 transition-all uppercase tracking-widest"
      >
        {isSubmitting ? 'Enregistrement...' : `Enregistrer ${rows.length > 1 ? `${rows.length} parties` : 'la partie'}`}
      </button>
    </div>
  );
}
