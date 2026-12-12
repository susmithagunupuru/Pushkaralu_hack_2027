import 'dotenv/config';
import bcrypt from 'bcrypt';
import {
  LotStatus,
  PrismaClient,
  SlotStatus,
  StaffRole,
  TrafficLevel,
  VehicleType,
} from '@prisma/client';

const prisma = new PrismaClient();

interface SeedZone {
  code: string;
  name: string;
  ghatName: string;
  location: string;
  crowdStatus: string;
  latitude: number;
  longitude: number;
}

interface SeedLot {
  code: string;
  zoneCode: string;
  name: string;
  associatedGhat: string;
  allowedVehicleTypes: VehicleType[];
  slotCount: number;
  occupiedTarget: number;
  reservedTarget: number;
  disabledTarget: number;
  distanceToGhatKm: number;
  shuttleFreqMin: number;
  gateName: string;
  shuttleBay: string;
  corridorId: string;
  corridorName: string;
  trafficCongestionLevel: TrafficLevel;
  roadAccessibilityScore: number;
  status: LotStatus;
  latitude: number;
  longitude: number;
}

const ZONES: SeedZone[] = [
  {
    code: 'ghat-pushkar',
    name: 'Pushkar Ghat Zone',
    ghatName: 'Pushkar Ghat',
    location: 'Rajahmundry East',
    crowdStatus: 'Moderate-High',
    latitude: 17.0005,
    longitude: 81.7689,
  },
  {
    code: 'ghat-koti',
    name: 'Kotilingala Ghat Zone',
    ghatName: 'Kotilingala Ghat',
    location: 'Rajahmundry North',
    crowdStatus: 'Congested',
    latitude: 17.0156,
    longitude: 81.7704,
  },
  {
    code: 'ghat-saraswati',
    name: 'Saraswati Ghat Zone',
    ghatName: 'Saraswati Ghat',
    location: 'Rajahmundry Central',
    crowdStatus: 'Smooth',
    latitude: 17.0059,
    longitude: 81.7695,
  },
  {
    code: 'ghat-gowthami',
    name: 'Gowthami Ghat Zone',
    ghatName: 'Gowthami Ghat',
    location: 'Kovvur West Bank',
    crowdStatus: 'Smooth',
    latitude: 17.0072,
    longitude: 81.7375,
  },
  {
    code: 'ghat-markandeya',
    name: 'Markandeya Ghat Zone',
    ghatName: 'Markandeya Ghat',
    location: 'Rajahmundry South',
    crowdStatus: 'Smooth',
    latitude: 16.9935,
    longitude: 81.7712,
  },
];

