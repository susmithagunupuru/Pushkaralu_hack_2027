import crypto from 'node:crypto';
import {
  BookingStatus,
  LotStatus,
  Prisma,
  QRPassStatus,
  SlotStatus,
} from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheDelete } from '../config/redis.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import type { RouteResult } from '../types/domain.js';
import { AppError } from '../utils/errors.js';
import {
  resolveOriginLocation,
  toFrontendVehicleType,
  toTrafficString,
} from '../utils/vehicleMapping.js';
import type { AllocateBookingDto } from '../validators/driverValidators.js';
import {
  scoreCandidateLots,
  type AllocationCandidateInput,
} from './allocationClient.js';
import { createSignedQrPayload, renderQrAssets } from './qrService.js';
import { calculateDrivingRoute } from './routingService.js';

export function calculateConsistentAvailableSlots(
  totalCapacity: number,
  occupiedCount: number,
  reservedCount: number,
  disabledCount: number
): number {
  return Math.max(0, totalCapacity - occupiedCount - reservedCount - disabledCount);
}

export function mapParkingLotToAllocationCandidate(lot: {
  id: string;
  code: string;
  name: string;
  associatedGhat: string;
  allowedVehicleTypes: Prisma.ParkingLotGetPayload<Record<string, never>>['allowedVehicleTypes'];
  totalCapacity: number;
  occupiedCount: number;
  reservedCount: number;
  disabledCount: number;
  distanceToGhatKm: number;
  shuttleFreqMin: number;
  trafficCongestionLevel: Prisma.ParkingLotGetPayload<Record<string, never>>['trafficCongestionLevel'];
  trafficDataSource: string;
  roadAccessibilityScore: number;
  status: LotStatus;
  latitude: number;
  longitude: number;
  _count?: { slots: number };
}): AllocationCandidateInput {
  const usedSlots = lot.occupiedCount + lot.reservedCount + lot.disabledCount;
  if (usedSlots > lot.totalCapacity) {
    console.error('[FlowGate][CapacityDataInconsistency]', {
      lotId: lot.id,
      lotCode: lot.code,
      totalCapacity: lot.totalCapacity,
      occupiedCount: lot.occupiedCount,
      reservedCount: lot.reservedCount,
      disabledCount: lot.disabledCount,
      usedSlots,
    });
    throw new AppError(
      500,
      'CAPACITY_DATA_INCONSISTENCY',
      `Lot ${lot.code} capacity counters (${usedSlots}) exceed total_capacity (${lot.totalCapacity}).`
    );
  }

  const counterAvailable = calculateConsistentAvailableSlots(
    lot.totalCapacity,
    lot.occupiedCount,
    lot.reservedCount,
    lot.disabledCount
  );

  let occupiedCount = lot.occupiedCount;
  let availableSlots = counterAvailable;

  if (lot._count && lot._count.slots !== counterAvailable) {
    console.warn('[FlowGate][CapacityDiscrepancy]', {
      lotId: lot.id,
      lotCode: lot.code,
      totalCapacity: lot.totalCapacity,
      counterAvailable,
      physicalAvailableSlots: lot._count.slots,
      occupiedCount: lot.occupiedCount,
      reservedCount: lot.reservedCount,
      disabledCount: lot.disabledCount,
    });

    if (lot._count.slots < counterAvailable) {
      // Never allocate more physical slots than actually exist as AVAILABLE in parking_slots,
      // while keeping available_slots aligned with Python's total - (occupied + reserved + disabled).
      availableSlots = Math.max(0, lot._count.slots);
      occupiedCount = Math.max(
        0,
        lot.totalCapacity - lot.reservedCount - lot.disabledCount - availableSlots
      );
    }
  }

  return {
    id: lot.id,
    code: lot.code,
    name: lot.name,
    associated_ghat: lot.associatedGhat,
    allowed_vehicle_types: lot.allowedVehicleTypes.map(toFrontendVehicleType),
    total_capacity: lot.totalCapacity,
    occupied_count: occupiedCount,
    reserved_count: lot.reservedCount,
    disabled_count: lot.disabledCount,
    available_slots: availableSlots,
    distance_to_ghat_km: lot.distanceToGhatKm,
    shuttle_freq_min: lot.shuttleFreqMin,
    traffic_congestion_level: toTrafficString(lot.trafficCongestionLevel),
    traffic_data_source: lot.trafficDataSource,
    road_accessibility_score: lot.roadAccessibilityScore,
    status: lot.status,
    latitude: lot.latitude,
    longitude: lot.longitude,
  };
}

