import { FRAME_COUNT, frameTotals, rollSymbol } from '../bowling';

const hasSplit = (splits, f, r) => (splits || []).some(([sf, sr]) => sf === f && sr === r);

// Feuille de score en lecture seule d'une partie saisie au tableau
export default function GameSheet({ frames, splits }) {
  const totals = frameTotals(frames);
  return (
    <div className="overflow-x-auto">
      <div className="flex gap-px w-max">
        {frames.map((frame, f) => (
          <div key={f} className="border border-slate-600 bg-slate-900 rounded-md overflow-hidden">
            <div className="text-[8px] text-slate-500 font-black text-center border-b border-slate-700">{f + 1}</div>
            <div className="flex justify-end">
              {Array.from({ length: f === FRAME_COUNT - 1 ? 3 : 2 }, (_, r) => {
                const sym = rollSymbol(frame, r);
                return (
                  <span
                    key={r}
                    className={`w-5 h-5 flex items-center justify-center text-[11px] font-black border-l border-b border-slate-700 first:border-l-0 ${
                      sym === 'X' ? 'text-amber-300' : 'text-slate-200'
                    }`}
                  >
                    {hasSplit(splits, f, r) ? (
                      <span className="inline-flex w-4 h-4 items-center justify-center rounded-full ring-1 ring-rose-400 text-rose-300">{sym}</span>
                    ) : sym}
                  </span>
                );
              })}
            </div>
            <div className="h-5 text-center text-[11px] font-bold text-slate-300 leading-5">{totals[f] ?? ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
