import { z } from 'zod';

export const cacheStatusSchema = z.enum(['none', 'hit', 'semantic_hit', 'miss', 'bypass']);

export const requestLogSchema = z.object({
  apiKeyId: z.number().int().positive(),
  model: z.string().min(1).max(128),
  provider: z.string().min(1).max(32).nullable().default(null),
  promptTokens: z.number().int().nonnegative().nullable(),
  completionTokens: z.number().int().nonnegative().nullable(),
  latencyMs: z.number().int().nonnegative(),
  cacheStatus: cacheStatusSchema,
  statusCode: z.number().int().min(100).max(599),
  createdAt: z.iso.datetime(),
});

export type CacheStatus = z.infer<typeof cacheStatusSchema>;
export type RequestLogEntry = z.infer<typeof requestLogSchema>;
