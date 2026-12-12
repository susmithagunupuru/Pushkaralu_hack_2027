import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { StaffRole } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { normalizeMobileNumber } from '../utils/vehicleMapping.js';
import type { StaffLoginDto } from '../validators/staffValidators.js';

export interface StaffProfileDto {
  id: string;
  staffCode: string;
  username: string;
  name: string;
  mobileNumber: string;
  role: 'GATE_OPERATOR';
  assignedLotId: string;
  assignedLotCode: string;
  assignedLotName: string;
  assignedZoneCode: string;
  assignedZoneName: string;
  assignedGateName: string;
}

export interface StaffAuthResult {
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
  staff: StaffProfileDto;
}

/**
 * Authenticates a gate operator using username, staffCode, or mobileNumber + bcrypt password
 * and issues a signed GATE_OPERATOR JWT containing staff ID and assigned gate/lot details.
 */
export async function loginStaff(input: StaffLoginDto): Promise<StaffAuthResult> {
  const trimmedIdentifier = input.identifier.trim();
  const lowerIdentifier = trimmedIdentifier.toLowerCase();
  const upperIdentifier = trimmedIdentifier.toUpperCase();
  const isPhoneLike = /^\+?[\d\s\-()]{10,18}$/.test(trimmedIdentifier);
  const normalizedPhone = isPhoneLike
    ? normalizeMobileNumber(trimmedIdentifier)
    : null;

  const staff = await prisma.staff.findFirst({
    where: {
      OR: [
        { username: lowerIdentifier },
        { staffCode: upperIdentifier },
        ...(normalizedPhone ? [{ mobileNumber: normalizedPhone }] : []),
      ],
    },
    include: {
      assignedLot: {
        include: {
          zone: true,
        },
      },
    },
  });

  if (!staff) {
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      'Invalid staff credentials.'
    );
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    staff.passwordHash
  );
  if (!passwordMatches) {
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      'Invalid staff credentials.'
    );
  }

  if (!staff.isActive) {
    throw new AppError(
      403,
      'STAFF_INACTIVE',
      'This staff account is inactive. Contact supervisor.'
    );
  }

  if (staff.role !== StaffRole.GATE_OPERATOR) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Role '${staff.role}' is not authorized for gate operator operations.`
    );
  }

  if (!staff.assignedLot) {
    throw new AppError(
      403,
      'GATE_ASSIGNMENT_REQUIRED',
      'Gate operator account has no assigned parking lot or gate.'
    );
  }

  const assignedGateName =
    staff.assignedGateName?.trim() || staff.assignedLot.gateName;
  const ttlSeconds = Math.max(
    60,
    Math.round(env.STAFF_JWT_TTL_HOURS * 3600)
  );
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  // Sign with AUTH_JWT_SECRET (never QR_SIGNING_SECRET) and include verified assignment claims
  const token = jwt.sign(
    {
      sub: staff.id,
      role: 'GATE_OPERATOR',
      mobileNumber: staff.mobileNumber,
      staffCode: staff.staffCode,
      staffName: staff.name,
      assignedLotCode: staff.assignedLot.code,
      assignedLotName: staff.assignedLot.name,
      assignedZoneCode: staff.assignedLot.zone.code,
      assignedGateName,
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
    staff: {
      id: staff.id,
      staffCode: staff.staffCode,
      username: staff.username,
      name: staff.name,
      mobileNumber: staff.mobileNumber,
      role: 'GATE_OPERATOR',
      assignedLotId: staff.assignedLot.id,
      assignedLotCode: staff.assignedLot.code,
      assignedLotName: staff.assignedLot.name,
      assignedZoneCode: staff.assignedLot.zone.code,
      assignedZoneName: staff.assignedLot.zone.name,
      assignedGateName,
    },
  };
}

/**
 * Fetches the authenticated Gate Operator profile and assigned gate/lot from PostgreSQL.
 */
export async function getAuthenticatedStaffProfile(
  staffId: string
): Promise<StaffProfileDto> {
  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    include: {
      assignedLot: {
        include: {
          zone: true,
        },
      },
    },
  });

  if (!staff) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff operator account not found.');
  }
  if (!staff.isActive) {
    throw new AppError(403, 'STAFF_INACTIVE', 'This staff account is inactive.');
  }
  if (staff.role !== StaffRole.GATE_OPERATOR) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Role '${staff.role}' is not authorized for gate operator operations.`
    );
  }
  if (!staff.assignedLot) {
    throw new AppError(
      403,
      'GATE_ASSIGNMENT_REQUIRED',
      'Gate operator account has no assigned parking lot or gate.'
    );
  }

  return {
    id: staff.id,
    staffCode: staff.staffCode,
    username: staff.username,
    name: staff.name,
    mobileNumber: staff.mobileNumber,
    role: 'GATE_OPERATOR',
    assignedLotId: staff.assignedLot.id,
    assignedLotCode: staff.assignedLot.code,
    assignedLotName: staff.assignedLot.name,
    assignedZoneCode: staff.assignedLot.zone.code,
    assignedZoneName: staff.assignedLot.zone.name,
    assignedGateName:
      staff.assignedGateName?.trim() || staff.assignedLot.gateName,
  };
}
