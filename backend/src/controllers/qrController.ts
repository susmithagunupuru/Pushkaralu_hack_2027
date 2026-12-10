import type { NextFunction, Request, Response } from 'express';
import { getBookingQrPass, verifyQrPass } from '../services/qrService.js';
import { AppError } from '../utils/errors.js';
import type { VerifyQrDto } from '../validators/driverValidators.js';

export async function getBookingQrHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const qrPass = await getBookingQrPass(String(req.params.id), req.auth.driverId);
    res.status(200).json({
      success: true,
      data: qrPass,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyQrHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }

    const headerIdemKey =
      req.header('idempotency-key') ?? req.header('x-idempotency-key');
    const body = req.body as VerifyQrDto;

    // Derive operatorId and gate assignment strictly from verified JWT identity,
    // never trusting any client-supplied operatorId in the request body.
    const result = await verifyQrPass({
      token: body.token,
      gateName: body.gateName,
      mode: body.mode,
      vehicleNumber: body.vehicleNumber,
      expectedLotCode: body.expectedLotCode,
      operatorId: req.auth.operatorId,
      operatorAssignment: {
        assignedLotCode: req.auth.assignedLotCode,
        assignedZoneCode: req.auth.assignedZoneCode,
        assignedGateName: req.auth.assignedGateName,
      },
      idempotencyKey: body.idempotencyKey ?? headerIdemKey ?? undefined,
    });
    res.status(200).json({
      success: true,
      message:
        result.action === 'ENTRY_VERIFIED'
          ? 'Gate entry verified successfully.'
          : 'Gate exit verified successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
