import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import {
  BookingStatus,
  GateAction,
  LotStatus,
  Prisma,
  QRPassStatus,
  SlotStatus,
} from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import type { OperatorGateAssignment } from '../types/domain.js';
import { AppError } from '../utils/errors.js';
import { normalizeVehicleNumber } from '../utils/vehicleMapping.js';
import { emitRealtimeEvent } from '../realtime/socket.js';

function computeLotStatusAfterExit(
  currentStatus: LotStatus,
  occupiedCount: number,
  reservedCount: number,
  disabledCount: number,
  totalCapacity: number
): LotStatus {
  if (currentStatus === LotStatus.MAINTENANCE || currentStatus === LotStatus.CLOSED) {
    return currentStatus;
  }
  const used = occupiedCount + reservedCount + disabledCount;
  if (used >= totalCapacity) return LotStatus.FULL;
  if (used / Math.max(1, totalCapacity) >= 0.85) return LotStatus.NEAR_FULL;
  return LotStatus.OPERATIONAL;
}

export interface QrTokenClaims {
  jti: string;
  ref: string;
  lot: string;
  slot: string;
  iat?: number;
  exp?: number;
}

export function createSignedQrPayload(params: {
  bookingRef: string;
  lotCode: string;
  slotCode: string;
}): {
  tokenId: string;
  signedToken: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const tokenId = crypto.randomUUID();
  const ttlSeconds = Math.round(env.QR_PASS_TTL_HOURS * 3600);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  // IMPORTANT: Never store personal driver info (mobile, name, etc.) inside QR payload.
  const claims: QrTokenClaims = {
    jti: tokenId,
    ref: params.bookingRef,
    lot: params.lotCode,
    slot: params.slotCode,
  };

  const signedToken = jwt.sign(claims, env.QR_SIGNING_SECRET, {
    algorithm: 'HS256',
    expiresIn: ttlSeconds,
  });

  const tokenHash = crypto.createHash('sha256').update(signedToken).digest('hex');

  return { tokenId, signedToken, tokenHash, expiresAt };
}

export async function renderQrAssets(signedToken: string): Promise<{
  qrImageDataUrl: string;
  qrSvg: string;
}> {
  const [qrImageDataUrl, qrSvg] = await Promise.all([
    QRCode.toDataURL(signedToken, {
      errorCorrectionLevel: 'M',
      width: 280,
      margin: 2,
      color: { dark: '#0F294A', light: '#FFFFFF' },
    }),
    QRCode.toString(signedToken, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      color: { dark: '#0F294A', light: '#FFFFFF' },
    }),
  ]);

  return { qrImageDataUrl, qrSvg };
}

export async function getBookingQrPass(bookingIdentifier: string, ownerDriverId?: string) {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      bookingIdentifier
    );

  const booking = await prisma.booking.findFirst({
    where: isUuid ? { id: bookingIdentifier } : { bookingRef: bookingIdentifier },
    include: {
      qrPass: true,
      parkingLot: true,
      parkingSlot: true,
      vehicle: true,
    },
  });

  if (!booking || !booking.qrPass) {
    throw new AppError(404, 'QR_PASS_NOT_FOUND', 'QR pass not found for this booking.');
  }

  if (ownerDriverId && booking.driverId !== ownerDriverId) {
    throw new AppError(403, 'FORBIDDEN', 'You are not authorized to access this QR pass.');
  }

  const assets = await renderQrAssets(booking.qrPass.signedToken);

  return {
    bookingId: booking.id,
    bookingRef: booking.bookingRef,
    bookingStatus: booking.status,
    tokenId: booking.qrPass.tokenId,
    signedToken: booking.qrPass.signedToken,
    qrStatus: booking.qrPass.status,
    expiresAt: booking.qrPass.expiresAt,
    usedAt: booking.qrPass.usedAt,
    parkingLotCode: booking.parkingLot.code,
    parkingLotName: booking.parkingLot.name,
    slotCode: booking.parkingSlot.code,
    gateName: booking.parkingLot.gateName,
    vehicleNumber: booking.vehicle.vehicleNumber,
    ...assets,
  };
}

