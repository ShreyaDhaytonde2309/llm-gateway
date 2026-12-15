import { z } from 'zod';

export const requestLogSchema = z.object({
  apiKeyId: z.number().int().positive(),
  model: z.string().min(1).max(128),
  promptTokens: z.number().int().nonnegative().nullable(),
  completionTokens: z.number().int().nonnegative().nullable(),
  latencyMs: z.number().int().nonnegative(),
  cacheStatus: z.enum(['none', 'hit', 'miss']),
  statusCode: z.number().int().min(100).max(599),
  createdAt: z.iso.datetime(),
});

export type RequestLogEntry = z.infer<typeof requestLogSchema>;