const LOTS: SeedLot[] = [
  {
    code: 'P1',
    zoneCode: 'ghat-pushkar',
    name: 'Pushkar Ghat Sector A',
    associatedGhat: 'Pushkar Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.TWO_WHEELER, VehicleType.SUV],
    slotCount: 30,
    occupiedTarget: 12,
    reservedTarget: 2,
    disabledTarget: 1,
    distanceToGhatKm: 1.1,
    shuttleFreqMin: 4,
    gateName: 'Stadium Road Gate 1',
    shuttleBay: 'Free Shuttle Bay 2',
    corridorId: 'road-stadium',
    corridorName: 'Stadium Road (to Sector A)',
    trafficCongestionLevel: TrafficLevel.MODERATE,
    roadAccessibilityScore: 0.96,
    status: LotStatus.OPERATIONAL,
    latitude: 17.0038,
    longitude: 81.7805,
  },
  {
    code: 'P2',
    zoneCode: 'ghat-pushkar',
    name: 'Pushkar Ghat Sector B',
    associatedGhat: 'Pushkar Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.SUV, VehicleType.VAN, VehicleType.OTHER],
    slotCount: 30,
    occupiedTarget: 10,
    reservedTarget: 2,
    disabledTarget: 0,
    distanceToGhatKm: 1.4,
    shuttleFreqMin: 4,
    gateName: 'Arts College Gate 2',
    shuttleBay: 'Shuttle Bay 3',
    corridorId: 'road-stadium',
    corridorName: 'Stadium Road (to Sector B)',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.95,
    status: LotStatus.OPERATIONAL,
    latitude: 17.0018,
    longitude: 81.7865,
  },
  {
    code: 'P3',
    zoneCode: 'ghat-koti',
    name: 'Kotilingala North P3',
    associatedGhat: 'Kotilingala Ghat',
    allowedVehicleTypes: [VehicleType.BUS, VehicleType.VAN, VehicleType.SUV, VehicleType.CAR],
    slotCount: 30,
    occupiedTarget: 22,
    reservedTarget: 4,
    disabledTarget: 0,
    distanceToGhatKm: 1.5,
    shuttleFreqMin: 3,
    gateName: 'North Ring Gate 1',
    shuttleBay: 'Shuttle Bay 1',
    corridorId: 'road-koti',
    corridorName: 'Kotilingala Main Road',
    trafficCongestionLevel: TrafficLevel.HEAVY,
    roadAccessibilityScore: 0.85,
    status: LotStatus.NEAR_FULL,
    latitude: 17.0221,
    longitude: 81.7768,
  },
  {
    code: 'P4',
    zoneCode: 'ghat-saraswati',
    name: 'Saraswati Riverfront P4',
    associatedGhat: 'Saraswati Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.TWO_WHEELER, VehicleType.SUV],
    slotCount: 25,
    occupiedTarget: 10,
    reservedTarget: 2,
    disabledTarget: 0,
    distanceToGhatKm: 0.8,
    shuttleFreqMin: 5,
    gateName: 'Godavari Bund Gate 3',
    shuttleBay: 'Shuttle Bay 1',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Bypass',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.98,
    status: LotStatus.OPERATIONAL,
    latitude: 17.0068,
    longitude: 81.7735,
  },
  {
    code: 'P5',
    zoneCode: 'ghat-gowthami',
    name: 'Kovvur West Hub P5',
    associatedGhat: 'Gowthami Ghat',
    allowedVehicleTypes: [
      VehicleType.CAR,
      VehicleType.TWO_WHEELER,
      VehicleType.SUV,
      VehicleType.VAN,
      VehicleType.BUS,
      VehicleType.OTHER,
    ],
    slotCount: 36,
    occupiedTarget: 8,
    reservedTarget: 2,
    disabledTarget: 0,
    distanceToGhatKm: 0.9,
    shuttleFreqMin: 5,
    gateName: 'Kovvur Bridge Gate 1',
    shuttleBay: 'Shuttle Bay 1',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Kovvur Bridge Corridor',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.98,
    status: LotStatus.OPERATIONAL,
    latitude: 17.0086,
    longitude: 81.7330,
  },
  {
    code: 'P6',
    zoneCode: 'ghat-markandeya',
    name: 'Markandeya East Annex P6',
    associatedGhat: 'Markandeya Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.TWO_WHEELER, VehicleType.VAN, VehicleType.SUV],
    slotCount: 25,
    occupiedTarget: 8,
    reservedTarget: 2,
    disabledTarget: 0,
    distanceToGhatKm: 1.2,
    shuttleFreqMin: 6,
    gateName: 'Aryapuram Gate 2',
    shuttleBay: 'Shuttle Bay 2',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Bypass',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.94,
    status: LotStatus.OPERATIONAL,
    latitude: 16.9945,
    longitude: 81.7798,
  },
  {
    code: 'P7',
    zoneCode: 'ghat-pushkar',
    name: 'Diwancheruvu Highway Hub P7',
    associatedGhat: 'Pushkar Ghat',
    allowedVehicleTypes: [VehicleType.BUS, VehicleType.VAN, VehicleType.CAR, VehicleType.SUV],
    slotCount: 30,
    occupiedTarget: 12,
    reservedTarget: 4,
    disabledTarget: 0,
    distanceToGhatKm: 3.4,
    shuttleFreqMin: 3,
    gateName: 'NH-16 Flyover Gate',
    shuttleBay: 'Express Shuttle Hub',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Bypass',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 1.0,
    status: LotStatus.OPERATIONAL,
    latitude: 17.0462,
    longitude: 81.8110,
  },
  {
    code: 'P8',
    zoneCode: 'ghat-koti',
    name: 'Morampudi Transit Lot P8',
    associatedGhat: 'Kotilingala Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.SUV, VehicleType.TWO_WHEELER, VehicleType.VAN],
    slotCount: 28,
    occupiedTarget: 14,
    reservedTarget: 3,
    disabledTarget: 0,
    distanceToGhatKm: 2.6,
    shuttleFreqMin: 4,
    gateName: 'Morampudi Gate 1',
    shuttleBay: 'Shuttle Bay 4',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Morampudi Corridor',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.96,
    status: LotStatus.OPERATIONAL,
    latitude: 16.9985,
    longitude: 81.8020,
  },
  {
    code: 'P9',
    zoneCode: 'ghat-markandeya',
    name: 'Dowleswaram Barrage Lot P9',
    associatedGhat: 'Markandeya Ghat',
    allowedVehicleTypes: [
      VehicleType.CAR,
      VehicleType.TWO_WHEELER,
      VehicleType.BUS,
      VehicleType.VAN,
      VehicleType.SUV,
    ],
    slotCount: 28,
    occupiedTarget: 12,
    reservedTarget: 3,
    disabledTarget: 0,
    distanceToGhatKm: 2.9,
    shuttleFreqMin: 5,
    gateName: 'Barrage Gate 1',
    shuttleBay: 'Barrage Shuttle Bay',
    corridorId: 'road-nh16',
    corridorName: 'Dowleswaram Barrage Road',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.92,
    status: LotStatus.OPERATIONAL,
    latitude: 16.9465,
    longitude: 81.7760,
  },
  {
    code: 'P10',
    zoneCode: 'ghat-saraswati',
    name: 'Vemagiri South Park P10',
    associatedGhat: 'Saraswati Ghat',
    allowedVehicleTypes: [VehicleType.CAR, VehicleType.SUV, VehicleType.VAN],
    slotCount: 24,
    occupiedTarget: 10,
    reservedTarget: 3,
    disabledTarget: 0,
    distanceToGhatKm: 2.2,
    shuttleFreqMin: 5,
    gateName: 'Vemagiri Gate 1',
    shuttleBay: 'Shuttle Bay 2',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Bypass',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.94,
    status: LotStatus.OPERATIONAL,
    latitude: 16.9685,
    longitude: 81.7885,
  },
  {
    code: 'P11',
    zoneCode: 'ghat-koti',
    name: 'Lalacheruvu Holding Zone P11',
    associatedGhat: 'Kotilingala Ghat',
    allowedVehicleTypes: [VehicleType.BUS, VehicleType.VAN, VehicleType.OTHER],
    slotCount: 24,
    occupiedTarget: 15,
    reservedTarget: 4,
    disabledTarget: 0,
    distanceToGhatKm: 3.1,
    shuttleFreqMin: 3,
    gateName: 'Lalacheruvu Ring Gate',
    shuttleBay: 'Heavy Bus Bay',
    corridorId: 'road-koti',
    corridorName: 'Kotilingala Main Road',
    trafficCongestionLevel: TrafficLevel.MODERATE,
    roadAccessibilityScore: 0.90,
    status: LotStatus.NEAR_FULL,
    latitude: 17.0320,
    longitude: 81.7925,
  },
  {
    code: 'P12',
    zoneCode: 'ghat-pushkar',
    name: 'Bommuru Outer Overflow P12',
    associatedGhat: 'Pushkar Ghat',
    allowedVehicleTypes: [
      VehicleType.CAR,
      VehicleType.TWO_WHEELER,
      VehicleType.SUV,
      VehicleType.VAN,
      VehicleType.BUS,
      VehicleType.OTHER,
    ],
    slotCount: 30,
    occupiedTarget: 16,
    reservedTarget: 5,
    disabledTarget: 0,
    distanceToGhatKm: 3.8,
    shuttleFreqMin: 4,
    gateName: 'Bommuru Bypass Gate',
    shuttleBay: 'Express Bay 1',
    corridorId: 'road-nh16',
    corridorName: 'NH-16 Bypass',
    trafficCongestionLevel: TrafficLevel.LOW,
    roadAccessibilityScore: 0.98,
    status: LotStatus.OPERATIONAL,
    latitude: 16.9790,
    longitude: 81.8120,
  },
];

