import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import type { AuthenticatedUser, UserRole } from '../types/domain.js';
import { AppError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

const authTokenClaimsSchema = z.object({
  sub: z.string().trim().min(1),
  role: z.enum(['DRIVER', 'GATE_OPERATOR', 'ADMIN']),
  mobileNumber: z.string().trim().min(1).optional(),
  staffCode: z.string().trim().min(1).optional(),
  staffName: z.string().trim().min(1).optional(),
  assignedLotCode: z.string().trim().min(1).optional(),
  assignedLotName: z.string().trim().min(1).optional(),
  assignedZoneCode: z.string().trim().min(1).optional(),
  assignedGateName: z.string().trim().min(1).optional(),
});

/**
 * Verifies an auth Bearer JWT using AUTH_JWT_SECRET (kept separate from QR_SIGNING_SECRET)
 * and normalizes claims into AuthenticatedUser.
 */
export function verifyAuthJwt(token: string): AuthenticatedUser {
  try {
    const decoded = jwt.verify(token, env.AUTH_JWT_SECRET, {
      algorithms: ['HS256'],
    });
    const parsed = authTokenClaimsSchema.safeParse(decoded);
    if (!parsed.success) {
      throw new AppError(
        401,
        'INVALID_TOKEN',
        'Authentication token claims are invalid.'
      );
    }

    return {
      operatorId: parsed.data.sub,
      driverId: parsed.data.sub,
      role: parsed.data.role,
      mobileNumber: parsed.data.mobileNumber,
      staffCode: parsed.data.staffCode,
      staffName: parsed.data.staffName,
      assignedLotCode: parsed.data.assignedLotCode,
      assignedLotName: parsed.data.assignedLotName,
      assignedZoneCode: parsed.data.assignedZoneCode,
      assignedGateName: parsed.data.assignedGateName,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(
        401,
        'TOKEN_EXPIRED',
        'Authentication token has expired.'
      );
    }
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token.');
  }
}

export function authenticateJwt(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(
      new AppError(
        401,
        'AUTH_REQUIRED',
        'Authentication Bearer token is required.'
      )
    );
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(
      new AppError(
        401,
        'AUTH_REQUIRED',
        'Authentication Bearer token is required.'
      )
    );
    return;
  }

  try {
    req.auth = verifyAuthJwt(token);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(
        new AppError(
          401,
          'AUTH_REQUIRED',
          'Authentication Bearer token is required.'
        )
      );
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role '${req.auth.role}' is not authorized for this resource.`
        )
      );
      return;
    }

    next();
  };
}
