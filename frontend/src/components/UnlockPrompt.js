import { useState } from 'react';
import { Lock } from 'lucide-react';

export default function UnlockPrompt({ hasCode, onUnlock }) {
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!code || isSubmitting) return;
    setIsSubmitting(true);
    const ok = await onUnlock(code);
    setIsSubmitting(false);
    if (!ok) setCode('');
  };

  return (
    <form onSubmit={submit} className="bg-slate-800 p-6 rounded-3xl border border-slate-700 shadow-xl space-y-4 max-w-md mx-auto">
      <h2 className="text-lg font-black flex items-center gap-2 uppercase tracking-tight">
        <Lock size={18} className="text-yellow-400" /> Lecture seule
      </h2>
      <p className="text-sm text-slate-400">
        {hasCode
          ? "Entre le code du groupe pour ajouter ou supprimer des joueurs et des scores."
          : "Ce groupe n'a pas encore de code : seul l'administrateur peut le modifier."}
      </p>
      <input
        type="password"
        value={code}
        onChange={e => setCode(e.target.value)}
        placeholder={hasCode ? "Code du groupe" : "Code administrateur"}
        maxLength={64}
        autoComplete="current-password"
        className="w-full p-4 bg-slate-900 rounded-2xl border border-slate-700 outline-none text-white font-bold"
      />
      <button
        disabled={!code || isSubmitting}
        className="w-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed p-4 rounded-2xl font-black uppercase shadow-lg transition-all tracking-widest"
      >
        {isSubmitting ? 'Vérification...' : 'Déverrouiller'}
      </button>
    </form>
  );
}
