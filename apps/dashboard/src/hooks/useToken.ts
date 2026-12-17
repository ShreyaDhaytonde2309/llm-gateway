import { useCallback, useState } from 'react';

const STORAGE_KEY = 'llm-gateway.admin-token';

export interface TokenState {
  token: string | undefined;
  rejected: boolean;
  save: (value: string) => void;
  clear: (rejected: boolean) => void;
}

export function useToken(): TokenState {
  const [token, setToken] = useState<string | undefined>(
    () => sessionStorage.getItem(STORAGE_KEY) ?? undefined,
  );
  const [rejected, setRejected] = useState(false);

  const save = useCallback((value: string) => {
    sessionStorage.setItem(STORAGE_KEY, value);
    setRejected(false);
    setToken(value);
  }, []);

  const clear = useCallback((wasRejected: boolean) => {
    sessionStorage.removeItem(STORAGE_KEY);
    setRejected(wasRejected);
    setToken(undefined);
  }, []);

  return { token, rejected, save, clear };
}
