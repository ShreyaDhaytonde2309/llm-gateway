import { useEffect, useState } from 'react';
import { fetchUsage, UnauthorizedError, type UsageSummary } from '../api/usage';

export interface UsageState {
  data: UsageSummary | undefined;
  error: string | undefined;
  loading: boolean;
  updatedAt: Date | undefined;
}

interface Settled {
  key: string;
  data: UsageSummary | undefined;
  error: string | undefined;
  updatedAt: Date | undefined;
}

function describe(error: unknown): string {
  if (error instanceof TypeError) {
    return 'Could not reach the gateway';
  }

  return error instanceof Error ? error.message : 'Something went wrong';
}

export function useUsage(
  token: string,
  rangeMs: number,
  apiKeyId: number | undefined,
  reload: number,
  onUnauthorized: () => void,
): UsageState {
  const key = `${String(rangeMs)}|${String(apiKeyId)}|${String(reload)}`;
  const [settled, setSettled] = useState<Settled>();

  useEffect(() => {
    const controller = new AbortController();
    const from = new Date(Date.now() - rangeMs).toISOString();

    fetchUsage(token, { from, apiKeyId }, controller.signal)
      .then((data) => {
        setSettled({ key, data, error: undefined, updatedAt: new Date() });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        if (error instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }

        setSettled({ key, data: undefined, error: describe(error), updatedAt: undefined });
      });

    return () => {
      controller.abort();
    };
  }, [key, token, rangeMs, apiKeyId, onUnauthorized]);

  return {
    data: settled?.data,
    error: settled?.error,
    loading: settled?.key !== key,
    updatedAt: settled?.updatedAt,
  };
}