export async function verifyQrPass(input: {
  token: string;
  gateName?: string;
  operatorId: string;
  operatorAssignment?: OperatorGateAssignment;
  mode?: 'ENTRY' | 'EXIT';
  vehicleNumber?: string;
  expectedLotCode?: string;
  idempotencyKey?: string;
}) {
  const mode = input.mode ?? 'ENTRY';
  const assignment = input.operatorAssignment;
  const hasAssignment = Boolean(
    assignment?.assignedLotCode ||
      assignment?.assignedZoneCode ||
      assignment?.assignedGateName
  );
  if (!hasAssignment) {
    throw new AppError(
      403,
      'GATE_ASSIGNMENT_REQUIRED',
      'Gate operator token does not include an assigned gate, lot, or zone.'
    );
  }

  let decoded: QrTokenClaims;

  try {
    decoded = jwt.verify(input.token, env.QR_SIGNING_SECRET, {
      algorithms: ['HS256'],
    }) as QrTokenClaims;
  } catch (err) {
    const isExpired = err instanceof jwt.TokenExpiredError;
    const unverified = jwt.decode(input.token) as Partial<QrTokenClaims> | null;
    const existing =
      isExpired && typeof unverified?.jti === 'string'
        ? await prisma.qRPass.findUnique({
            where: { tokenId: unverified.jti },
            include: { booking: { include: { parkingLot: true } } },
          })
        : null;

    if (isExpired && existing && existing.status === QRPassStatus.ACTIVE) {
      await prisma.qRPass.update({
        where: { id: existing.id },
        data: { status: QRPassStatus.EXPIRED },
      });
    }

    await prisma.gateLog.create({
      data: {
        bookingId: existing?.bookingId ?? null,
        qrPassId: existing?.id ?? null,
        gateName: input.gateName ?? existing?.booking.parkingLot.gateName ?? 'Unknown Gate',
        action: isExpired ? GateAction.EXPIRED_REJECTED : GateAction.INVALID_REJECTED,
        operatorId: input.operatorId ?? null,
        notes: isExpired ? 'QR token expired' : 'Invalid QR signature or token format',
      },
    });

    if (isExpired) {
      throw new AppError(410, 'QR_EXPIRED', 'QR pass has expired.');
    }
    throw new AppError(401, 'QR_INVALID', 'Invalid or tampered QR pass token.');
  }

  if (
    typeof decoded?.jti !== 'string' ||
    typeof decoded?.ref !== 'string' ||
    typeof decoded?.lot !== 'string' ||
    typeof decoded?.slot !== 'string'
  ) {
    await prisma.gateLog.create({
      data: {
        gateName: input.gateName ?? 'Unknown Gate',
        action: GateAction.INVALID_REJECTED,
        operatorId: input.operatorId ?? null,
        notes: 'QR token missing required claims',
      },
    });
    throw new AppError(401, 'QR_INVALID', 'QR token payload is missing required claims.');
  }

  const tokenHash = crypto.createHash('sha256').update(input.token).digest('hex');

  const result = await prisma.$transaction(
    async (tx) => {
      const lockedPasses = await tx.$queryRaw<
        Array<{
          id: string;
          booking_id: string;
          token_id: string;
          token_hash: string;
          status: QRPassStatus;
          expires_at: Date;
          used_at: Date | null;
        }>
      >`
        SELECT id, booking_id, token_id, token_hash, status, expires_at, used_at
        FROM qr_passes
        WHERE token_id = ${decoded.jti}
        FOR UPDATE
      `;

      const qrRow = lockedPasses[0];
      if (!qrRow || qrRow.token_hash !== tokenHash) {
        return {
          rejected: true as const,
          statusCode: 404,
          code: 'QR_NOT_FOUND',
          message: 'QR pass record was not found.',
          logData: {
            bookingId: null,
            qrPassId: null,
            gateName: input.gateName ?? 'Unknown Gate',
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId ?? null,
            notes: 'QR token not registered in database or hash mismatch',
          },
        };
      }

      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: qrRow.booking_id },
        include: {
          parkingZone: true,
          parkingLot: true,
          parkingSlot: true,
          vehicle: true,
        },
      });

      const gate = input.gateName ?? booking.parkingLot.gateName;

      // Enforce operator gate/lot/zone assignment against the booking's assigned lot, zone, and gate
      if (
        assignment?.assignedLotCode &&
        assignment.assignedLotCode.trim().toUpperCase() !==
          booking.parkingLot.code.toUpperCase()
      ) {
        return {
          rejected: true as const,
          statusCode: 403,
          code: 'GATE_ACCESS_DENIED',
          message: `Operator ${input.operatorId} is not assigned to parking lot ${booking.parkingLot.code}.`,
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId,
            notes: `Unauthorized lot scan by operator ${input.operatorId} (assigned=${assignment.assignedLotCode}, target=${booking.parkingLot.code})`,
          },
        };
      }

      if (
        assignment?.assignedZoneCode &&
        assignment.assignedZoneCode.trim().toLowerCase() !==
          booking.parkingZone.code.toLowerCase()
      ) {
        return {
          rejected: true as const,
          statusCode: 403,
          code: 'GATE_ACCESS_DENIED',
          message: `Operator ${input.operatorId} is not assigned to parking zone ${booking.parkingZone.code}.`,
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId,
            notes: `Unauthorized zone scan by operator ${input.operatorId} (assigned=${assignment.assignedZoneCode}, target=${booking.parkingZone.code})`,
          },
        };
      }

      if (
        assignment?.assignedGateName &&
        (assignment.assignedGateName.trim().toLowerCase() !==
          booking.parkingLot.gateName.toLowerCase() ||
          (input.gateName &&
            input.gateName.trim().toLowerCase() !==
              assignment.assignedGateName.trim().toLowerCase()))
      ) {
        return {
          rejected: true as const,
          statusCode: 403,
          code: 'GATE_ACCESS_DENIED',
          message: `Operator ${input.operatorId} is not assigned to gate ${gate}.`,
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId,
            notes: `Unauthorized gate scan by operator ${input.operatorId} (assigned=${assignment.assignedGateName}, target=${booking.parkingLot.gateName})`,
          },
        };
      }

      // Verify cryptographic claims match the linked booking, lot, and slot
      if (
        decoded.ref !== booking.bookingRef ||
        decoded.lot !== booking.parkingLot.code ||
        decoded.slot !== booking.parkingSlot.code
      ) {
        return {
          rejected: true as const,
          statusCode: 409,
          code: 'QR_CLAIM_MISMATCH',
          message: 'QR pass claims do not match the linked booking or slot.',
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId ?? null,
            notes: 'QR token claims mismatch booking/lot/slot record',
          },
        };
      }

      // Idempotent replay for retried gate scan requests with the same idempotencyKey
      if (input.idempotencyKey) {
        const existingLog = await tx.gateLog.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        const expectedAction =
          mode === 'ENTRY' ? GateAction.ENTRY_VERIFIED : GateAction.EXIT_VERIFIED;
        if (
          existingLog &&
          existingLog.bookingId === booking.id &&
          existingLog.action === expectedAction
        ) {
          return {
            rejected: false as const,
            idempotentReplay: true,
            verified: true,
            action:
              expectedAction === GateAction.ENTRY_VERIFIED
                ? ('ENTRY_VERIFIED' as const)
                : ('EXIT_VERIFIED' as const),
            bookingId: booking.id,
            bookingRef: booking.bookingRef,
            bookingStatus: booking.status,
            qrStatus: qrRow.status,
            vehicleNumber: booking.vehicle.vehicleNumber,
            lotCode: booking.parkingLot.code,
            lotName: booking.parkingLot.name,
            slotCode: booking.parkingSlot.code,
            gateName: existingLog.gateName,
            operatorId: existingLog.operatorId ?? input.operatorId,
            scannedAt: existingLog.scannedAt,
          };
        }
      }

      if (qrRow.status === QRPassStatus.REVOKED || booking.status === BookingStatus.CANCELLED) {
        return {
          rejected: true as const,
          statusCode: 409,
          code: 'QR_REVOKED',
          message: 'This QR pass has been cancelled or revoked.',
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId ?? null,
            notes: 'Booking was cancelled / QR pass revoked',
          },
        };
      }

      if (qrRow.status === QRPassStatus.EXPIRED || qrRow.expires_at.getTime() < Date.now()) {
        await tx.qRPass.update({
          where: { id: qrRow.id },
          data: { status: QRPassStatus.EXPIRED },
        });
        return {
          rejected: true as const,
          statusCode: 410,
          code: 'QR_EXPIRED',
          message: 'QR pass has expired.',
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.EXPIRED_REJECTED,
            operatorId: input.operatorId ?? null,
            notes: 'QR pass expired before scan',
          },
        };
      }

      // Optional gate-level binding checks: wrong vehicle or wrong parking lot gate
      if (input.vehicleNumber) {
        const scannedPlate = normalizeVehicleNumber(input.vehicleNumber);
        if (scannedPlate !== booking.vehicle.vehicleNumber) {
          return {
            rejected: true as const,
            statusCode: 409,
            code: 'VEHICLE_MISMATCH',
            message: `QR pass belongs to ${booking.vehicle.vehicleNumber}, not ${scannedPlate}.`,
            logData: {
              bookingId: booking.id,
              qrPassId: qrRow.id,
              gateName: gate,
              action: GateAction.INVALID_REJECTED,
              operatorId: input.operatorId ?? null,
              notes: `Vehicle mismatch at gate (scanned ${scannedPlate}, expected ${booking.vehicle.vehicleNumber})`,
            },
          };
        }
      }

      if (input.expectedLotCode) {
        const expectedLot = input.expectedLotCode.trim().toUpperCase();
        if (expectedLot !== booking.parkingLot.code.toUpperCase()) {
          return {
            rejected: true as const,
            statusCode: 409,
            code: 'LOT_MISMATCH',
            message: `QR pass is assigned to lot ${booking.parkingLot.code}, not ${expectedLot}.`,
            logData: {
              bookingId: booking.id,
              qrPassId: qrRow.id,
              gateName: gate,
              action: GateAction.INVALID_REJECTED,
              operatorId: input.operatorId ?? null,
              notes: `Wrong parking lot gate (scanned at ${expectedLot}, assigned ${booking.parkingLot.code})`,
            },
          };
        }
      }

      if (mode === 'ENTRY') {
        if (qrRow.status === QRPassStatus.USED || booking.status !== BookingStatus.RESERVED) {
          return {
            rejected: true as const,
            statusCode: 409,
            code: 'DUPLICATE_QR_SCAN',
            message: 'This QR pass has already been used for gate entry.',
            logData: {
              bookingId: booking.id,
              qrPassId: qrRow.id,
              gateName: gate,
              action: GateAction.DUPLICATE_REJECTED,
              operatorId: input.operatorId ?? null,
              notes: `Duplicate entry scan rejected (usedAt=${qrRow.used_at?.toISOString() ?? 'unknown'})`,
            },
          };
        }

        const now = new Date();
        await tx.qRPass.update({
          where: { id: qrRow.id },
          data: { status: QRPassStatus.USED, usedAt: now },
        });
        const updatedBooking = await tx.booking.update({
          where: { id: booking.id },
          data: { status: BookingStatus.OCCUPIED, entryTime: now },
        });
        await tx.parkingSlot.update({
          where: { id: booking.parkingSlotId },
          data: { status: SlotStatus.OCCUPIED },
        });
        await tx.parkingLot.update({
          where: { id: booking.parkingLotId },
          data: {
            reservedCount: Math.max(0, booking.parkingLot.reservedCount - 1),
            occupiedCount: { increment: 1 },
          },
        });
        const log = await tx.gateLog.create({
          data: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            idempotencyKey: input.idempotencyKey ?? null,
            gateName: gate,
            action: GateAction.ENTRY_VERIFIED,
            operatorId: input.operatorId ?? null,
            notes: `Vehicle ${booking.vehicle.vehicleNumber} entered slot ${booking.parkingSlot.code}`,
          },
        });

        return {
          rejected: false as const,
          idempotentReplay: false,
          verified: true,
          action: 'ENTRY_VERIFIED' as const,
          bookingId: updatedBooking.id,
          bookingRef: booking.bookingRef,
          bookingStatus: updatedBooking.status,
          qrStatus: QRPassStatus.USED,
          vehicleNumber: booking.vehicle.vehicleNumber,
          lotCode: booking.parkingLot.code,
          lotName: booking.parkingLot.name,
          slotCode: booking.parkingSlot.code,
          gateName: gate,
          operatorId: input.operatorId,
          scannedAt: log.scannedAt,
          _driverId: booking.driverId,
        };
      }

      // EXIT mode
      if (booking.status !== BookingStatus.OCCUPIED) {
        return {
          rejected: true as const,
          statusCode: 409,
          code: 'INVALID_EXIT_STATE',
          message: `Cannot record exit when booking status is ${booking.status}.`,
          logData: {
            bookingId: booking.id,
            qrPassId: qrRow.id,
            gateName: gate,
            action: GateAction.INVALID_REJECTED,
            operatorId: input.operatorId ?? null,
            notes: `Exit rejected because booking status is ${booking.status}`,
          },
        };
      }

      const now = new Date();
      const updatedBooking = await tx.booking.update({
        where: { id: booking.id },
        data: { status: BookingStatus.COMPLETED, exitTime: now },
      });
      await tx.parkingSlot.update({
        where: { id: booking.parkingSlotId },
        data: { status: SlotStatus.AVAILABLE },
      });
      const nextOccupied = Math.max(0, booking.parkingLot.occupiedCount - 1);
      const nextLotStatus = computeLotStatusAfterExit(
        booking.parkingLot.status,
        nextOccupied,
        booking.parkingLot.reservedCount,
        booking.parkingLot.disabledCount,
        booking.parkingLot.totalCapacity
      );
      const updatedLot = await tx.parkingLot.update({
        where: { id: booking.parkingLotId },
        data: {
          occupiedCount: nextOccupied,
          status: nextLotStatus,
        },
      });
      const log = await tx.gateLog.create({
        data: {
          bookingId: booking.id,
          qrPassId: qrRow.id,
          idempotencyKey: input.idempotencyKey ?? null,
          gateName: gate,
          action: GateAction.EXIT_VERIFIED,
          operatorId: input.operatorId ?? null,
          notes: `Vehicle ${booking.vehicle.vehicleNumber} exited slot ${booking.parkingSlot.code}`,
        },
      });

      return {
        rejected: false as const,
        idempotentReplay: false,
        verified: true,
        action: 'EXIT_VERIFIED' as const,
        bookingId: updatedBooking.id,
        bookingRef: booking.bookingRef,
        bookingStatus: updatedBooking.status,
        qrStatus: qrRow.status,
        vehicleNumber: booking.vehicle.vehicleNumber,
        lotCode: updatedLot.code,
        lotName: updatedLot.name,
        slotCode: booking.parkingSlot.code,
        gateName: gate,
        operatorId: input.operatorId,
        scannedAt: log.scannedAt,
        _driverId: booking.driverId,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
  );

  if (result.rejected) {
    await prisma.gateLog.create({ data: result.logData });
    throw new AppError(result.statusCode, result.code, result.message);
  }

  const { _driverId: driverId, ...publicResult } = result as typeof result & { _driverId?: string };

  if (!publicResult.idempotentReplay && driverId) {
    const rooms = [`booking:${publicResult.bookingRef}`, `driver:${driverId}`];
    emitRealtimeEvent('qr:verified', publicResult, rooms);
    emitRealtimeEvent(
      'booking:updated',
      {
        bookingId: publicResult.bookingId,
        bookingRef: publicResult.bookingRef,
        status: publicResult.bookingStatus,
        qrStatus: publicResult.qrStatus,
      },
      rooms
    );
    emitRealtimeEvent('lot:updated', { lotCode: publicResult.lotCode });
  } else if (!publicResult.idempotentReplay) {
    emitRealtimeEvent('lot:updated', { lotCode: publicResult.lotCode });
  }

  return publicResult;
}
