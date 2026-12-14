import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export interface ApiKeyRecord {
  id: number;
  userId: number;
  rateLimitPerMinute: number;
}

interface ApiKeyRow extends RowDataPacket {
  id: number;
  user_id: number;
  rate_limit_per_minute: number;
}

export class ApiKeyRepository {
  constructor(private readonly pool: Pool) {}

  async findActiveByHash(keyHash: string): Promise<ApiKeyRecord | undefined> {
    const [rows] = await this.pool.execute<ApiKeyRow[]>(
      'SELECT id, user_id, rate_limit_per_minute FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL',
      [keyHash],
    );
    const row = rows[0];

    if (row === undefined) {
      return undefined;
    }

    return { id: row.id, userId: row.user_id, rateLimitPerMinute: row.rate_limit_per_minute };
  }

  async create(email: string, keyHash: string, rateLimitPerMinute: number): Promise<ApiKeyRecord> {
    const connection = await this.pool.getConnection();

    try {
      await connection.beginTransaction();

      const [user] = await connection.execute<ResultSetHeader>(
        'INSERT INTO users (email) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
        [email],
      );
      const [key] = await connection.execute<ResultSetHeader>(
        'INSERT INTO api_keys (user_id, key_hash, rate_limit_per_minute) VALUES (?, ?, ?)',
        [user.insertId, keyHash, rateLimitPerMinute],
      );

      await connection.commit();

      return { id: key.insertId, userId: user.insertId, rateLimitPerMinute };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async revoke(id: number): Promise<boolean> {
    const [result] = await this.pool.execute<ResultSetHeader>(
      'UPDATE api_keys SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP()) WHERE id = ?',
      [id],
    );

    return result.affectedRows > 0;
  }
}
