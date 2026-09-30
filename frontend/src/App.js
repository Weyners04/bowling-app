import { useState, useEffect, useCallback } from 'react';
import GroupList from './components/GroupList';
import GroupView from './components/GroupView';
import Toast from './components/Toast';

function groupIdFromPath() {
  const match = window.location.pathname.match(/^\/g\/([^/]+)/);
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
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((id) => {
    window.history.pushState(null, '', id ? `/g/${encodeURIComponent(id)}` : '/');
    setGroupId(id);
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      {groupId
        ? <GroupView key={groupId} groupId={groupId} onLeave={() => navigate(null)} showToast={showToast} />
        : <GroupList onOpenGroup={navigate} showToast={showToast} />}
      {toast && <Toast message={toast.message} type={toast.type} />}
    </>
  );
}
