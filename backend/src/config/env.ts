import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://flowgate:flowgate_dev_password@localhost:5432/flowgate?schema=public'),
  ALLOCATION_SERVICE_URL: z.string().url().default('http://localhost:8001'),
  ALLOCATION_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  ALLOCATION_WEIGHT_CAPACITY: z.coerce.number().min(0).default(0.25),
  ALLOCATION_WEIGHT_CONGESTION: z.coerce.number().min(0).default(0.20),
  ALLOCATION_WEIGHT_GHAT_DISTANCE: z.coerce.number().min(0).default(0.25),
  ALLOCATION_WEIGHT_OCCUPANCY: z.coerce.number().min(0).default(0.15),
  ALLOCATION_WEIGHT_ACCESSIBILITY: z.coerce.number().min(0).default(0.15),
  ALLOCATION_DEMO_TRAFFIC_MODE: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  OSRM_BASE_URL: z.string().url().default('http://localhost:5001'),
  OSRM_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  QR_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('flowgate-dev-qr-secret-change-in-prod-2026'),
  AUTH_JWT_SECRET: z
    .string()
    .min(16)
    .default('flowgate-dev-auth-jwt-secret-change-in-prod-2026'),
  QR_PASS_TTL_HOURS: z.coerce.number().positive().default(24),
  DRIVER_JWT_TTL_HOURS: z.coerce.number().positive().default(24),
  STAFF_JWT_TTL_HOURS: z.coerce.number().positive().default(12),
  ADMIN_JWT_TTL_HOURS: z.coerce.number().positive().default(8),
  // Explicit hackathon demonstration mode toggle (disabled by default; NOT for production use)
  DEMO_AUTH_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  REDIS_URL: z.string().optional().default(''),
  REDIS_CACHE_TTL_SEC: z.coerce.number().int().positive().default(30),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const env = parsed.data;
