import { useState } from 'react';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { GROUP_EMOJIS } from '../constants';

const inputClass = "w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none text-white font-bold";
const cardClass = "bg-slate-800 p-6 rounded-3xl border border-slate-700 shadow-xl space-y-4";

export default function GroupSettings({ group, role, onSave, onDelete, onBack }) {
  const [name, setName] = useState(group.name);
  const [emoji, setEmoji] = useState(group.emoji);
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');

  const emojis = GROUP_EMOJIS.includes(group.emoji) ? GROUP_EMOJIS : [group.emoji, ...GROUP_EMOJIS];
  const infoChanged = name.trim() && (name.trim() !== group.name || emoji !== group.emoji);
  const codeError = code && code.length < 4
    ? "4 caractères minimum"
    : confirm && code !== confirm ? "Les deux codes ne correspondent pas" : '';

  const saveInfo = (e) => {
    e.preventDefault();
    if (infoChanged) onSave({ name: name.trim(), emoji });
  };

  const saveCode = async (e) => {
    e.preventDefault();
    if (code.length < 4 || code !== confirm) return;
    if (await onSave({ newCode: code })) {
      setCode('');
      setConfirm('');
    }
  };

  const remove = () => {
    if (window.confirm(`Supprimer définitivement le groupe « ${group.name} », ses joueurs et tous ses scores ?`)) onDelete();
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right duration-300 max-w-md mx-auto">
      <button onClick={onBack} className="text-cyan-500 text-[10px] font-black flex items-center gap-1 uppercase hover:underline">
        <ChevronLeft size={14} /> Retour
      </button>

      <form onSubmit={saveInfo} className={cardClass}>
        <h2 className="text-xl font-black uppercase tracking-tight">Groupe</h2>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="Nom du groupe" className={inputClass} />
        <div className="flex flex-wrap gap-2">
          {emojis.map(e => (
            <button key={e} type="button" onClick={() => setEmoji(e)} className={`text-xl p-3 rounded-xl transition-all ${emoji === e ? 'bg-cyan-500 scale-110 shadow-lg' : 'bg-slate-900 hover:bg-slate-700'}`}>
              {e}
            </button>
          ))}
        </div>
        <button disabled={!infoChanged} className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black uppercase shadow-lg transition-all tracking-widest">
          Enregistrer
        </button>
      </form>

      <form onSubmit={saveCode} className={cardClass}>
        <h2 className="text-xl font-black uppercase tracking-tight">{group.hasCode ? 'Changer le code' : 'Définir le code'}</h2>
        <input type="password" value={code} onChange={e => setCode(e.target.value)} maxLength={64} placeholder="Nouveau code" autoComplete="new-password" className={inputClass} />
        <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} maxLength={64} placeholder="Confirmer le code" autoComplete="new-password" className={inputClass} />
        {codeError && <p className="text-rose-400 text-xs font-bold px-1">{codeError}</p>}
        <button disabled={code.length < 4 || code !== confirm} className="w-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black uppercase shadow-lg transition-all tracking-widest">
          Changer le code
        </button>
      </form>

      {role === 'admin' && (
        <div className={`${cardClass} border-rose-900`}>
          <h2 className="text-xl font-black uppercase tracking-tight text-rose-400">Zone admin</h2>
          <button onClick={remove} className="w-full flex items-center justify-center gap-2 bg-rose-700 hover:bg-rose-600 p-4 rounded-2xl font-black uppercase shadow-lg transition-all tracking-widest">
            <Trash2 size={18} /> Supprimer le groupe
          </button>
        </div>
      )}
    </div>
  );
}