function generateBookingRef(): string {
  const num = crypto.randomInt(100000, 999999);
  return `GSP-2026-${num}`;
}

function computeLotStatusFromCounts(
  currentStatus: LotStatus,
  occupied: number,
  reserved: number,
  disabled: number,
  capacity: number
): LotStatus {
  if (currentStatus === LotStatus.MAINTENANCE || currentStatus === LotStatus.CLOSED) {
    return currentStatus;
  }
  const used = occupied + reserved + disabled;
  if (used >= capacity) return LotStatus.FULL;
  if (used / Math.max(1, capacity) >= 0.85) return LotStatus.NEAR_FULL;
  return LotStatus.OPERATIONAL;
}

export async function formatBookingResponse(
  bookingIdOrRef: string,
  ownerDriverId?: string
) {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      bookingIdOrRef
    );

  const booking = await prisma.booking.findFirst({
    where: isUuid ? { id: bookingIdOrRef } : { bookingRef: bookingIdOrRef },
    include: {
      driver: true,
      vehicle: true,
      parkingZone: true,
      parkingLot: true,
      parkingSlot: true,
      qrPass: true,
    },
  });

  if (!booking) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking record not found.');
  }

  if (ownerDriverId && booking.driverId !== ownerDriverId) {
    throw new AppError(403, 'FORBIDDEN', 'You are not authorized to access this booking.');
  }

  const qrAssets = booking.qrPass
    ? await renderQrAssets(booking.qrPass.signedToken)
    : null;

  return {
    id: booking.id,
    bookingRef: booking.bookingRef,
    status: booking.status,
    passengers: booking.passengers,
    destinationGhat: booking.destinationGhat,
    origin: {
      label: booking.originLabel,
      latitude: booking.originLat,
      longitude: booking.originLng,
    },
    driver: {
      id: booking.driver.id,
      mobileNumber: booking.driver.mobileNumber,
    },
    vehicle: {
      id: booking.vehicle.id,
      vehicleNumber: booking.vehicle.vehicleNumber,
      vehicleType: toFrontendVehicleType(booking.vehicle.vehicleType),
    },
    parkingZone: {
      id: booking.parkingZone.id,
      code: booking.parkingZone.code,
      name: booking.parkingZone.name,
      ghatName: booking.parkingZone.ghatName,
      location: booking.parkingZone.location,
      crowdStatus: booking.parkingZone.crowdStatus,
      latitude: booking.parkingZone.latitude,
      longitude: booking.parkingZone.longitude,
    },
    parkingLot: {
      id: booking.parkingLot.id,
      code: booking.parkingLot.code,
      name: booking.parkingLot.name,
      gateName: booking.parkingLot.gateName,
      shuttleBay: booking.parkingLot.shuttleBay,
      shuttleFreqMin: booking.parkingLot.shuttleFreqMin,
      distanceToGhatKm: booking.parkingLot.distanceToGhatKm,
      corridorName: booking.parkingLot.corridorName,
      trafficCongestionLevel: toTrafficString(booking.parkingLot.trafficCongestionLevel),
      trafficDataSource: booking.parkingLot.trafficDataSource,
      status: booking.parkingLot.status,
      totalCapacity: booking.parkingLot.totalCapacity,
      availableSlots: Math.max(
        0,
        booking.parkingLot.totalCapacity -
          booking.parkingLot.occupiedCount -
          booking.parkingLot.reservedCount -
          booking.parkingLot.disabledCount
      ),
      latitude: booking.parkingLot.latitude,
      longitude: booking.parkingLot.longitude,
    },
    parkingSlot: {
      id: booking.parkingSlot.id,
      code: booking.parkingSlot.code,
      slotLabel: booking.parkingSlot.slotLabel,
      vehicleType: toFrontendVehicleType(booking.parkingSlot.vehicleType),
      status: booking.parkingSlot.status,
    },
    route: {
      available: booking.routeAvailable,
      provider: booking.routeProvider,
      distanceKm: booking.routeDistanceKm,
      durationMin: booking.routeDurationMin,
      geometry: booking.routeGeometry,
      summary: booking.routeSummary,
      steps: booking.routeSteps ?? [],
    },
    allocation: {
      score: booking.allocationScore,
      breakdown: booking.scoreBreakdown,
      allocatedAt: booking.allocatedAt,
    },
    qrPass: booking.qrPass
      ? {
          id: booking.qrPass.id,
          tokenId: booking.qrPass.tokenId,
          signedToken: booking.qrPass.signedToken,
          status: booking.qrPass.status,
          expiresAt: booking.qrPass.expiresAt,
          usedAt: booking.qrPass.usedAt,
          qrImageDataUrl: qrAssets?.qrImageDataUrl ?? null,
          qrSvg: qrAssets?.qrSvg ?? null,
        }
      : null,
    entryTime: booking.entryTime,
    exitTime: booking.exitTime,
    cancelledAt: booking.cancelledAt,
    createdAt: booking.createdAt,
  };
}

