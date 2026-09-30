import { useState, useEffect, useCallback } from 'react';
import { Trophy, Plus, ChevronRight, X } from 'lucide-react';
import { request, storeCode } from '../api';
import { GROUP_EMOJIS } from '../constants';

function NewGroupForm({ onCreated, onCancel, showToast }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(GROUP_EMOJIS[0]);
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const codeError = code && code.length < 4
    ? "4 caractères minimum"
    : confirm && code !== confirm ? "Les deux codes ne correspondent pas" : '';
  const canSubmit = name.trim() && code.length >= 4 && code === confirm && !isSubmitting;

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsSubmitting(true);
    try {
      const { id } = await request('/groups', { method: 'POST', body: { name: name.trim(), emoji, code } });
      storeCode(id, code);
      showToast("Groupe créé", 'success');
      onCreated(id);
    } catch (err) {
      showToast(err.message || "Impossible de créer le groupe");
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-slate-800 p-6 rounded-3xl border border-slate-700 shadow-xl space-y-5 animate-in fade-in zoom-in-95 duration-300">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-black uppercase tracking-tight">Nouveau groupe</h2>
        <button type="button" onClick={onCancel} className="text-slate-500 hover:text-white p-1" aria-label="Annuler">
          <X size={20} />
        </button>
      </div>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Nom du groupe"
        maxLength={40}
        className="w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none text-white font-bold"
      />
      <div>
        <p className="text-[10px] font-black text-slate-500 uppercase mb-3">Emoji</p>
        <div className="flex flex-wrap gap-2">
          {GROUP_EMOJIS.map(e => (
            <button key={e} type="button" onClick={() => setEmoji(e)} className={`text-xl p-3 rounded-xl transition-all ${emoji === e ? 'bg-cyan-500 scale-110 shadow-lg' : 'bg-slate-900 hover:bg-slate-700'}`}>
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] font-black text-slate-500 uppercase">Code de modification</p>
        <p className="text-xs text-slate-500">Tout le monde pourra consulter le groupe. Ce code sera demandé pour ajouter ou supprimer des joueurs et des scores.</p>
        <input
          type="password"
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="Code (4 caractères min.)"
          maxLength={64}
          autoComplete="new-password"
          className="w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none text-white font-bold"
        />
        <input
          type="password"
          value={confirm}
          onChange={e => setConfirm(e.target.value)}
          placeholder="Confirmer le code"
          maxLength={64}
          autoComplete="new-password"
          className="w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none text-white font-bold"
        />
        {codeError && <p className="text-rose-400 text-xs font-bold px-1">{codeError}</p>}
      </div>
      <button
        disabled={!canSubmit}
        className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black uppercase shadow-lg transition-all tracking-widest"
      >
        {isSubmitting ? 'Création...' : 'Créer le groupe'}
      </button>
    </form>
  );
}

export default function GroupList({ onOpenGroup, showToast }) {
  const [groups, setGroups] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  const fetchGroups = useCallback(async () => {
    try {
      setGroups(await request('/groups'));
    } catch {
      showToast("Impossible de charger les groupes");
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => { fetchGroups(); }, [fetchGroups]);

  return (
    <div className="min-h-screen bg-slate-900 text-white p-4 pb-16 font-sans">
      <div className="max-w-xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-cyan-400 flex items-center gap-2">
            <Trophy className="text-yellow-400" /> StrikeTracker
          </h1>
          {!isCreating && (
            <button
              onClick={() => setIsCreating(true)}
              className="flex items-center gap-1 bg-cyan-600 hover:bg-cyan-500 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider shadow-lg transition-all"
            >
              <Plus size={16} /> Groupe
            </button>
          )}
        </header>

        {isCreating && (
          <NewGroupForm onCreated={onOpenGroup} onCancel={() => setIsCreating(false)} showToast={showToast} />
        )}

        <h2 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Groupes</h2>
        {isLoading ? (
          <p className="text-slate-500 text-sm">Chargement...</p>
        ) : groups.length === 0 ? (
          <p className="text-slate-500 text-sm">Aucun groupe pour l'instant. Crée le premier !</p>
        ) : (
          <div className="grid gap-3">
            {groups.map(g => (
              <button
                key={g.id}
                onClick={() => onOpenGroup(g.id)}
                className="bg-slate-800 p-4 rounded-2xl border border-slate-700 flex justify-between items-center text-left hover:bg-slate-700/50 transition-all active:scale-95 shadow-md"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl bg-slate-900 p-2 rounded-lg">{g.emoji}</span>
                  <div className="min-w-0">
                    <h3 className="font-bold truncate">{g.name}</h3>
                    <p className="text-[10px] text-slate-500 uppercase">
                      {g.playerCount} joueur{g.playerCount > 1 ? 's' : ''} · {g.scoreCount} partie{g.scoreCount > 1 ? 's' : ''}
                      {g.lastPlayed && ` · ${new Date(g.lastPlayed).toLocaleDateString('fr-FR')}`}
                    </p>
                  </div>
                </div>
                <ChevronRight className="text-slate-600 shrink-0" size={20} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
