import type { NextFunction, Request, Response } from 'express';
import { StaffRole } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { getBookingQrPass, verifyQrPass } from '../services/qrService.js';
import type { OperatorGateAssignment } from '../types/domain.js';
import { AppError } from '../utils/errors.js';
import type { VerifyQrDto } from '../validators/driverValidators.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function resolveLiveOperatorAssignment(
  operatorId: string,
  jwtAssignment: OperatorGateAssignment
): Promise<OperatorGateAssignment> {
  if (!UUID_REGEX.test(operatorId)) {
    return jwtAssignment;
  }

  const staff = await prisma.staff.findUnique({
    where: { id: operatorId },
    include: {
      assignedLot: {
        include: { zone: true },
      },
    },
  });

  if (!staff) {
    return jwtAssignment;
  }

  if (!staff.isActive) {
    throw new AppError(
      403,
      'STAFF_INACTIVE',
      'This staff account has been deactivated.'
    );
  }

  if (staff.role !== StaffRole.GATE_OPERATOR) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Role '${staff.role}' is not authorized for gate verification.`
    );
  }

  if (!staff.assignedLot) {
    throw new AppError(
      403,
      'GATE_ASSIGNMENT_REQUIRED',
      'Gate operator is no longer assigned to an active parking lot or gate.'
    );
  }

  return {
    assignedLotCode: staff.assignedLot.code,
    assignedZoneCode: staff.assignedLot.zone.code,
    assignedGateName:
      staff.assignedGateName?.trim() || staff.assignedLot.gateName,
  };
}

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

    // Derive operatorId and live gate assignment from verified JWT identity & DB staff state,
    // never trusting any client-supplied operatorId in the request body.
    const liveAssignment = await resolveLiveOperatorAssignment(
      req.auth.operatorId,
      {
        assignedLotCode: req.auth.assignedLotCode,
        assignedZoneCode: req.auth.assignedZoneCode,
        assignedGateName: req.auth.assignedGateName,
      }
    );

    const result = await verifyQrPass({
      token: body.token,
      gateName: body.gateName,
      mode: body.mode,
      vehicleNumber: body.vehicleNumber,
      expectedLotCode: body.expectedLotCode,
      operatorId: req.auth.operatorId,
      operatorAssignment: liveAssignment,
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