export async function seedDatabase(): Promise<void> {
  // Ensure PostGIS extension exists
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS postgis;`);

  const zoneMap = new Map<string, string>();
  for (const zone of ZONES) {
    const saved = await prisma.parkingZone.upsert({
      where: { code: zone.code },
      update: {
        name: zone.name,
        ghatName: zone.ghatName,
        location: zone.location,
        crowdStatus: zone.crowdStatus,
        latitude: zone.latitude,
        longitude: zone.longitude,
      },
      create: {
        code: zone.code,
        name: zone.name,
        ghatName: zone.ghatName,
        location: zone.location,
        crowdStatus: zone.crowdStatus,
        latitude: zone.latitude,
        longitude: zone.longitude,
      },
    });
    await prisma.$executeRawUnsafe(
      `UPDATE parking_zones SET geom = ST_SetSRID(ST_MakePoint($1, $2), 4326) WHERE id = $3::uuid`,
      zone.longitude,
      zone.latitude,
      saved.id
    );
    zoneMap.set(zone.code, saved.id);
  }

  for (const lot of LOTS) {
    const zoneId = zoneMap.get(lot.zoneCode)!;
    const savedLot = await prisma.parkingLot.upsert({
      where: { code: lot.code },
      update: {
        zoneId,
        name: lot.name,
        associatedGhat: lot.associatedGhat,
        allowedVehicleTypes: lot.allowedVehicleTypes,
        totalCapacity: lot.slotCount,
        occupiedCount: lot.occupiedTarget,
        reservedCount: lot.reservedTarget,
        disabledCount: lot.disabledTarget,
        distanceToGhatKm: lot.distanceToGhatKm,
        shuttleFreqMin: lot.shuttleFreqMin,
        gateName: lot.gateName,
        shuttleBay: lot.shuttleBay,
        corridorId: lot.corridorId,
        corridorName: lot.corridorName,
        trafficCongestionLevel: lot.trafficCongestionLevel,
        trafficDataSource: 'configurable_demo',
        roadAccessibilityScore: lot.roadAccessibilityScore,
        status: lot.status,
        latitude: lot.latitude,
        longitude: lot.longitude,
      },
      create: {
        code: lot.code,
        zoneId,
        name: lot.name,
        associatedGhat: lot.associatedGhat,
        allowedVehicleTypes: lot.allowedVehicleTypes,
        totalCapacity: lot.slotCount,
        occupiedCount: lot.occupiedTarget,
        reservedCount: lot.reservedTarget,
        disabledCount: lot.disabledTarget,
        distanceToGhatKm: lot.distanceToGhatKm,
        shuttleFreqMin: lot.shuttleFreqMin,
        gateName: lot.gateName,
        shuttleBay: lot.shuttleBay,
        corridorId: lot.corridorId,
        corridorName: lot.corridorName,
        trafficCongestionLevel: lot.trafficCongestionLevel,
        trafficDataSource: 'configurable_demo',
        roadAccessibilityScore: lot.roadAccessibilityScore,
        status: lot.status,
        latitude: lot.latitude,
        longitude: lot.longitude,
      },
    });

    await prisma.$executeRawUnsafe(
      `UPDATE parking_lots SET geom = ST_SetSRID(ST_MakePoint($1, $2), 4326) WHERE id = $3::uuid`,
      lot.longitude,
      lot.latitude,
      savedLot.id
    );

    const existingSlotCount = await prisma.parkingSlot.count({
      where: { parkingLotId: savedLot.id },
    });

    if (existingSlotCount === 0) {
      const slotsData = Array.from({ length: lot.slotCount }, (_, idx) => {
        const slotNum = String(idx + 1).padStart(2, '0');
        const slotLabel = `A${slotNum}`;
        const code = `${lot.code}-${slotLabel}`;
        const vehicleType =
          lot.allowedVehicleTypes[idx % lot.allowedVehicleTypes.length];

        let status: SlotStatus = SlotStatus.AVAILABLE;
        if (idx < lot.disabledTarget) {
          status = SlotStatus.DISABLED;
        } else if (idx < lot.disabledTarget + lot.occupiedTarget) {
          status = SlotStatus.OCCUPIED;
        } else if (
          idx <
          lot.disabledTarget + lot.occupiedTarget + lot.reservedTarget
        ) {
          status = SlotStatus.RESERVED;
        }

        return {
          code,
          slotLabel,
          parkingLotId: savedLot.id,
          vehicleType,
          status,
        };
      });

      await prisma.parkingSlot.createMany({
        data: slotsData,
        skipDuplicates: true,
      });
    }
  }

  await seedStaffAccounts();
}

let cachedStaffHash: { password: string; hash: string } | null = null;

async function getSeedStaffPasswordHash(): Promise<string> {
  const defaultPassword =
    process.env.SEED_STAFF_DEFAULT_PASSWORD?.trim() || 'FlowGateStaff#2027';
  if (cachedStaffHash && cachedStaffHash.password === defaultPassword) {
    return cachedStaffHash.hash;
  }
  const hash = await bcrypt.hash(defaultPassword, 10);
  cachedStaffHash = { password: defaultPassword, hash };
  return hash;
}

let cachedAdminHash: { password: string; hash: string } | null = null;

async function getSeedAdminPasswordHash(): Promise<string> {
  const defaultPassword =
    process.env.SEED_ADMIN_PASSWORD?.trim() ||
    process.env.SEED_STAFF_DEFAULT_PASSWORD?.trim() ||
    'FlowGateStaff#2027';
  if (cachedAdminHash && cachedAdminHash.password === defaultPassword) {
    return cachedAdminHash.hash;
  }
  const hash = await bcrypt.hash(defaultPassword, 10);
  cachedAdminHash = { password: defaultPassword, hash };
  return hash;
}

const OPERATOR_NAMES = [
  'K. Srinivas Rao',
  'M. Venkata Lakshmi',
  'R. Satyanarayana',
  'P. Anjaneyulu',
  'S. Padmavathi',
  'V. Narasimha Murthy',
  'D. Subba Rao',
  'N. Bhavani Shankar',
  'G. Rama Krishna',
  'B. Vijaya Kumari',
  'T. Rajesh Babu',
  'K. Suryanarayana',
];

async function seedStaffAccounts(): Promise<void> {
  const passwordHash = await getSeedStaffPasswordHash();
  const lots = await prisma.parkingLot.findMany({
    orderBy: { code: 'asc' },
    select: { id: true, code: true, gateName: true },
  });

  const lotByCode = new Map(lots.map((l) => [l.code, l]));

  for (let i = 0; i < LOTS.length; i += 1) {
    const lotDef = LOTS[i];
    const lotRecord = lotByCode.get(lotDef.code);
    if (!lotRecord) continue;

    const numSuffix = String(i + 1).padStart(2, '0');
    const codeLower = lotDef.code.toLowerCase();
    const staffCode = `GSP-STF-${lotDef.code}`;
    const username = `gate_${codeLower}`;
    const mobileNumber = `+9198480000${numSuffix}`;
    const name = OPERATOR_NAMES[i % OPERATOR_NAMES.length];

    await prisma.staff.upsert({
      where: { username },
      update: {
        staffCode,
        mobileNumber,
        name,
        passwordHash,
        role: StaffRole.GATE_OPERATOR,
        assignedLotId: lotRecord.id,
        assignedGateName: lotRecord.gateName,
        isActive: true,
      },
      create: {
        staffCode,
        username,
        mobileNumber,
        name,
        passwordHash,
        role: StaffRole.GATE_OPERATOR,
        assignedLotId: lotRecord.id,
        assignedGateName: lotRecord.gateName,
        isActive: true,
      },
    });
  }

  const adminPasswordHash = await getSeedAdminPasswordHash();

  await prisma.staff.upsert({
    where: { username: 'admin_flowgate' },
    update: {
      staffCode: 'GSP-ADM-01',
      email: 'admin@flowgate.gov.in',
      mobileNumber: '+919848000099',
      name: 'Command Control Supervisor',
      passwordHash: adminPasswordHash,
      role: StaffRole.ADMIN,
      assignedLotId: null,
      assignedGateName: null,
      isActive: true,
    },
    create: {
      staffCode: 'GSP-ADM-01',
      username: 'admin_flowgate',
      email: 'admin@flowgate.gov.in',
      mobileNumber: '+919848000099',
      name: 'Command Control Supervisor',
      passwordHash: adminPasswordHash,
      role: StaffRole.ADMIN,
      assignedLotId: null,
      assignedGateName: null,
      isActive: true,
    },
  });
}

const isDirectRun =
  process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');

if (isDirectRun) {
  seedDatabase()
    .then(async () => {
      console.log('FlowGate database seeded successfully.');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
