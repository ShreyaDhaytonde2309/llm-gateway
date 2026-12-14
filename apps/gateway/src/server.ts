import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';

const app = createApp();

const server = app.listen(env.port, (error) => {
  if (error) {
    console.error(error);
    process.exit(1);
  }

  console.log(`gateway listening on port ${String(env.port)}`);
});

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  server.close((closeError) => {
    void pool
      .end()
      .catch((poolError: unknown) => {
        console.error(poolError);
      })
      .finally(() => {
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
