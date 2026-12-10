import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { normalizeMobileNumber } from '../utils/vehicleMapping.js';
import type { DemoDriverLoginDto } from '../validators/driverValidators.js';

export interface DriverAuthResult {
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
  authMode: 'demo';
  driver: {
    id: string;
    mobileNumber: string;
    preferredLanguage: string;
    createdAt: Date;
  };
}

/**
 * Issues a signed DRIVER JWT in hackathon demo mode (when DEMO_AUTH_ENABLED=true).
 * WARNING: For hackathon demonstration only — do NOT enable in production.
 */
export async function demoDriverLogin(
  input: DemoDriverLoginDto
): Promise<DriverAuthResult> {
  if (!env.DEMO_AUTH_ENABLED) {
    throw new AppError(
      503,
      'DEMO_AUTH_DISABLED',
      'Demo driver authentication is disabled. Set DEMO_AUTH_ENABLED=true for hackathon demonstration only.'
    );
  }

  const cleanMobile = normalizeMobileNumber(input.mobileNumber);

  const driver = await prisma.driver.upsert({
    where: { mobileNumber: cleanMobile },
    update: {},
    create: {
      mobileNumber: cleanMobile,
      preferredLanguage: input.preferredLanguage ?? 'en',
    },
  });

  const ttlSeconds = Math.max(60, Math.round(env.DRIVER_JWT_TTL_HOURS * 3600));
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  // Reuse AUTH_JWT_SECRET while keeping QR_SIGNING_SECRET strictly separate.
  const token = jwt.sign(
    {
      sub: driver.id,
      role: 'DRIVER',
      mobileNumber: driver.mobileNumber,
    },
    env.AUTH_JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: ttlSeconds,
    }
  );

  return {
    token,
    tokenType: 'Bearer',
    expiresAt,
    authMode: 'demo',
    driver: {
      id: driver.id,
      mobileNumber: driver.mobileNumber,
      preferredLanguage: driver.preferredLanguage,
      createdAt: driver.createdAt,
    },
  };
}
