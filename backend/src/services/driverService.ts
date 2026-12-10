import { BookingStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import {
  normalizeMobileNumber,
  normalizeVehicleNumber,
  resolveOriginLocation,
  toFrontendVehicleType,
  toPrismaVehicleType,
} from '../utils/vehicleMapping.js';
import type { RegisterDriverDto } from '../validators/driverValidators.js';

export async function registerDriverAndVehicle(
  input: RegisterDriverDto,
  authenticatedDriverId: string
) {
  const cleanVehicleNumber = normalizeVehicleNumber(input.vehicleNumber);
  const prismaVehicleType = toPrismaVehicleType(input.vehicleType);
  const origin = resolveOriginLocation(
    input.currentLocation,
    input.originLat,
    input.originLng
  );

  // Load authenticated driver strictly from req.auth identity
  const authenticatedDriver = await prisma.driver.findUnique({
    where: { id: authenticatedDriverId },
  });
  if (!authenticatedDriver) {
    throw new AppError(404, 'DRIVER_NOT_FOUND', 'Authenticated driver record not found.');
  }

  // If mobileNumber was also provided in the registration form, ensure it matches the verified session
  if (input.mobileNumber) {
    const cleanInputMobile = normalizeMobileNumber(input.mobileNumber);
    if (cleanInputMobile !== authenticatedDriver.mobileNumber) {
      throw new AppError(
        403,
        'MOBILE_MISMATCH',
        'Mobile number does not match the authenticated driver session.'
      );
    }
  }

  // Verify destination ghat exists in database
  const zone = await prisma.parkingZone.findUnique({
    where: { ghatName: input.destinationGhat },
  });
  if (!zone) {
    throw new AppError(
      400,
      'INVALID_DESTINATION_GHAT',
      `Destination ghat "${input.destinationGhat}" is not configured.`
    );
  }

  // Prevent vehicleNumber registration from reassigning or probing another driver's existing vehicle
  const existingVehicle = await prisma.vehicle.findUnique({
    where: { vehicleNumber: cleanVehicleNumber },
    include: {
      bookings: {
        where: {
          status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
        },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  if (existingVehicle && existingVehicle.driverId !== authenticatedDriver.id) {
    throw new AppError(
      409,
      'VEHICLE_OWNERSHIP_CONFLICT',
      `Vehicle ${cleanVehicleNumber} is already registered to another driver account.`
    );
  }

  if (existingVehicle && existingVehicle.bookings.length > 0) {
    const active = existingVehicle.bookings[0];
    throw new AppError(
      409,
      'ACTIVE_BOOKING_EXISTS',
      `Vehicle ${cleanVehicleNumber} already has an active parking pass (${active.bookingRef}).`,
      {
        activeBookingId: active.id,
        activeBookingRef: active.bookingRef,
        status: active.status,
      }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const driver = await tx.driver.update({
      where: { id: authenticatedDriver.id },
      data: {
        preferredLanguage: input.preferredLanguage,
      },
    });

    const lockedExisting = await tx.vehicle.findUnique({
      where: { vehicleNumber: cleanVehicleNumber },
    });

    if (lockedExisting && lockedExisting.driverId !== driver.id) {
      throw new AppError(
        409,
        'VEHICLE_OWNERSHIP_CONFLICT',
        `Vehicle ${cleanVehicleNumber} is already registered to another driver account.`
      );
    }

    const vehicle = lockedExisting
      ? await tx.vehicle.update({
          where: { id: lockedExisting.id },
          data: {
            vehicleType: prismaVehicleType,
            defaultPassengers: input.passengers,
          },
        })
      : await tx.vehicle.create({
          data: {
            driverId: driver.id,
            vehicleNumber: cleanVehicleNumber,
            vehicleType: prismaVehicleType,
            defaultPassengers: input.passengers,
          },
        });

    return { driver, vehicle };
  });

  return {
    driver: {
      id: result.driver.id,
      mobileNumber: result.driver.mobileNumber,
      preferredLanguage: result.driver.preferredLanguage,
      createdAt: result.driver.createdAt,
    },
    vehicle: {
      id: result.vehicle.id,
      driverId: result.vehicle.driverId,
      vehicleNumber: result.vehicle.vehicleNumber,
      vehicleType: toFrontendVehicleType(result.vehicle.vehicleType),
      passengers: result.vehicle.defaultPassengers,
      createdAt: result.vehicle.createdAt,
    },
    destinationGhat: input.destinationGhat,
    passengers: input.passengers,
    origin,
  };
}

export async function getDriverById(driverId: string) {
  const driver = await prisma.driver.findUnique({
    where: { id: driverId },
    include: {
      vehicles: true,
      bookings: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          parkingLot: true,
          parkingSlot: true,
          parkingZone: true,
          vehicle: true,
          qrPass: {
            select: {
              id: true,
              tokenId: true,
              status: true,
              expiresAt: true,
              usedAt: true,
            },
          },
        },
      },
    },
  });

  if (!driver) {
    throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver record not found.');
  }

  return {
    id: driver.id,
    mobileNumber: driver.mobileNumber,
    preferredLanguage: driver.preferredLanguage,
    createdAt: driver.createdAt,
    vehicles: driver.vehicles.map((v) => ({
      id: v.id,
      vehicleNumber: v.vehicleNumber,
      vehicleType: toFrontendVehicleType(v.vehicleType),
      defaultPassengers: v.defaultPassengers,
    })),
    bookings: driver.bookings.map((b) => ({
      id: b.id,
      bookingRef: b.bookingRef,
      status: b.status,
      destinationGhat: b.destinationGhat,
      parkingZoneName: b.parkingZone.name,
      parkingLotCode: b.parkingLot.code,
      parkingLotName: b.parkingLot.name,
      slotCode: b.parkingSlot.code,
      vehicleNumber: b.vehicle.vehicleNumber,
      vehicleType: toFrontendVehicleType(b.vehicle.vehicleType),
      passengers: b.passengers,
      allocatedAt: b.allocatedAt,
      qrStatus: b.qrPass?.status ?? null,
    })),
  };
}

export async function getDriverBookingHistory(
  driverId: string,
  options: {
    page: number;
    limit: number;
    status?: BookingStatus;
  }
) {
  const driver = await prisma.driver.findUnique({
    where: { id: driverId },
    select: { id: true },
  });
  if (!driver) {
    throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver record not found.');
  }

  const page = Math.max(1, options.page);
  const limit = Math.min(50, Math.max(1, options.limit));
  const where = {
    driverId,
    ...(options.status ? { status: options.status } : {}),
  };

  const [total, bookings] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        vehicle: true,
        parkingZone: true,
        parkingLot: true,
        parkingSlot: true,
        qrPass: {
          select: {
            id: true,
            tokenId: true,
            status: true,
            expiresAt: true,
            usedAt: true,
          },
        },
      },
    }),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    items: bookings.map((b) => ({
      id: b.id,
      bookingRef: b.bookingRef,
      status: b.status,
      vehicleNumber: b.vehicle.vehicleNumber,
      vehicleType: toFrontendVehicleType(b.vehicle.vehicleType),
      passengers: b.passengers,
      destinationGhat: b.destinationGhat,
      parkingZoneName: b.parkingZone.name,
      parkingLotCode: b.parkingLot.code,
      parkingLotName: b.parkingLot.name,
      slotCode: b.parkingSlot.code,
      gateName: b.parkingLot.gateName,
      shuttleBay: b.parkingLot.shuttleBay,
      distanceToGhatKm: b.parkingLot.distanceToGhatKm,
      routeDistanceKm: b.routeDistanceKm,
      routeDurationMin: b.routeDurationMin,
      qrStatus: b.qrPass?.status ?? null,
      qrExpiresAt: b.qrPass?.expiresAt ?? null,
      createdAt: b.createdAt,
      allocatedAt: b.allocatedAt,
      entryTime: b.entryTime,
      exitTime: b.exitTime,
      cancelledAt: b.cancelledAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}
