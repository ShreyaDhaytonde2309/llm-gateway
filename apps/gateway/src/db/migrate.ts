import { readdir, readFile } from 'node:fs/promises';
import { createConnection, type RowDataPacket } from 'mysql2/promise';
import { env } from '../config/env.js';

const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);

interface MigrationRow extends RowDataPacket {
  name: string;
}

async function migrate(): Promise<void> {
  const connection = await createConnection({
    uri: env.database.url,
    multipleStatements: true,
  });

  try {
    await connection.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP))',
    );

    const [rows] = await connection.query<MigrationRow[]>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();

    for (const file of files) {
      if (applied.has(file)) {
        continue;
      }

      const sql = await readFile(new URL(file, MIGRATIONS_DIR), 'utf8');

      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      console.log(`applied ${file}`);
    }

    console.log('migrations up to date');
  } finally {
    await connection.end();
  }
}

await migrate();
