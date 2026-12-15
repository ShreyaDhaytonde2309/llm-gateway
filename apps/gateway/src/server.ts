import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { redis } from './redis/client.js';

const app = createApp();

redis.connect().catch((error: unknown) => {
  console.error('redis connect failed:', error instanceof Error ? error.message : String(error));
});

const server = app.listen(env.port, (error) => {
  if (error) {
    console.error(error);
    process.exit(1);
  }

  console.log(`gateway listening on port ${String(env.port)}`);
});

async function closeConnections(): Promise<void> {
  await Promise.allSettled([pool.end(), redis.isOpen ? redis.close() : Promise.resolve()]);
}

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  server.close((closeError) => {
    void closeConnections().finally(() => {
      process.exit(closeError ? 1 : 0);
    });
  });
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
