import { z } from 'zod';

export const createKeySchema = z.object({
  email: z
    .email()
    .max(255)
    .transform((email) => email.toLowerCase()),
  rate_limit_per_minute: z.number().int().min(1).max(100_000).default(60),
});

export const keyIdSchema = z.coerce.number().int().positive();
