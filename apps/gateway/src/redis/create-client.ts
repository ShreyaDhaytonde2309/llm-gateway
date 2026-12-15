import { createClient } from 'redis';

export function createRedisClient(url: string, offlineQueue: boolean) {
  const client = createClient({ url, disableOfflineQueue: !offlineQueue });

  client.on('error', (error: unknown) => {
    console.error('redis error:', error instanceof Error ? error.message : String(error));
  });

  return client;
}

export type RedisClient = ReturnType<typeof createRedisClient>;
