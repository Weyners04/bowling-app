import { useState } from 'react';

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

// Date de la partie : « à l'instant » ou une date passée choisie
export function useGameDate() {
  const [isToday, setIsToday] = useState(true);
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState(nowTime);
  const [error, setError] = useState('');

  // Renvoie la date ISO, ou null (avec un message) si elle est dans le futur
  const resolve = () => {
    const iso = isToday ? new Date().toISOString() : new Date(`${date}T${time}:00`).toISOString();
    if (!isToday && new Date(iso) > new Date()) {
      setError("La date ne peut pas être dans le futur");
      return null;
    }
    setError('');
    return iso;
  };

  return { isToday, setIsToday, date, setDate, time, setTime, error, setError, resolve };
}

export function GameDateControls({ state }) {
  const { isToday, setIsToday, date, setDate, time, setTime, error, setError } = state;
  return (
    <>
      <div
        className="flex items-center gap-3 p-3 bg-slate-900/50 rounded-xl cursor-pointer"
        onClick={() => { setIsToday(!isToday); setError(''); }}
      >
        <input type="checkbox" checked={isToday} readOnly className="w-5 h-5 accent-cyan-500 rounded" />
        <label className="text-sm text-slate-400 font-bold uppercase tracking-tighter">Joué à l'instant</label>
      </div>
      {!isToday && (
        <div className="space-y-2 animate-in slide-in-from-top-2 duration-300">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={date}
              max={todayStr()}
              onChange={e => { setDate(e.target.value); setError(''); }}
              className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-sm text-white outline-none"
            />
            <input
              type="time"
              value={time}
              onChange={e => { setTime(e.target.value); setError(''); }}
              className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-sm text-white outline-none"
            />
          </div>
          {error && <p className="text-rose-400 text-xs font-bold px-1">{error}</p>}
        </div>
      )}
    </>
  );
}
