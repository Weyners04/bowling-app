import { useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

function validScore(v) {
  const n = parseInt(v, 10);
  return !isNaN(n) && n >= 0 && n <= 300;
}

const MAX_SIDE = 2000;

// Réduit la photo avant l'envoi : une photo de téléphone pèse plusieurs Mo, l'écran reste lisible à 2000 px
function loadResizedImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve({ dataUrl, base64: dataUrl.split(',')[1], mediaType: 'image/jpeg' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire cette image"));
    };
    img.src = url;
  });
}

const inputCls = "w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none focus:ring-2 ring-cyan-500 text-white";

export default function AddScore({ players, onAddScore, onAddScores, onScanScores }) {
  const [pId, setPId] = useState('');
  const [val, setVal] = useState('');
  const [isToday, setIsToday] = useState(true);
  const [mDate, setMDate] = useState(todayStr);
  const [mTime, setMTime] = useState(nowTime);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dateError, setDateError] = useState('');

  // Lecture photo : null = pas de photo, sinon les lignes lues à vérifier
  const [preview, setPreview] = useState(null);
  const [rows, setRows] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const fileInput = useRef(null);

  const resolveDate = () => {
    const finalDate = isToday
      ? new Date().toISOString()
      : new Date(`${mDate}T${mTime}:00`).toISOString();
    if (!isToday && new Date(finalDate) > new Date()) {
      setDateError("La date ne peut pas être dans le futur");
      return null;
    }
    setDateError('');
    return finalDate;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!pId || !validScore(val)) return;
    const finalDate = resolveDate();
    if (!finalDate) return;

    setIsSubmitting(true);
    await onAddScore({ playerId: pId, score: parseInt(val, 10), date: finalDate });
    setVal('');
    setIsSubmitting(false);
  };

  const resetScan = () => {
    setPreview(null);
    setRows(null);
    setScanError('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRows(null);
    setScanError('');
    setIsScanning(true);
    try {
      const { dataUrl, base64, mediaType } = await loadResizedImage(file);
      setPreview(dataUrl);
      const found = await onScanScores(base64, mediaType);
      if (found === null) {
        setScanError("La lecture a échoué, réessaie ou saisis les scores à la main.");
      } else if (found.length === 0) {
        setScanError("Aucun score trouvé sur cette photo. Essaie une photo plus nette et bien cadrée.");
      } else {
        setRows(found.map(r => ({ ...r, score: String(r.score), include: !!r.playerId })));
      }
    } catch (err) {
      setScanError(err.message);
    } finally {
      setIsScanning(false);
    }
  };

  const updateRow = (i, fields) =>
    setRows(rs => rs.map((r, j) => {
      if (j !== i) return r;
      const next = { ...r, ...fields };
      // Choisir un joueur coche la ligne, le retirer la décoche
      if ('playerId' in fields) next.include = !!fields.playerId;
      return next;
    }));

  const selectedRows = (rows || []).filter(r => r.include);
  const rowsValid = selectedRows.length > 0 && selectedRows.every(r => r.playerId && validScore(r.score));

  const submitScan = async () => {
    if (!rowsValid) return;
    const finalDate = resolveDate();
    if (!finalDate) return;

    setIsSubmitting(true);
    const ok = await onAddScores(selectedRows.map(r => ({
      playerId: r.playerId, score: parseInt(r.score, 10), date: finalDate,
    })));
    setIsSubmitting(false);
    if (ok) resetScan();
  };

  const dateControls = (
    <>
      <div
        className="flex items-center gap-3 p-3 bg-slate-900/50 rounded-xl cursor-pointer"
        onClick={() => { setIsToday(!isToday); setDateError(''); }}
      >
        <input type="checkbox" checked={isToday} readOnly className="w-5 h-5 accent-cyan-500 rounded" />
        <label className="text-sm text-slate-400 font-bold uppercase tracking-tighter">Joué à l'instant</label>
      </div>
      {!isToday && (
        <div className="space-y-2 animate-in slide-in-from-top-2 duration-300">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={mDate}
              max={todayStr()}
              onChange={e => { setMDate(e.target.value); setDateError(''); }}
              className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-sm text-white outline-none"
            />
            <input
              type="time"
              value={mTime}
              onChange={e => { setMTime(e.target.value); setDateError(''); }}
              className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-sm text-white outline-none"
            />
          </div>
          {dateError && (
            <p className="text-rose-400 text-xs font-bold px-1">{dateError}</p>
          )}
        </div>
      )}
    </>
  );

  const submitCls = "w-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black text-lg shadow-lg active:scale-95 transition-all mt-4 uppercase tracking-widest";

  // Mode photo : de la sélection de l'image à la validation des scores lus
  if (preview) {
    return (
      <div className="bg-slate-800 p-6 rounded-3xl border border-slate-700 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-300 max-w-md mx-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-cyan-400">Scores de la photo</h2>
          <button onClick={resetScan} className="text-slate-500 hover:text-white" aria-label="Annuler la photo">
            <X size={20} />
          </button>
        </div>
        <img src={preview} alt="Écran des scores" className="w-full max-h-56 object-contain rounded-2xl border border-slate-700 bg-slate-900" />

        {isScanning && (
          <p className="text-center text-slate-400 text-sm font-bold animate-pulse">Lecture des scores...</p>
        )}
        {scanError && (
          <div className="space-y-3">
            <p className="text-rose-400 text-sm font-bold">{scanError}</p>
            <button onClick={() => fileInput.current?.click()} className="w-full p-3 rounded-2xl bg-slate-900 border border-slate-700 font-bold text-cyan-400">
              Reprendre une photo
            </button>
          </div>
        )}

        {rows && (
          <>
            <p className="text-xs text-slate-400">Vérifie chaque ligne avant d'enregistrer : seules les lignes cochées seront ajoutées.</p>
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className={`p-3 rounded-2xl border space-y-2 ${r.include ? 'bg-slate-900 border-cyan-700' : 'bg-slate-900/40 border-slate-700'}`}>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={r.include}
                      onChange={e => updateRow(i, { include: e.target.checked })}
                      className="w-5 h-5 accent-cyan-500 shrink-0"
                      aria-label={`Inclure ${r.screenName}`}
                    />
                    <span className="text-xs text-slate-500 font-bold uppercase truncate">À l'écran : {r.screenName || '?'}</span>
                  </div>
                  <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                    <select
                      value={r.playerId}
                      onChange={e => updateRow(i, { playerId: e.target.value })}
                      className="p-3 bg-slate-800 rounded-xl border border-slate-700 text-white text-sm outline-none appearance-none"
                    >
                      <option value="">Choisir le joueur</option>
                      {players.map(p => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
                    </select>
                    <input
                      type="number"
                      value={r.score}
                      min="0"
                      max="300"
                      onChange={e => updateRow(i, { score: e.target.value })}
                      className={`p-3 bg-slate-800 rounded-xl border text-white font-bold text-center outline-none ${validScore(r.score) ? 'border-slate-700' : 'border-rose-500'}`}
                    />
                  </div>
                </div>
              ))}
            </div>
            {dateControls}
            <button onClick={submitScan} disabled={isSubmitting || !rowsValid} className={submitCls}>
              {isSubmitting ? 'Enregistrement...' : `Enregistrer ${selectedRows.length} score${selectedRows.length > 1 ? 's' : ''}`}
            </button>
          </>
        )}
        <input ref={fileInput} type="file" accept="image/*" onChange={onPhoto} className="hidden" />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="bg-slate-800 p-6 rounded-3xl border border-slate-700 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-300 max-w-md mx-auto">
      <h2 className="text-xl font-black text-cyan-400 mb-2">Nouvelle Partie</h2>
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        className="w-full flex items-center justify-center gap-2 p-4 rounded-2xl border-2 border-dashed border-cyan-700 text-cyan-400 font-bold hover:bg-cyan-950/40 transition-colors"
      >
        <Camera size={20} /> Photo de l'écran des scores
      </button>
      <input ref={fileInput} type="file" accept="image/*" onChange={onPhoto} className="hidden" />
      <div className="flex items-center gap-3 text-[10px] font-black uppercase text-slate-500">
        <div className="flex-1 h-px bg-slate-700" /> ou à la main <div className="flex-1 h-px bg-slate-700" />
      </div>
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
      {dateControls}
      <button disabled={isSubmitting || !pId || !val} className={submitCls}>
        {isSubmitting ? 'Enregistrement...' : 'Enregistrer'}
      </button>
    </form>
  );
}
