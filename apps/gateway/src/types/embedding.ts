import { z } from 'zod';

export const embeddingResponseSchema = z.looseObject({
  data: z.array(z.looseObject({ embedding: z.array(z.number()) })).min(1),
});
