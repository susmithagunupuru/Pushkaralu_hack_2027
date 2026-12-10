import { Redis } from 'ioredis';
import { env } from './env.js';

let redisClient: Redis | null = null;
let redisEnabled = false;

export async function initRedis(): Promise<Redis | null> {
  if (!env.REDIS_URL || env.REDIS_URL.trim() === '') {
    return null;
  }
  try {
    const client = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      connectTimeout: 2000,
      lazyConnect: true,
    });
    client.on('error', (err) => {
      if (redisEnabled) {
        console.warn('[Redis] connection warning:', err.message);
      }
    });
    await client.connect();
    await client.ping();
    redisClient = client;
    redisEnabled = true;
    console.log('[Redis] connected for optional caching');
    return redisClient;
  } catch (err) {
    console.warn('[Redis] unavailable, continuing without Redis:', (err as Error).message);
    redisClient = null;
    redisEnabled = false;
    return null;
  }
}

export function getRedisClient(): Redis | null {
  return redisEnabled ? redisClient : null;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => undefined);
    redisClient = null;
    redisEnabled = false;
  }
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const raw = await client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds = env.REDIS_CACHE_TTL_SEC
): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    // non-fatal cache error
  }
}

export async function cacheDelete(key: string): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.del(key);
  } catch {
    // non-fatal cache error
  }
}
