import { useState, useEffect, useCallback } from 'react';
import { Activity, PlusCircle, Users, ChevronLeft, Lock, Unlock, Settings, X } from 'lucide-react';
import Dashboard from './Dashboard';
import PlayerStats from './PlayerStats';
import AddScore from './AddScore';
import Players from './Players';
import TabBtn from './TabBtn';
import UnlockPrompt from './UnlockPrompt';
import GroupSettings from './GroupSettings';
import { request, getStoredCode, storeCode } from '../api';

export default function GroupView({ groupId, onLeave, showToast }) {
  const [group, setGroup] = useState(null);
  const [players, setPlayers] = useState([]);
  const [scores, setScores] = useState([]);
  const [features, setFeatures] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [code, setCode] = useState(() => getStoredCode(groupId));
  const [role, setRole] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [showUnlock, setShowUnlock] = useState(false);

  const canEdit = !!role;
  const base = `/groups/${encodeURIComponent(groupId)}`;

  const fetchData = useCallback(async () => {
    try {
      const data = await request(`${base}/data`);
      setGroup(data.group);
      setPlayers(data.players || []);
      setScores(data.scores || []);
      setFeatures(data.features || {});
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else showToast("Impossible de charger les données");
    } finally {
      setIsLoading(false);
    }
  }, [base, showToast]);

  const lock = useCallback(() => {
    storeCode(groupId, null);
    setCode(null);
    setRole(null);
  }, [groupId]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setSelectedPlayer(null); }, [activeTab]);

  // Un code mémorisé est revérifié à l'ouverture : il a pu changer entre-temps
  useEffect(() => {
    const stored = getStoredCode(groupId);
    if (!stored) return;
    request(`${base}/verify`, { method: 'POST', code: stored })
      .then(data => setRole(data.role))
      .catch(err => { if (err.status === 401) lock(); });
  }, [groupId, base, lock]);

  const unlock = async (candidate) => {
    try {
      const data = await request(`${base}/verify`, { method: 'POST', code: candidate });
      storeCode(groupId, candidate);
      setCode(candidate);
      setRole(data.role);
      setShowUnlock(false);
      showToast(data.role === 'admin' ? "Mode administrateur" : "Modification déverrouillée", 'success');
      return true;
    } catch (err) {
      showToast(err.message || "Code incorrect");
      return false;
    }
  };

  // Toute modification passe par ici : envoie le code, recharge, gère le code devenu invalide
  const write = async (path, options, successMessage) => {
    try {
      await request(path, { ...options, code });
      await fetchData();
      if (successMessage) showToast(successMessage, 'success');
      return true;
    } catch (err) {
      if (err.status === 401) lock();
      showToast(err.message);
      return false;
    }
  };

  const handleAddPlayer = (name, color, emoji) =>
    write(`${base}/players`, { method: 'POST', body: { name, color, emoji } }, "Joueur ajouté");
  const handleAddScore = (newScore) =>
    write(`${base}/scores`, { method: 'POST', body: newScore }, "Score enregistré");
  // Plusieurs scores d'un coup (lecture photo) : un seul rechargement et un seul message à la fin
  const handleAddScores = async (list) => {
    let saved = 0;
    try {
      for (const item of list) {
        await request(`${base}/scores`, { method: 'POST', body: item, code });
        saved += 1;
      }
      showToast(saved > 1 ? `${saved} scores enregistrés` : "Score enregistré", 'success');
      return true;
    } catch (err) {
      if (err.status === 401) lock();
      showToast(saved ? `${saved} enregistré(s), puis : ${err.message}` : err.message);
      return false;
    } finally {
      await fetchData();
    }
  };
  const handleScanScores = async (image, mediaType) => {
    try {
      const data = await request(`${base}/scan-scores`, { method: 'POST', body: { image, mediaType }, code });
      return data.rows || [];
    } catch (err) {
      if (err.status === 401) lock();
      showToast(err.message);
      return null;
    }
  };
  const handleDeleteScore = (id) =>
    write(`${base}/scores/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const handleDeletePlayer = (id) =>
    write(`${base}/players/${encodeURIComponent(id)}`, { method: 'DELETE' });

  const handleSaveSettings = async (fields) => {
    const ok = await write(base, { method: 'PATCH', body: fields }, fields.newCode ? "Code modifié" : "Groupe modifié");
    // Avec le code du groupe, c'est désormais le nouveau code qu'il faut envoyer
    if (ok && fields.newCode && role === 'group') {
      storeCode(groupId, fields.newCode);
      setCode(fields.newCode);
    }
    return ok;
  };

  const handleDeleteGroup = async () => {
    try {
      await request(base, { method: 'DELETE', code });
      storeCode(groupId, null);
      showToast("Groupe supprimé", 'success');
      onLeave();
    } catch (err) {
      showToast(err.message);
    }
  };

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white font-sans">
      Chargement...
    </div>
  );

  if (notFound || !group) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-900 text-white font-sans p-4">
      <p className="text-slate-400">{notFound ? "Ce groupe n'existe pas ou a été supprimé." : "Impossible de charger le groupe."}</p>
      <button onClick={onLeave} className="text-cyan-400 font-bold hover:underline">Voir tous les groupes</button>
    </div>
  );

  const unlockPrompt = <UnlockPrompt hasCode={group.hasCode} onUnlock={unlock} />;

  return (
    <div className="min-h-screen bg-slate-900 text-white p-4 pb-32 font-sans">
      <div className="max-w-xl mx-auto">
        <header className="mb-6 space-y-3">
          <button onClick={onLeave} className="text-cyan-500 text-[10px] font-black flex items-center gap-1 uppercase hover:underline">
            <ChevronLeft size={14} /> Tous les groupes
          </button>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-cyan-400 flex items-center gap-2 min-w-0">
              <span>{group.emoji}</span><span className="truncate">{group.name}</span>
            </h1>
            <div className="flex items-center gap-2 shrink-0">
              {canEdit ? (
                <>
                  <button onClick={() => setActiveTab('settings')} className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white" aria-label="Réglages du groupe">
                    <Settings size={18} />
                  </button>
                  <button onClick={lock} className="flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-900/50 border border-emerald-700 text-emerald-300 text-[10px] font-black uppercase" title="Verrouiller">
                    <Unlock size={14} /> {role === 'admin' ? 'Admin' : 'Édition'}
                  </button>
                </>
              ) : (
                <button onClick={() => setShowUnlock(true)} className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[10px] font-black uppercase">
                  <Lock size={14} /> Modifier
                </button>
              )}
            </div>
          </div>
        </header>
        <main>
          {activeTab === 'dashboard' && (
            selectedPlayer
              ? <PlayerStats player={selectedPlayer} scores={scores} canEdit={canEdit} onBack={() => setSelectedPlayer(null)} onDeleteScore={handleDeleteScore} />
              : <Dashboard players={players} scores={scores} canEdit={canEdit} onSelectPlayer={setSelectedPlayer} onDeleteScore={handleDeleteScore} />
          )}
          {activeTab === 'add-score' && (canEdit ? <AddScore players={players} canScan={!!features.photoScan} onAddScore={handleAddScore} onAddScores={handleAddScores} onScanScores={handleScanScores} /> : unlockPrompt)}
          {activeTab === 'players' && (
            <div className="space-y-6">
              {!canEdit && unlockPrompt}
              <Players players={players} canEdit={canEdit} onAddPlayer={handleAddPlayer} onDeletePlayer={handleDeletePlayer} />
            </div>
          )}
          {activeTab === 'settings' && (canEdit
            ? <GroupSettings group={group} role={role} onSave={handleSaveSettings} onDelete={handleDeleteGroup} onBack={() => setActiveTab('dashboard')} />
            : unlockPrompt)}
        </main>
      </div>
      <nav className="fixed bottom-0 left-0 right-0 bg-slate-800/95 backdrop-blur-md p-4 border-t border-slate-700 z-40">
        <div className="max-w-xl mx-auto flex justify-around">
          <TabBtn active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<Activity />} label="Stats" />
          <TabBtn active={activeTab === 'add-score'} onClick={() => setActiveTab('add-score')} icon={<PlusCircle />} label="Score" />
          <TabBtn active={activeTab === 'players'} onClick={() => setActiveTab('players')} icon={<Users />} label="Joueurs" />
        </div>
      </nav>
      {showUnlock && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowUnlock(false)}>
          <div className="w-full max-w-md relative" onClick={e => e.stopPropagation()}>
            <button onClick={() => setShowUnlock(false)} className="absolute top-4 right-4 z-10 text-slate-500 hover:text-white" aria-label="Fermer">
              <X size={20} />
            </button>
            {unlockPrompt}
          </div>
        </div>
      )}
    </div>
  );
}