export async function allocateParkingSlot(
  input: Omit<AllocateBookingDto, 'driverId'> & { authenticatedDriverId: string }
) {
  const authenticatedDriverId = input.authenticatedDriverId;

  // 1. Idempotency check
  if (input.idempotencyKey) {
    const existingByKey = await prisma.booking.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true, driverId: true },
    });
    if (existingByKey) {
      if (existingByKey.driverId !== authenticatedDriverId) {
        throw new AppError(403, 'FORBIDDEN', 'Idempotency key belongs to another driver.');
      }
      return formatBookingResponse(existingByKey.id, authenticatedDriverId);
    }
  }

  // 2. Load Driver, Vehicle, and Destination Ghat Zone using req.auth identity
  const [driver, vehicle, zone] = await Promise.all([
    prisma.driver.findUnique({ where: { id: authenticatedDriverId } }),
    prisma.vehicle.findUnique({ where: { id: input.vehicleId } }),
    prisma.parkingZone.findUnique({ where: { ghatName: input.destinationGhat } }),
  ]);

  if (!driver) {
    throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver record not found.');
  }
  if (!vehicle) {
    throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle record not found.');
  }
  if (vehicle.driverId !== driver.id) {
    throw new AppError(
      403,
      'VEHICLE_OWNERSHIP_DENIED',
      'Requested vehicle does not belong to the authenticated driver.'
    );
  }
  if (!zone) {
    throw new AppError(
      400,
      'INVALID_DESTINATION_GHAT',
      `Destination ghat "${input.destinationGhat}" does not exist.`
    );
  }

  // Reject if vehicle already holds an active booking
  const activeBooking = await prisma.booking.findFirst({
    where: {
      vehicleId: vehicle.id,
      status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
    },
  });
  if (activeBooking) {
    throw new AppError(
      409,
      'ACTIVE_BOOKING_EXISTS',
      `Vehicle ${vehicle.vehicleNumber} already has an active reservation (${activeBooking.bookingRef}).`,
      { activeBookingId: activeBooking.id, activeBookingRef: activeBooking.bookingRef }
    );
  }

  const origin = resolveOriginLocation(
    input.currentLocation,
    input.originLat,
    input.originLng
  );

  // 3. Load candidate parking lots with exact available slot count
  const lots = await prisma.parkingLot.findMany({
    include: {
      _count: {
        select: {
          slots: { where: { status: SlotStatus.AVAILABLE } },
        },
      },
    },
  });

  if (lots.length === 0) {
    throw new AppError(
      409,
      'NO_PARKING_CONFIGURED',
      'No parking lots are configured in the system.'
    );
  }

  const frontendVehicleType = toFrontendVehicleType(vehicle.vehicleType);

  // 4. Ask Python FastAPI weighted scoring service to rank candidates
  const scoreResponse = await scoreCandidateLots({
    destination_ghat: input.destinationGhat,
    destination_coords: {
      latitude: zone.latitude,
      longitude: zone.longitude,
    },
    vehicle_type: frontendVehicleType,
    passengers: input.passengers,
    origin_coords: {
      latitude: origin.latitude,
      longitude: origin.longitude,
    },
    candidates: lots.map(mapParkingLotToAllocationCandidate),
  });

  if (!scoreResponse.ranked_lots.length) {
    throw new AppError(
      409,
      'NO_PARKING_AVAILABLE',
      `No suitable parking slots are currently available for ${frontendVehicleType} near ${input.destinationGhat}.`,
      { excludedLots: scoreResponse.excluded_lots }
    );
  }

  const lotById = new Map(lots.map((l) => [l.id, l]));

  // 5. Try ranked lots in order with atomic DB row locking (FOR UPDATE SKIP LOCKED)
  let createdBookingId: string | null = null;
  let reservedLotCode: string | null = null;

  for (const ranked of scoreResponse.ranked_lots) {
    const candidateLot = lotById.get(ranked.lot_id);
    if (!candidateLot) continue;

    // Calculate OSRM driving route outside the short DB lock
    const routeResult: RouteResult = await calculateDrivingRoute({
      originLat: origin.latitude,
      originLng: origin.longitude,
      destLat: candidateLot.latitude,
      destLng: candidateLot.longitude,
      corridorName: candidateLot.corridorName,
    });

    const txResult = await prisma.$transaction(
      async (tx) => {
        // Lock vehicle row to prevent concurrent duplicate booking for the same vehicle
        await tx.$executeRaw`SELECT id FROM vehicles WHERE id = ${vehicle.id}::uuid FOR UPDATE`;

        if (input.idempotencyKey) {
          const dup = await tx.booking.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            select: { id: true, driverId: true },
          });
          if (dup) {
            if (dup.driverId !== authenticatedDriverId) {
              throw new AppError(403, 'FORBIDDEN', 'Idempotency key belongs to another driver.');
            }
            return { bookingId: dup.id, lotCode: candidateLot.code, duplicate: true };
          }
        }

        const existingActive = await tx.booking.findFirst({
          where: {
            vehicleId: vehicle.id,
            status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
          },
        });
        if (existingActive) {
          throw new AppError(
            409,
            'ACTIVE_BOOKING_EXISTS',
            `Vehicle ${vehicle.vehicleNumber} already has an active reservation (${existingActive.bookingRef}).`
          );
        }

        // Lock target lot row
        const lockedLots = await tx.$queryRaw<
          Array<{
            id: string;
            code: string;
            zone_id: string;
            status: LotStatus;
            total_capacity: number;
            occupied_count: number;
            reserved_count: number;
            disabled_count: number;
          }>
        >`
          SELECT id, code, zone_id, status, total_capacity, occupied_count, reserved_count, disabled_count
          FROM parking_lots
          WHERE id = ${candidateLot.id}::uuid
          FOR UPDATE
        `;

        const lockedLot = lockedLots[0];
        if (
          !lockedLot ||
          lockedLot.status === LotStatus.FULL ||
          lockedLot.status === LotStatus.MAINTENANCE ||
          lockedLot.status === LotStatus.CLOSED
        ) {
          return null;
        }

        // Atomically claim one AVAILABLE slot with FOR UPDATE SKIP LOCKED
        const lockedSlots = await tx.$queryRaw<
          Array<{ id: string; code: string; slot_label: string }>
        >`
          SELECT id, code, slot_label
          FROM parking_slots
          WHERE parking_lot_id = ${candidateLot.id}::uuid
            AND status = 'AVAILABLE'::"SlotStatus"
          ORDER BY
            CASE WHEN vehicle_type = ${vehicle.vehicleType}::"VehicleType" THEN 0 ELSE 1 END,
            code ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `;

        const claimedSlot = lockedSlots[0];
        if (!claimedSlot) {
          // Lot has no free slots left; sync its status to FULL
          await tx.parkingLot.update({
            where: { id: candidateLot.id },
            data: { status: LotStatus.FULL },
          });
          return null;
        }

        await tx.parkingSlot.update({
          where: { id: claimedSlot.id },
          data: { status: SlotStatus.RESERVED },
        });

        const nextReserved = lockedLot.reserved_count + 1;
        const nextLotStatus = computeLotStatusFromCounts(
          lockedLot.status,
          lockedLot.occupied_count,
          nextReserved,
          lockedLot.disabled_count,
          lockedLot.total_capacity
        );

        await tx.parkingLot.update({
          where: { id: candidateLot.id },
          data: {
            reservedCount: nextReserved,
            status: nextLotStatus,
          },
        });

        // Generate unique booking reference
        let bookingRef = generateBookingRef();
        const refExists = await tx.booking.findUnique({ where: { bookingRef } });
        if (refExists) {
          bookingRef = `GSP-2026-${crypto.randomInt(100000, 999999)}`;
        }

        const qrMeta = createSignedQrPayload({
          bookingRef,
          lotCode: lockedLot.code,
          slotCode: claimedSlot.code,
        });

        const created = await tx.booking.create({
          data: {
            bookingRef,
            idempotencyKey: input.idempotencyKey ?? null,
            driverId: driver.id,
            vehicleId: vehicle.id,
            parkingZoneId: lockedLot.zone_id,
            parkingLotId: lockedLot.id,
            parkingSlotId: claimedSlot.id,
            passengers: input.passengers,
            destinationGhat: input.destinationGhat,
            originLabel: origin.label,
            originLat: origin.latitude,
            originLng: origin.longitude,
            status: BookingStatus.RESERVED,
            routeAvailable: routeResult.available,
            routeDistanceKm: routeResult.distanceKm,
            routeDurationMin: routeResult.durationMin,
            routeGeometry: routeResult.geometry
              ? (routeResult.geometry as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            routeSummary: routeResult.summary,
            routeSteps: routeResult.steps.length
              ? (routeResult.steps as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            routeProvider: routeResult.provider,
            allocationScore: ranked.total_score,
            scoreBreakdown: ranked.breakdown as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.qRPass.create({
          data: {
            bookingId: created.id,
            tokenId: qrMeta.tokenId,
            tokenHash: qrMeta.tokenHash,
            signedToken: qrMeta.signedToken,
            status: QRPassStatus.ACTIVE,
            expiresAt: qrMeta.expiresAt,
          },
        });

        return { bookingId: created.id, lotCode: lockedLot.code, duplicate: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );

    if (txResult) {
      createdBookingId = txResult.bookingId;
      reservedLotCode = txResult.lotCode;
      break;
    }
  }

  if (!createdBookingId) {
    throw new AppError(
      409,
      'NO_SLOTS_AVAILABLE',
      'All eligible parking lots became full during reservation. Please retry or choose another ghat.'
    );
  }

  await cacheDelete('parking:lots:all');

  const formatted = await formatBookingResponse(createdBookingId, authenticatedDriverId);
  emitRealtimeEvent(
    'booking:created',
    {
      bookingId: formatted.id,
      bookingRef: formatted.bookingRef,
      lotCode: reservedLotCode,
      slotCode: formatted.parkingSlot.code,
    },
    [`booking:${formatted.bookingRef}`, `driver:${formatted.driver.id}`]
  );
  emitRealtimeEvent('lot:updated', { lotCode: reservedLotCode });

  return formatted;
}

export async function getBookingRoute(bookingIdentifier: string, ownerDriverId?: string) {
  const booking = await formatBookingResponse(bookingIdentifier, ownerDriverId);

  // Try refreshing route from OSRM if it wasn't available at allocation time
  if (!booking.route.available) {
    const fresh = await calculateDrivingRoute({
      originLat: booking.origin.latitude,
      originLng: booking.origin.longitude,
      destLat: booking.parkingLot.latitude,
      destLng: booking.parkingLot.longitude,
      corridorName: booking.parkingLot.corridorName,
    });

    if (fresh.available) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: {
          routeAvailable: true,
          routeDistanceKm: fresh.distanceKm,
          routeDurationMin: fresh.durationMin,
          routeGeometry: fresh.geometry as unknown as Prisma.InputJsonValue,
          routeSummary: fresh.summary,
          routeSteps: fresh.steps as unknown as Prisma.InputJsonValue,
        },
      });
      return {
        bookingId: booking.id,
        bookingRef: booking.bookingRef,
        origin: booking.origin,
        destinationLot: {
          code: booking.parkingLot.code,
          name: booking.parkingLot.name,
          latitude: booking.parkingLot.latitude,
          longitude: booking.parkingLot.longitude,
          gateName: booking.parkingLot.gateName,
        },
        destinationGhat: booking.parkingZone,
        route: fresh,
      };
    }

    throw new AppError(
      503,
      'ROUTING_SERVICE_UNAVAILABLE',
      'OSRM routing service is currently unavailable. Please follow posted corridor signage.',
      {
        bookingRef: booking.bookingRef,
        origin: booking.origin,
        destinationLot: {
          code: booking.parkingLot.code,
          name: booking.parkingLot.name,
          latitude: booking.parkingLot.latitude,
          longitude: booking.parkingLot.longitude,
          gateName: booking.parkingLot.gateName,
        },
        error: fresh.error,
      }
    );
  }

  return {
    bookingId: booking.id,
    bookingRef: booking.bookingRef,
    origin: booking.origin,
    destinationLot: {
      code: booking.parkingLot.code,
      name: booking.parkingLot.name,
      latitude: booking.parkingLot.latitude,
      longitude: booking.parkingLot.longitude,
      gateName: booking.parkingLot.gateName,
    },
    destinationGhat: booking.parkingZone,
    route: booking.route,
  };
}

export async function cancelBooking(bookingIdentifier: string, ownerDriverId?: string) {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      bookingIdentifier
    );

  const cancelled = await prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findFirst({
      where: isUuid ? { id: bookingIdentifier } : { bookingRef: bookingIdentifier },
      include: { parkingLot: true },
    });

    if (!existing) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    }
    if (ownerDriverId && existing.driverId !== ownerDriverId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to cancel this booking.');
    }
    if (existing.status !== BookingStatus.RESERVED) {
      throw new AppError(
        409,
        'BOOKING_CANNOT_CANCEL',
        `Cannot cancel booking in ${existing.status} state.`
      );
    }

    const now = new Date();
    await tx.booking.update({
      where: { id: existing.id },
      data: { status: BookingStatus.CANCELLED, cancelledAt: now },
    });

    await tx.parkingSlot.update({
      where: { id: existing.parkingSlotId },
      data: { status: SlotStatus.AVAILABLE },
    });

    const lockedLots = await tx.$queryRaw<
      Array<{
        status: LotStatus;
        total_capacity: number;
        occupied_count: number;
        reserved_count: number;
        disabled_count: number;
      }>
    >`
      SELECT status, total_capacity, occupied_count, reserved_count, disabled_count
      FROM parking_lots
      WHERE id = ${existing.parkingLotId}::uuid
      FOR UPDATE
    `;
    const lotRow = lockedLots[0];
    const nextReserved = Math.max(0, (lotRow?.reserved_count ?? 1) - 1);
    const nextStatus = lotRow
      ? computeLotStatusFromCounts(
          lotRow.status === LotStatus.FULL ? LotStatus.OPERATIONAL : lotRow.status,
          lotRow.occupied_count,
          nextReserved,
          lotRow.disabled_count,
          lotRow.total_capacity
        )
      : LotStatus.OPERATIONAL;

    await tx.parkingLot.update({
      where: { id: existing.parkingLotId },
      data: { reservedCount: nextReserved, status: nextStatus },
    });

    await tx.qRPass.updateMany({
      where: { bookingId: existing.id },
      data: { status: QRPassStatus.REVOKED },
    });

    return { id: existing.id, lotCode: existing.parkingLot.code };
  });

  await cacheDelete('parking:lots:all');
  const formatted = await formatBookingResponse(cancelled.id, ownerDriverId);
  emitRealtimeEvent(
    'booking:updated',
    {
      bookingId: formatted.id,
      bookingRef: formatted.bookingRef,
      status: formatted.status,
      qrStatus: formatted.qrPass?.status ?? null,
    },
    [`booking:${formatted.bookingRef}`, `driver:${formatted.driver.id}`]
  );
  emitRealtimeEvent('lot:updated', { lotCode: cancelled.lotCode });

  return formatted;
}
