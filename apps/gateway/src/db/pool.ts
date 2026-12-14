import { createPool } from 'mysql2/promise';
import { env } from '../config/env.js';

export const pool = createPool({
  uri: env.database.url,
  connectionLimit: 10,
  timezone: 'Z',
});
