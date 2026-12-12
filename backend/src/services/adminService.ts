import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import {
  BookingStatus,
  LotStatus,
  Prisma,
  SlotStatus,
  StaffRole,
} from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { cacheDelete } from '../config/redis.js';
import { emitRealtimeEvent } from '../realtime/socket.js';
import { AppError } from '../utils/errors.js';
import {
  normalizeMobileNumber,
  toFrontendVehicleType,
  toTrafficString,
} from '../utils/vehicleMapping.js';
import type {
  AdminBookingsQueryDto,
  AdminLoginDto,
  CreateStaffDto,
  UpdateLotStatusDto,
  UpdateStaffDto,
} from '../validators/adminValidators.js';

export interface AdminProfileDto {
  id: string;
  staffCode: string;
  username: string;
  email: string | null;
  name: string;
  role: 'ADMIN';
}

export interface AdminAuthResult {
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
  admin: AdminProfileDto;
}

export interface AdminStaffDto {
  id: string;
  staffCode: string;
  username: string;
  email: string | null;
  mobileNumber: string;
  name: string;
  role: 'GATE_OPERATOR';
  isActive: boolean;
  assignedLotId: string | null;
  assignedLotCode: string | null;
  assignedLotName: string | null;
  assignedZoneCode: string | null;
  assignedZoneName: string | null;
  assignedGateName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const staffSafeSelect = {
  id: true,
  staffCode: true,
  username: true,
  email: true,
  mobileNumber: true,
  name: true,
  role: true,
  isActive: true,
  assignedLotId: true,
  assignedGateName: true,
  createdAt: true,
  updatedAt: true,
  assignedLot: {
    select: {
      id: true,
      code: true,
      name: true,
      gateName: true,
      zone: {
        select: {
          code: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.StaffSelect;

type StaffSafeRow = Prisma.StaffGetPayload<{ select: typeof staffSafeSelect }>;

function toAdminStaffDto(row: StaffSafeRow): AdminStaffDto {
  return {
    id: row.id,
    staffCode: row.staffCode,
    username: row.username,
    email: row.email,
    mobileNumber: row.mobileNumber,
    name: row.name,
    role: 'GATE_OPERATOR',
    isActive: row.isActive,
    assignedLotId: row.assignedLotId,
    assignedLotCode: row.assignedLot?.code ?? null,
    assignedLotName: row.assignedLot?.name ?? null,
    assignedZoneCode: row.assignedLot?.zone.code ?? null,
    assignedZoneName: row.assignedLot?.zone.name ?? null,
    assignedGateName:
      row.assignedGateName ?? row.assignedLot?.gateName ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Authenticates an Admin account via username, email, or staffCode + bcrypt password
 * and issues a signed ADMIN JWT.
 */
export async function loginAdmin(input: AdminLoginDto): Promise<AdminAuthResult> {
  const trimmed = input.identifier.trim();
  const lower = trimmed.toLowerCase();
  const upper = trimmed.toUpperCase();

  const user = await prisma.staff.findFirst({
    where: {
      OR: [
        { username: lower },
        { email: lower },
        { staffCode: upper },
      ],
    },
  });

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid admin credentials.');
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid admin credentials.');
  }

  if (!user.isActive) {
    throw new AppError(403, 'ADMIN_INACTIVE', 'This administrator account is inactive.');
  }

  if (user.role !== StaffRole.ADMIN) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Role '${user.role}' is not authorized to access the Admin Portal.`
    );
  }

  const ttlSeconds = Math.max(60, Math.round(env.ADMIN_JWT_TTL_HOURS * 3600));
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  const token = jwt.sign(
    {
      sub: user.id,
      role: 'ADMIN',
      staffCode: user.staffCode,
      staffName: user.name,
      mobileNumber: user.mobileNumber,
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
    admin: {
      id: user.id,
      staffCode: user.staffCode,
      username: user.username,
      email: user.email,
      name: user.name,
      role: 'ADMIN',
    },
  };
}

export async function getAdminProfile(adminId: string): Promise<AdminProfileDto> {
  const user = await prisma.staff.findUnique({
    where: { id: adminId },
    select: {
      id: true,
      staffCode: true,
      username: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
    },
  });

  if (!user) {
    throw new AppError(404, 'ADMIN_NOT_FOUND', 'Administrator account not found.');
  }
  if (!user.isActive) {
    throw new AppError(403, 'ADMIN_INACTIVE', 'This administrator account is inactive.');
  }
  if (user.role !== StaffRole.ADMIN) {
    throw new AppError(403, 'FORBIDDEN', 'Only ADMIN users can access this resource.');
  }

  return {
    id: user.id,
    staffCode: user.staffCode,
    username: user.username,
    email: user.email,
    name: user.name,
    role: 'ADMIN',
  };
}

/**
 * Fetches live operational KPIs directly from PostgreSQL without synthetic numbers.
 */
export async function getAdminDashboardSummary() {
  const [lots, bookingCounts, activeStaffCount] = await Promise.all([
    prisma.parkingLot.findMany({
      select: {
        id: true,
        status: true,
        totalCapacity: true,
        occupiedCount: true,
        reservedCount: true,
        disabledCount: true,
        _count: {
          select: {
            slots: { where: { status: SlotStatus.AVAILABLE } },
          },
        },
      },
    }),
    prisma.booking.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.staff.count({
      where: { role: StaffRole.GATE_OPERATOR, isActive: true },
    }),
  ]);

  let totalCapacity = 0;
  let availableSlots = 0;
  let occupiedSlots = 0;
  let reservedSlots = 0;
  let operationalLots = 0;
  let closedLots = 0;
  let maintenanceLots = 0;
  let fullLots = 0;

  for (const lot of lots) {
    totalCapacity += Math.max(0, lot.totalCapacity);
    occupiedSlots += Math.max(0, lot.occupiedCount);
    reservedSlots += Math.max(0, lot.reservedCount);
    availableSlots += Math.max(0, lot._count.slots);

    if (lot.status === LotStatus.OPERATIONAL || lot.status === LotStatus.NEAR_FULL) {
      operationalLots += 1;
    } else if (lot.status === LotStatus.CLOSED) {
      closedLots += 1;
    } else if (lot.status === LotStatus.MAINTENANCE) {
      maintenanceLots += 1;
    } else if (lot.status === LotStatus.FULL) {
      fullLots += 1;
    }
  }

  const bookingByStatus = new Map<BookingStatus, number>();
  for (const row of bookingCounts) {
    bookingByStatus.set(row.status, row._count._all);
  }

  const reservedBookings = bookingByStatus.get(BookingStatus.RESERVED) ?? 0;
  const occupiedBookings = bookingByStatus.get(BookingStatus.OCCUPIED) ?? 0;
  const completedBookings = bookingByStatus.get(BookingStatus.COMPLETED) ?? 0;
  const cancelledBookings = bookingByStatus.get(BookingStatus.CANCELLED) ?? 0;

  return {
    totalParkingLots: lots.length,
    totalCapacity,
    availableSlots,
    occupiedSlots,
    reservedSlots,
    activeBookings: reservedBookings + occupiedBookings,
    reservedBookings,
    occupiedBookings,
    completedBookings,
    cancelledBookings,
    operationalLots,
    closedLots,
    maintenanceLots,
    fullLots,
    activeStaffCount,
    fetchedAt: new Date().toISOString(),
  };
}

export async function listAdminStaff(): Promise<AdminStaffDto[]> {
  const rows = await prisma.staff.findMany({
    where: { role: StaffRole.GATE_OPERATOR },
    select: staffSafeSelect,
    orderBy: [{ staffCode: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map(toAdminStaffDto);
}

export async function createStaffOperator(
  input: CreateStaffDto
): Promise<AdminStaffDto> {
  const lot = await prisma.parkingLot.findUnique({
    where: { id: input.assignedLotId },
    select: { id: true, code: true, gateName: true },
  });
  if (!lot) {
    throw new AppError(404, 'LOT_NOT_FOUND', 'Assigned parking lot was not found.');
  }

  const cleanUsername = input.username.trim().toLowerCase();
  const cleanEmail = input.email?.trim() ? input.email.trim().toLowerCase() : null;
  const cleanMobile = normalizeMobileNumber(input.mobileNumber);
  const generatedCode = `GSP-STF-${lot.code}-${crypto.randomInt(100, 999)}`;
  const cleanStaffCode = (input.staffCode?.trim() || generatedCode).toUpperCase();

  const existing = await prisma.staff.findFirst({
    where: {
      OR: [
        { username: cleanUsername },
        { staffCode: cleanStaffCode },
        { mobileNumber: cleanMobile },
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ],
    },
    select: { username: true, staffCode: true, mobileNumber: true, email: true },
  });

  if (existing) {
    throw new AppError(
      409,
      'STAFF_ALREADY_EXISTS',
      'A staff account with the same username, staff code, email, or mobile number already exists.'
    );
  }

  const passwordHash = await bcrypt.hash(input.password, 10);

  const created = await prisma.staff.create({
    data: {
      staffCode: cleanStaffCode,
      username: cleanUsername,
      email: cleanEmail,
      mobileNumber: cleanMobile,
      name: input.name.trim(),
      passwordHash,
      role: StaffRole.GATE_OPERATOR,
      assignedLotId: lot.id,
      assignedGateName: input.assignedGateName?.trim() || lot.gateName,
      isActive: true,
    },
    select: staffSafeSelect,
  });

  return toAdminStaffDto(created);
}

export async function updateStaffOperator(
  staffId: string,
  input: UpdateStaffDto
): Promise<AdminStaffDto> {
  const existing = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, role: true, assignedLotId: true },
  });

  if (!existing) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff operator account not found.');
  }

  if (existing.role !== StaffRole.GATE_OPERATOR) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only GATE_OPERATOR accounts can be modified from Staff Management.'
    );
  }

  let nextAssignedGateName: string | null | undefined =
    input.assignedGateName !== undefined
      ? input.assignedGateName?.trim() || null
      : undefined;

  if (input.assignedLotId !== undefined) {
    if (input.assignedLotId === null) {
      if (input.assignedGateName === undefined) {
        nextAssignedGateName = null;
      }
    } else {
      const targetLot = await prisma.parkingLot.findUnique({
        where: { id: input.assignedLotId },
        select: { id: true, gateName: true },
      });
      if (!targetLot) {
        throw new AppError(404, 'LOT_NOT_FOUND', 'Target parking lot was not found.');
      }
      if (input.assignedGateName === undefined) {
        nextAssignedGateName = targetLot.gateName;
      }
    }
  }

  const updated = await prisma.staff.update({
    where: { id: staffId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.assignedLotId !== undefined
        ? { assignedLotId: input.assignedLotId }
        : {}),
      ...(nextAssignedGateName !== undefined
        ? { assignedGateName: nextAssignedGateName }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    select: staffSafeSelect,
  });

  return toAdminStaffDto(updated);
}

export async function resetStaffPassword(
  staffId: string,
  newPassword: string
): Promise<{ id: string; username: string; staffCode: string }> {
  const existing = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, role: true, username: true, staffCode: true },
  });

  if (!existing) {
    throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff operator account not found.');
  }

  if (existing.role !== StaffRole.GATE_OPERATOR) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only GATE_OPERATOR passwords can be reset from Staff Management.'
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.staff.update({
    where: { id: staffId },
    data: { passwordHash },
  });

  return {
    id: existing.id,
    username: existing.username,
    staffCode: existing.staffCode,
  };
}

export async function listAdminParking() {
  const [zones, lots] = await Promise.all([
    prisma.parkingZone.findMany({
      orderBy: { ghatName: 'asc' },
      include: {
        lots: {
          select: {
            id: true,
            status: true,
            totalCapacity: true,
            occupiedCount: true,
            reservedCount: true,
            _count: {
              select: {
                slots: { where: { status: SlotStatus.AVAILABLE } },
              },
            },
          },
        },
      },
    }),
    prisma.parkingLot.findMany({
      orderBy: { code: 'asc' },
      include: {
        zone: {
          select: {
            id: true,
            code: true,
            name: true,
            ghatName: true,
          },
        },
        _count: {
          select: {
            slots: { where: { status: SlotStatus.AVAILABLE } },
            bookings: {
              where: {
                status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    zones: zones.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name,
      ghatName: z.ghatName,
      location: z.location,
      crowdStatus: z.crowdStatus,
      lotCount: z.lots.length,
      totalCapacity: z.lots.reduce((sum, l) => sum + Math.max(0, l.totalCapacity), 0),
      occupiedCount: z.lots.reduce((sum, l) => sum + Math.max(0, l.occupiedCount), 0),
      reservedCount: z.lots.reduce((sum, l) => sum + Math.max(0, l.reservedCount), 0),
      availableSlots: z.lots.reduce((sum, l) => sum + Math.max(0, l._count.slots), 0),
    })),
    lots: lots.map((lot) => ({
      id: lot.id,
      code: lot.code,
      name: lot.name,
      zoneId: lot.zoneId,
      zoneCode: lot.zone.code,
      zoneName: lot.zone.name,
      associatedGhat: lot.associatedGhat,
      gateName: lot.gateName,
      shuttleBay: lot.shuttleBay,
      allowedVehicleTypes: lot.allowedVehicleTypes.map(toFrontendVehicleType),
      totalCapacity: Math.max(0, lot.totalCapacity),
      occupiedCount: Math.max(0, lot.occupiedCount),
      reservedCount: Math.max(0, lot.reservedCount),
      disabledCount: Math.max(0, lot.disabledCount),
      availableSlots: Math.max(0, lot._count.slots),
      activeBookingsCount: lot._count.bookings,
      trafficCongestionLevel: toTrafficString(lot.trafficCongestionLevel),
      status: lot.status,
      updatedAt: lot.updatedAt,
    })),
  };
}

function computeReopenedStatus(
  occupiedCount: number,
  reservedCount: number,
  disabledCount: number,
  totalCapacity: number
): LotStatus {
  const safeCapacity = Math.max(0, totalCapacity);
  const used = Math.max(0, occupiedCount) + Math.max(0, reservedCount) + Math.max(0, disabledCount);
  if (safeCapacity === 0 || used >= safeCapacity) {
    return LotStatus.FULL;
  }
  if (used / safeCapacity >= 0.85) {
    return LotStatus.NEAR_FULL;
  }
  return LotStatus.OPERATIONAL;
}

export async function updateParkingLotStatus(
  lotId: string,
  targetStatus: UpdateLotStatusDto['status']
) {
  const lot = await prisma.parkingLot.findUnique({
    where: { id: lotId },
    include: {
      zone: { select: { id: true, code: true, name: true } },
      _count: {
        select: {
          slots: { where: { status: SlotStatus.AVAILABLE } },
          bookings: {
            where: {
              status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
            },
          },
        },
      },
    },
  });

  if (!lot) {
    throw new AppError(404, 'LOT_NOT_FOUND', 'Parking lot was not found.');
  }

  if (lot.totalCapacity < 0) {
    throw new AppError(
      409,
      'INVALID_CAPACITY',
      `Parking lot ${lot.code} has negative capacity and cannot be updated.`
    );
  }

  // Never silently mutate occupancy counters; derive true open status when reopening.
  const nextStatus: LotStatus =
    targetStatus === 'OPERATIONAL'
      ? computeReopenedStatus(
          lot.occupiedCount,
          lot.reservedCount,
          lot.disabledCount,
          lot.totalCapacity
        )
      : targetStatus === 'CLOSED'
        ? LotStatus.CLOSED
        : LotStatus.MAINTENANCE;

  const updated = await prisma.parkingLot.update({
    where: { id: lot.id },
    data: { status: nextStatus },
    include: {
      zone: { select: { id: true, code: true, name: true } },
      _count: {
        select: {
          slots: { where: { status: SlotStatus.AVAILABLE } },
          bookings: {
            where: {
              status: { in: [BookingStatus.RESERVED, BookingStatus.OCCUPIED] },
            },
          },
        },
      },
    },
  });

  await cacheDelete('parking:lots:all');
  emitRealtimeEvent('lot:updated', { lotCode: updated.code });

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    zoneId: updated.zoneId,
    zoneCode: updated.zone.code,
    zoneName: updated.zone.name,
    associatedGhat: updated.associatedGhat,
    gateName: updated.gateName,
    shuttleBay: updated.shuttleBay,
    allowedVehicleTypes: updated.allowedVehicleTypes.map(toFrontendVehicleType),
    totalCapacity: Math.max(0, updated.totalCapacity),
    occupiedCount: Math.max(0, updated.occupiedCount),
    reservedCount: Math.max(0, updated.reservedCount),
    disabledCount: Math.max(0, updated.disabledCount),
    availableSlots: Math.max(0, updated._count.slots),
    activeBookingsCount: updated._count.bookings,
    trafficCongestionLevel: toTrafficString(updated.trafficCongestionLevel),
    status: updated.status,
    updatedAt: updated.updatedAt,
  };
}

export async function listAdminBookings(query: AdminBookingsQueryDto) {
  const { page, limit, status, search } = query;
  const skip = (page - 1) * limit;
  const trimmedSearch = search?.trim();

  const where: Prisma.BookingWhereInput = {
    ...(status ? { status: status as BookingStatus } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { bookingRef: { contains: trimmedSearch, mode: 'insensitive' } },
            {
              vehicle: {
                vehicleNumber: { contains: trimmedSearch, mode: 'insensitive' },
              },
            },
          ],
        }
      : {}),
  };

  const [total, bookings] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        bookingRef: true,
        status: true,
        passengers: true,
        destinationGhat: true,
        allocatedAt: true,
        entryTime: true,
        exitTime: true,
        cancelledAt: true,
        createdAt: true,
        vehicle: {
          select: {
            vehicleNumber: true,
            vehicleType: true,
          },
        },
        parkingZone: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        parkingLot: {
          select: {
            id: true,
            code: true,
            name: true,
            gateName: true,
          },
        },
        parkingSlot: {
          select: {
            id: true,
            code: true,
            slotLabel: true,
          },
        },
      },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: bookings.map((b) => ({
      id: b.id,
      bookingRef: b.bookingRef,
      status: b.status,
      vehicleNumber: b.vehicle.vehicleNumber,
      vehicleType: toFrontendVehicleType(b.vehicle.vehicleType),
      passengers: b.passengers,
      destinationGhat: b.destinationGhat,
      parkingZone: b.parkingZone,
      parkingLot: b.parkingLot,
      parkingSlot: b.parkingSlot,
      allocatedAt: b.allocatedAt,
      entryTime: b.entryTime,
      exitTime: b.exitTime,
      cancelledAt: b.cancelledAt,
      createdAt: b.createdAt,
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
