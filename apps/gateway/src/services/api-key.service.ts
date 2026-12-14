import type { ApiKeyRecord, ApiKeyRepository } from '../repositories/api-key.repository.js';
import { generateApiKey, hashApiKey } from '../utils/api-key.js';

export interface IssuedApiKey extends ApiKeyRecord {
  email: string;
  key: string;
}

export class ApiKeyService {
  constructor(private readonly repository: ApiKeyRepository) {}

  async issue(email: string, rateLimitPerMinute: number): Promise<IssuedApiKey> {
    const key = generateApiKey();
    const record = await this.repository.create(email, hashApiKey(key), rateLimitPerMinute);

    return { ...record, email, key };
  }

  revoke(id: number): Promise<boolean> {
    return this.repository.revoke(id);
  }

  authenticate(key: string): Promise<ApiKeyRecord | undefined> {
    return this.repository.findActiveByHash(hashApiKey(key));
  }
}
