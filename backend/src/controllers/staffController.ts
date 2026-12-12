import type { NextFunction, Request, Response } from 'express';
import {
  getAuthenticatedStaffProfile,
  loginStaff,
} from '../services/staffAuthService.js';
import { AppError } from '../utils/errors.js';
import type { StaffLoginDto } from '../validators/staffValidators.js';

export async function staffLoginHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authResult = await loginStaff(req.body as StaffLoginDto);
    res.status(200).json({
      success: true,
      message: 'Gate operator authenticated successfully.',
      data: authResult,
    });
  } catch (err) {
    next(err);
  }
}

export async function getStaffMeHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(
        401,
        'AUTH_REQUIRED',
        'Authentication Bearer token is required.'
      );
    }
    const profile = await getAuthenticatedStaffProfile(req.auth.operatorId);
    res.status(200).json({
      success: true,
      data: profile,
    });
  } catch (err) {
    next(err);
  }
}
