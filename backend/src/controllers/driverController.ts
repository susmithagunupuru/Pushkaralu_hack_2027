import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { demoDriverLogin } from '../services/driverAuthService.js';
import {
  getDriverBookingHistory,
  getDriverById,
  registerDriverAndVehicle,
} from '../services/driverService.js';
import { AppError } from '../utils/errors.js';
import {
  bookingHistoryQuerySchema,
  type DemoDriverLoginDto,
  type RegisterDriverDto,
} from '../validators/driverValidators.js';

const uuidParamSchema = z.string().uuid('Driver ID must be a valid UUID.');

export async function demoDriverLoginHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await demoDriverLogin(req.body as DemoDriverLoginDto);
    res.status(200).json({
      success: true,
      message: 'Demo driver session issued (hackathon demonstration mode).',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function registerDriverHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const result = await registerDriverAndVehicle(
      req.body as RegisterDriverDto,
      req.auth.driverId
    );
    res.status(201).json({
      success: true,
      message: 'Driver and vehicle registered successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyDriverProfileHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const driver = await getDriverById(req.auth.driverId);
    res.status(200).json({
      success: true,
      data: driver,
    });
  } catch (err) {
    next(err);
  }
}

export async function getDriverBookingHistoryHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const parsedQuery = bookingHistoryQuerySchema.parse(req.query);
    const history = await getDriverBookingHistory(req.auth.driverId, parsedQuery);
    res.status(200).json({
      success: true,
      data: history,
    });
  } catch (err) {
    next(err);
  }
}

export async function getDriverHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const driverId = uuidParamSchema.parse(req.params.id);
    if (driverId !== req.auth.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own driver profile.');
    }
    const driver = await getDriverById(driverId);
    res.status(200).json({
      success: true,
      data: driver,
    });
  } catch (err) {
    next(err);
  }
}
