import type { NextFunction, Request, Response } from 'express';
import {
  createStaffOperator,
  getAdminDashboardSummary,
  getAdminProfile,
  listAdminBookings,
  listAdminParking,
  listAdminStaff,
  loginAdmin,
  resetStaffPassword,
  updateParkingLotStatus,
  updateStaffOperator,
} from '../services/adminService.js';
import { AppError } from '../utils/errors.js';
import {
  adminBookingsQuerySchema,
  type AdminLoginDto,
  type CreateStaffDto,
  type ResetStaffPasswordDto,
  type UpdateLotStatusDto,
  type UpdateStaffDto,
} from '../validators/adminValidators.js';

export async function adminLoginHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authResult = await loginAdmin(req.body as AdminLoginDto);
    res.status(200).json({
      success: true,
      message: 'Administrator authenticated successfully.',
      data: authResult,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminMeHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const profile = await getAdminProfile(req.auth.operatorId);
    res.status(200).json({
      success: true,
      data: profile,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminDashboardHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const summary = await getAdminDashboardSummary();
    res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
}

export async function listAdminStaffHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const staff = await listAdminStaff();
    res.status(200).json({
      success: true,
      data: staff,
    });
  } catch (err) {
    next(err);
  }
}

export async function createAdminStaffHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const created = await createStaffOperator(req.body as CreateStaffDto);
    res.status(201).json({
      success: true,
      message: 'Gate operator created successfully.',
      data: created,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAdminStaffHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const updated = await updateStaffOperator(
      String(req.params.id),
      req.body as UpdateStaffDto
    );
    res.status(200).json({
      success: true,
      message: 'Staff operator updated successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function resetAdminStaffPasswordHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as ResetStaffPasswordDto;
    const result = await resetStaffPassword(
      String(req.params.id),
      body.newPassword
    );
    res.status(200).json({
      success: true,
      message: 'Staff password reset successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listAdminParkingHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await listAdminParking();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAdminLotStatusHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as UpdateLotStatusDto;
    const updated = await updateParkingLotStatus(
      String(req.params.id),
      body.status
    );
    res.status(200).json({
      success: true,
      message: `Parking lot ${updated.code} status updated to ${updated.status}.`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function listAdminBookingsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsedQuery = adminBookingsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid booking query parameters.',
        parsedQuery.error.flatten().fieldErrors
      );
    }
    const result = await listAdminBookings(parsedQuery.data);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
