import { randomUUID } from 'node:crypto';
import { ChromaClient, type Collection } from 'chromadb';
import type { Provider } from '../providers/types.js';
import type { ChatRequest } from '../types/chat.js';
import { semanticInput } from './semantic-input.js';

const MAX_CACHED_BYTES = 1_048_576;
const PURGE_EVERY_WRITES = 100;
const DEFAULT_CHROMA_PORT = 8000;
const DEFAULT_HTTPS_PORT = 443;

export interface SemanticOptions {
  url: string;
  collectionName: string;
  ttlSeconds: number;
  threshold: number;
}

export interface SemanticHandle {
  userId: number;
  paramsHash: string;
  embedding: number[];
}

export interface SemanticLookup {
  handle: SemanticHandle;
  body: string | undefined;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class SemanticCache {
  private collection: Promise<Collection> | undefined;
  private writes = 0;

  constructor(
    private readonly embedder: Pick<Provider, 'embed'>,
    private readonly options: SemanticOptions,
  ) {}

  async lookup(userId: number, request: ChatRequest): Promise<SemanticLookup | undefined> {
    const input = semanticInput(request);

    if (input === undefined) {
      return undefined;
    }

    try {
      const embedding = await this.embedder.embed(input.text);
      const collection = await this.getCollection();
      const result = await collection.query({
        queryEmbeddings: [embedding],
        nResults: 1,
        where: {
          $and: [{ userId }, { paramsHash: input.paramsHash }, { expiresAt: { $gt: Date.now() } }],
        },
        include: ['documents', 'distances'],
      });
      const distance = result.distances[0]?.[0];
      const document = result.documents[0]?.[0];
      const handle = { userId, paramsHash: input.paramsHash, embedding };

      if (
        typeof distance === 'number' &&
        typeof document === 'string' &&
        1 - distance >= this.options.threshold
      ) {
        return { handle, body: document };
      }

      return { handle, body: undefined };
    } catch (error) {
      console.error('semantic lookup failed:', describe(error));
      return undefined;
    }
  }

  async store(handle: SemanticHandle, body: string): Promise<void> {
    if (Buffer.byteLength(body) > MAX_CACHED_BYTES) {
      return;
    }

    try {
      const collection = await this.getCollection();
      const now = Date.now();

      await collection.add({
        ids: [randomUUID()],
        embeddings: [handle.embedding],
        documents: [body],
        metadatas: [
          {
            userId: handle.userId,
            paramsHash: handle.paramsHash,
            createdAt: now,
            expiresAt: now + this.options.ttlSeconds * 1000,
          },
        ],
      });

      this.writes += 1;

      if (this.writes % PURGE_EVERY_WRITES === 0) {
        void this.purgeExpired();
      }
    } catch (error) {
      console.error('semantic write failed:', describe(error));
    }
  }

  async purgeExpired(): Promise<void> {
    try {
      const collection = await this.getCollection();

      await collection.delete({ where: { expiresAt: { $lt: Date.now() } } });
    } catch (error) {
      console.error('semantic purge failed:', describe(error));
    }
  }

  private getCollection(): Promise<Collection> {
    this.collection ??= this.open().catch((error: unknown) => {
      this.collection = undefined;
      throw error;
    });

    return this.collection;
  }

  private async open(): Promise<Collection> {
    const url = new URL(this.options.url);
    const ssl = url.protocol === 'https:';
    const client = new ChromaClient({
      host: url.hostname,
      port: Number(url.port) || (ssl ? DEFAULT_HTTPS_PORT : DEFAULT_CHROMA_PORT),
      ssl,
    });

    return client.getOrCreateCollection({
      name: this.options.collectionName,
      configuration: { hnsw: { space: 'cosine' } },
      embeddingFunction: null,
    });
  }
}
