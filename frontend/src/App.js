import { useState, useEffect, useCallback } from 'react';
import GroupList from './components/GroupList';
import GroupView from './components/GroupView';
import Toast from './components/Toast';

// En démo, la page est servie à une adresse fixe : le groupe ouvert est dans le hash (#g-<id>)
const DEMO = process.env.REACT_APP_DEMO === 'true';

function groupIdFromPath() {
  const match = DEMO
    ? window.location.hash.match(/^#g-([A-Za-z0-9]+)/)
    : window.location.pathname.match(/^\/g\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [groupId, setGroupId] = useState(groupIdFromPath);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    const onPopState = () => setGroupId(groupIdFromPath());
    const event = DEMO ? 'hashchange' : 'popstate';
    window.addEventListener(event, onPopState);
    return () => window.removeEventListener(event, onPopState);
  }, []);

  const navigate = useCallback((id) => {
    if (DEMO) window.history.pushState(null, '', id ? `#g-${id}` : window.location.pathname);
    else window.history.pushState(null, '', id ? `/g/${encodeURIComponent(id)}` : '/');
    setGroupId(id);
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      {DEMO && (
        <div className="bg-amber-400 text-slate-950 text-xs font-bold text-center px-3 py-2">
          Démo : données gardées dans ce navigateur. Code du groupe démo : 1234
        </div>
      )}
      {groupId
        ? <GroupView key={groupId} groupId={groupId} onLeave={() => navigate(null)} showToast={showToast} />
        : <GroupList onOpenGroup={navigate} showToast={showToast} />}
      {toast && <Toast message={toast.message} type={toast.type} />}
    </>
  );
}
