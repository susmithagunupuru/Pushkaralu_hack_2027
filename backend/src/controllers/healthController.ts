import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { getRedisClient } from '../config/redis.js';
import { checkAllocationServiceHealth } from '../services/allocationClient.js';

export async function healthHandler(_req: Request, res: Response): Promise<void> {
  let databaseOk = false;
  let postgisOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseOk = true;
    const ext = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'postgis'
    `;
    postgisOk = ext.length > 0;
  } catch {
    databaseOk = false;
  }

  const allocationOk = await checkAllocationServiceHealth();
  const redisClient = getRedisClient();
  let redisStatus: 'connected' | 'disabled' = 'disabled';
  if (redisClient) {
    try {
      await redisClient.ping();
      redisStatus = 'connected';
    } catch {
      redisStatus = 'disabled';
    }
  }

  const overallOk = databaseOk;
  res.status(overallOk ? 200 : 503).json({
    success: overallOk,
    status: overallOk ? 'ok' : 'degraded',
    service: 'flowgate-backend',
    timestamp: new Date().toISOString(),
    dependencies: {
      postgresql: databaseOk ? 'connected' : 'unavailable',
      postgis: postgisOk ? 'enabled' : 'unavailable',
      allocationService: allocationOk ? 'connected' : 'unavailable',
      redis: redisStatus,
      osrmBaseUrl: env.OSRM_BASE_URL,
    },
  });
}
