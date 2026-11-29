import type { RedisOptions } from 'ioredis';

/**
 * Connection options for the Redis client. Managed Redis hosts choose the certificate by the name
 * the client asks for (SNI), so TLS needs a `servername`: `REDIS_HOST` if set, otherwise the host in
 * the URL. A plain `redis://` URL (local development) gets no TLS at all.
 */
export function redisOptions(redisUrl: string, host?: string): RedisOptions {
  const useTls = redisUrl.startsWith('rediss://');
  const servername = host?.trim() || new URL(redisUrl).hostname;
  return {
    ...(useTls ? { tls: { servername } } : {}),
    connectTimeout: 10_000,
    maxRetriesPerRequest: 10,
    retryStrategy: (attempt: number) => Math.min(attempt * 1_000, 10_000),
  };
}
