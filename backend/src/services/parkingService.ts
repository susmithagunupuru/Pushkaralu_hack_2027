import { SlotStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheGetJson, cacheSetJson } from '../config/redis.js';
import { toFrontendVehicleType, toTrafficString } from '../utils/vehicleMapping.js';

export async function listParkingLots() {
  const cached = await cacheGetJson<Awaited<ReturnType<typeof fetchParkingLotsFromDb>>>(
    'parking:lots:all'
  );
  if (cached) return cached;

  const data = await fetchParkingLotsFromDb();
  await cacheSetJson('parking:lots:all', data);
  return data;
}

async function fetchParkingLotsFromDb() {
  const lots = await prisma.parkingLot.findMany({
    orderBy: { code: 'asc' },
    include: {
      zone: true,
      _count: {
        select: {
          slots: { where: { status: SlotStatus.AVAILABLE } },
        },
      },
    },
  });

  return lots.map((lot) => ({
    id: lot.id,
    code: lot.code,
    name: lot.name,
    zoneId: lot.zoneId,
    zoneName: lot.zone.name,
    associatedGhat: lot.associatedGhat,
    allowedVehicleTypes: lot.allowedVehicleTypes.map(toFrontendVehicleType),
    totalCapacity: lot.totalCapacity,
    occupiedCount: lot.occupiedCount,
    reservedCount: lot.reservedCount,
    disabledCount: lot.disabledCount,
    availableSlots: lot._count.slots,
    distanceToGhatKm: lot.distanceToGhatKm,
    shuttleFreqMin: lot.shuttleFreqMin,
    gateName: lot.gateName,
    shuttleBay: lot.shuttleBay,
    corridorId: lot.corridorId,
    corridorName: lot.corridorName,
    trafficCongestionLevel: toTrafficString(lot.trafficCongestionLevel),
    trafficDataSource: lot.trafficDataSource,
    roadAccessibilityScore: lot.roadAccessibilityScore,
    status: lot.status,
    latitude: lot.latitude,
    longitude: lot.longitude,
  }));
}

export async function listGhatZones() {
  const zones = await prisma.parkingZone.findMany({
    orderBy: { ghatName: 'asc' },
    include: {
      lots: {
        include: {
          _count: {
            select: {
              slots: { where: { status: SlotStatus.AVAILABLE } },
            },
          },
        },
      },
    },
  });

  return zones.map((z) => {
    const totalCapacity = z.lots.reduce((acc, l) => acc + l.totalCapacity, 0);
    const availableSlots = z.lots.reduce((acc, l) => acc + l._count.slots, 0);
    const minDistanceKm = z.lots.length
      ? Math.min(...z.lots.map((l) => l.distanceToGhatKm))
      : null;
    const minShuttleFreqMin = z.lots.length
      ? Math.min(...z.lots.map((l) => l.shuttleFreqMin))
      : null;
    return {
      id: z.id,
      code: z.code,
      name: z.name,
      ghatName: z.ghatName,
      location: z.location,
      crowdStatus: z.crowdStatus,
      latitude: z.latitude,
      longitude: z.longitude,
      lotCount: z.lots.length,
      totalCapacity,
      availableSlots,
      associatedParkingNames: z.lots.map((l) => l.name).join(', '),
      minDistanceKm,
      minShuttleFreqMin,
    };
  });
}
