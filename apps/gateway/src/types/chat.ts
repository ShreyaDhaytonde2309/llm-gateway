import { z } from 'zod';

export const usageSchema = z.looseObject({
  prompt_tokens: z.number(),
  completion_tokens: z.number(),
  total_tokens: z.number(),
});

export const chatRequestSchema = z.looseObject({
  model: z.string().min(1),
  messages: z
    .array(
      z.looseObject({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string(),
      }),
    )
    .min(1),
  stream: z.boolean().optional(),
  stream_options: z.looseObject({ include_usage: z.boolean().optional() }).optional(),
});

export const chatCompletionSchema = z.looseObject({
  id: z.string(),
  model: z.string(),
  choices: z.array(z.unknown()),
  usage: usageSchema.optional(),
});

export const streamChunkSchema = z.looseObject({
  choices: z.array(z.unknown()).optional(),
  usage: usageSchema.nullish(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type ChatCompletion = z.infer<typeof chatCompletionSchema>;
export type Usage = z.infer<typeof usageSchema>;
