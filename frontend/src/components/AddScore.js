import { useState } from 'react';
import ScoreSheet from './ScoreSheet';
import { useGameDate, GameDateControls } from './GameDate';

function validScore(v) {
  const n = parseInt(v, 10);
  return !isNaN(n) && n >= 0 && n <= 300;
}

const inputCls = "w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none focus:ring-2 ring-cyan-500 text-white";

const MODES = [
  { id: 'simple', label: 'Simple' },
  { id: 'sheet', label: 'Tableau' },
];

export default function AddScore({ players, onAddScore, onAddScores, onSavePhotoScan }) {
  const [mode, setMode] = useState('simple');
  const [pId, setPId] = useState('');
  const [val, setVal] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const gameDate = useGameDate();

  const submit = async (e) => {
    e.preventDefault();
    if (!pId || !validScore(val)) return;
    const finalDate = gameDate.resolve();
    if (!finalDate) return;

    setIsSubmitting(true);
    await onAddScore({ playerId: pId, score: parseInt(val, 10), date: finalDate });
    setVal('');
    setIsSubmitting(false);
  };

  const submitCls = "w-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black text-lg shadow-lg active:scale-95 transition-all mt-4 uppercase tracking-widest";

  const header = (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-black text-cyan-400">Nouvelle Partie</h2>
      <div className="flex bg-slate-900 rounded-xl p-1 border border-slate-700">
        {MODES.map(m => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-colors ${
              mode === m.id ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );

  if (mode === 'sheet') {
    return (
      <div className="bg-slate-800 p-4 rounded-3xl border border-slate-700 space-y-4 shadow-2xl animate-in fade-in duration-300">
        {header}
        <ScoreSheet players={players} onAddScores={onAddScores} onSavePhotoScan={onSavePhotoScan} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="bg-slate-800 p-6 rounded-3xl border border-slate-700 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-300 max-w-md mx-auto">
      {header}
      <select
        value={pId}
        onChange={e => setPId(e.target.value)}
        className={`${inputCls} appearance-none`}
      >
        <option value="">Sélectionner un joueur</option>
        {players.map(p => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
      </select>
      <input
        type="number"
        value={val}
        onChange={e => setVal(e.target.value)}
        placeholder="Score (0-300)"
        min="0"
        max="300"
        className={`${inputCls} text-xl font-bold`}
      />
      <GameDateControls state={gameDate} />
      <button disabled={isSubmitting || !pId || !val} className={submitCls}>
        {isSubmitting ? 'Enregistrement...' : 'Enregistrer'}
      </button>
    </form>
  );
}
