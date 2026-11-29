import 'dotenv/config';
import Redis from 'ioredis';

import { redisOptions } from './lib/redisOptions.js';

const redisUrl = process.env.REDIS_URL?.trim();

if (!redisUrl) {
  throw new Error(
    'REDIS_URL is required. Set it to the complete Redis connection string, including the password and TLS scheme when required.'
  );
}

export const redis = new Redis(redisUrl, redisOptions(redisUrl, process.env.REDIS_HOST));

redis.on('error', (error) => {
  console.error(`[Redis] Connection error: ${error.message}`);
});
