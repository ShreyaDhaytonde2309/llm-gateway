import { useCallback } from 'react';
import { Dashboard } from './components/Dashboard';
import { LoginForm } from './components/LoginForm';
import { useToken } from './hooks/useToken';

export function App() {
  const { token, rejected, save, clear } = useToken();
  const handleSignOut = useCallback(() => {
    clear(false);
  }, [clear]);
  const handleRejected = useCallback(() => {
    clear(true);
  }, [clear]);

  if (token === undefined) {
    return <LoginForm rejected={rejected} onSubmit={save} />;
  }

  return <Dashboard token={token} onSignOut={handleSignOut} onRejected={handleRejected} />;
}
