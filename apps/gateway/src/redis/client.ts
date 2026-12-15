import { env } from '../config/env.js';
import { createRedisClient } from './create-client.js';

export const redis = createRedisClient(env.redis.url, false);
