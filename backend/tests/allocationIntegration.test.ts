import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LotStatus, TrafficLevel, VehicleType } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { seedDatabase } from '../prisma/seed.js';
import {
  calculateConsistentAvailableSlots,
  mapParkingLotToAllocationCandidate,
} from '../src/services/bookingService.js';

const app = createApp();

let osrmServer: http.Server;
let osrmBaseUrl = '';
let fastapiProc: ChildProcess | null = null;
let fastapiBaseUrl = '';

async function startMockOsrmServer(): Promise<string> {
  osrmServer = http.createServer((_req, res) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        code: 'Ok',
        routes: [
          {
            distance: 5100,
            duration: 660,
            geometry: {
              type: 'LineString',
              coordinates: [
                [81.8165, 17.0531],
                [81.7805, 17.0038],
              ],
            },
            legs: [{ summary: 'NH-16 Bypass', steps: [] }],
          },
        ],
      })
    );
  });

  await new Promise<void>((resolve) => {
    osrmServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = osrmServer.address() as { port: number };
  return `http://127.0.0.1:${addr.port}`;
}

async function startFastApiAllocationService(port: number): Promise<string> {
  const serviceDir = path.resolve(process.cwd(), 'allocation-service');
  const pythonBin = path.join(serviceDir, '.venv', 'bin', 'uvicorn');

  fastapiProc = spawn(
    pythonBin,
    ['app.main:app', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: serviceDir, stdio: 'pipe' }
  );

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return `http://127.0.0.1:${port}`;
    } catch {
      // wait for startup
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('FastAPI allocation service did not become healthy in time');
}

async function resetDbToSeed() {
  await prisma.gateLog.deleteMany();
  await prisma.qRPass.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.parkingSlot.deleteMany();
  await prisma.parkingLot.deleteMany();
  await prisma.parkingZone.deleteMany();
  await seedDatabase();
}

async function registerSampleDriver(vehicleNumber = 'AP 39 IT 1001') {
  const driverRecord = await prisma.driver.upsert({
    where: { mobileNumber: '+919848011223' },
    update: {},
    create: { mobileNumber: '+919848011223', preferredLanguage: 'en' },
  });
  const driverToken = jwt.sign(
    {
      sub: driverRecord.id,
      role: 'DRIVER',
      mobileNumber: driverRecord.mobileNumber,
    },
    env.AUTH_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

  const res = await request(app)
    .post('/api/v1/drivers/register')
    .set('Authorization', `Bearer ${driverToken}`)
    .send({
      vehicleNumber,
      vehicleType: 'Car',
      passengers: 4,
      mobileNumber: '+91 98480 11223',
      destinationGhat: 'Pushkar Ghat',
      currentLocation: 'NH-16 Diwancheruvu Junction',
    });
  expect(res.status).toBe(201);
  return {
    ...(res.body.data as {
      driver: { id: string };
      vehicle: { id: string };
    }),
    driverToken,
  };
}

describe('Node.js <-> Python FastAPI Allocation Integration', () => {
  const originalAllocTimeout = env.ALLOCATION_TIMEOUT_MS;

  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;

    fastapiBaseUrl = await startFastApiAllocationService(18002);
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = fastapiBaseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => osrmServer.close(() => resolve()));
    if (fastapiProc) {
      fastapiProc.kill('SIGTERM');
    }
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = fastapiBaseUrl;
    (env as { ALLOCATION_TIMEOUT_MS: number }).ALLOCATION_TIMEOUT_MS = originalAllocTimeout;
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    await resetDbToSeed();
  });

  it('maps all PostgreSQL lot fields consistently for Python Pydantic validation', async () => {
    const lots = await prisma.parkingLot.findMany({
      include: {
        _count: { select: { slots: { where: { status: 'AVAILABLE' } } } },
      },
    });
    expect(lots.length).toBeGreaterThan(0);

    for (const lot of lots) {
      const candidate = mapParkingLotToAllocationCandidate(lot);
      const expectedAvailable = calculateConsistentAvailableSlots(
        candidate.total_capacity,
        candidate.occupied_count,
        candidate.reserved_count,
        candidate.disabled_count
      );
      expect(candidate.available_slots).toBe(expectedAvailable);
      expect(candidate.total_capacity).toBe(lot.totalCapacity);
      expect(candidate.disabled_count).toBe(lot.disabledCount);
      expect(['low', 'moderate', 'heavy', 'closed']).toContain(
        candidate.traffic_congestion_level
      );
      expect(candidate.road_accessibility_score).toBe(lot.roadAccessibilityScore);
    }

    // Logs discrepancy when physical slot count differs from lot counters, without silently hiding it
    const sample = lots[0];
    const drifted = mapParkingLotToAllocationCandidate({
      ...sample,
      totalCapacity: 50,
      occupiedCount: 10,
      reservedCount: 5,
      disabledCount: 5,
      trafficCongestionLevel: TrafficLevel.MODERATE,
      allowedVehicleTypes: [VehicleType.CAR],
      status: LotStatus.OPERATIONAL,
      _count: { slots: 20 },
    });
    expect(drifted.available_slots).toBe(20);
    expect(
      drifted.total_capacity -
        (drifted.occupied_count + drifted.reserved_count + drifted.disabled_count)
    ).toBe(20);

    // Fails explicitly when lot counters exceed totalCapacity instead of masking corruption
    expect(() =>
      mapParkingLotToAllocationCandidate({
        ...sample,
        totalCapacity: 20,
        occupiedCount: 15,
        reservedCount: 5,
        disabledCount: 2,
        _count: { slots: 0 },
      })
    ).toThrow(/exceed total_capacity/i);
  });

  it('forwards mapped payload to FastAPI /allocate/score and returns persisted booking + score', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const spyServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString('utf8');
      if (req.url === '/allocate/score') {
        capturedBody = JSON.parse(raw) as Record<string, unknown>;
      }
      const upstream = await fetch(`${fastapiBaseUrl}${req.url}`, {
        method: req.method,
        headers: { 'Content-Type': 'application/json' },
        body: req.method === 'POST' ? raw : undefined,
      });
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(await upstream.text());
    });

    await new Promise<void>((resolve) => spyServer.listen(0, '127.0.0.1', () => resolve()));
    const port = (spyServer.address() as { port: number }).port;
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = `http://127.0.0.1:${port}`;

    try {
      const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1002');
      const allocRes = await request(app)
        .post('/api/v1/bookings/allocate')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({
          vehicleId: vehicle.id,
          passengers: 4,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });

      expect(allocRes.status).toBe(201);
      expect(capturedBody).not.toBeNull();
      expect(capturedBody!.destination_ghat).toBe('Pushkar Ghat');
      expect(capturedBody!.vehicle_type).toBe('Car');
      const candidates = capturedBody!.candidates as Array<Record<string, unknown>>;
      expect(candidates.length).toBeGreaterThanOrEqual(12);
      for (const c of candidates) {
        expect(c).toHaveProperty('total_capacity');
        expect(c).toHaveProperty('occupied_count');
        expect(c).toHaveProperty('reserved_count');
        expect(c).toHaveProperty('disabled_count');
        expect(c).toHaveProperty('available_slots');
        expect(c).toHaveProperty('traffic_congestion_level');
        expect(c).toHaveProperty('road_accessibility_score');
      }

      expect(allocRes.body.data.allocation.score).toBeGreaterThan(0);
      expect(allocRes.body.data.allocation.breakdown).toHaveProperty('capacity_score');
      expect(allocRes.body.data.allocation.breakdown).toHaveProperty('weights_used');
    } finally {
      await new Promise<void>((resolve) => spyServer.close(() => resolve()));
    }
  });

  it('returns 503 when Python allocation service is unavailable', async () => {
    const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1003');
    // Bind and immediately close an ephemeral port to guarantee ECONNREFUSED
    const closedServer = http.createServer();
    await new Promise<void>((resolve) => closedServer.listen(0, '127.0.0.1', () => resolve()));
    const unusedPort = (closedServer.address() as { port: number }).port;
    await new Promise<void>((resolve) => closedServer.close(() => resolve()));

    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = `http://127.0.0.1:${unusedPort}`;

    const res = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ALLOCATION_SERVICE_UNAVAILABLE');
    expect(await prisma.booking.count()).toBe(0);
  });

  it('returns 504 when Python allocation service request times out', async () => {
    const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1004');
    const slowServer = http.createServer((_req, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.statusCode = 200;
          res.end('{}');
        }
      }, 600);
    });
    await new Promise<void>((resolve) => slowServer.listen(0, '127.0.0.1', () => resolve()));
    const port = (slowServer.address() as { port: number }).port;

    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = `http://127.0.0.1:${port}`;
    (env as { ALLOCATION_TIMEOUT_MS: number }).ALLOCATION_TIMEOUT_MS = 100;

    try {
      const res = await request(app)
        .post('/api/v1/bookings/allocate')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({
          vehicleId: vehicle.id,
          passengers: 4,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });

      expect(res.status).toBe(504);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('ALLOCATION_SERVICE_TIMEOUT');
      expect(await prisma.booking.count()).toBe(0);
    } finally {
      await new Promise<void>((resolve) => slowServer.close(() => resolve()));
    }
  });

  it('returns 502 with error details when Python allocation service returns HTTP 422', async () => {
    const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1005');
    const invalidResponseServer = http.createServer((_req, res) => {
      res.statusCode = 422;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          detail: [{ msg: 'Value error, available_slots mismatch', type: 'value_error' }],
        })
      );
    });
    await new Promise<void>((resolve) =>
      invalidResponseServer.listen(0, '127.0.0.1', () => resolve())
    );
    const port = (invalidResponseServer.address() as { port: number }).port;
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = `http://127.0.0.1:${port}`;

    try {
      const res = await request(app)
        .post('/api/v1/bookings/allocate')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({
          vehicleId: vehicle.id,
          passengers: 4,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('ALLOCATION_SERVICE_ERROR');
      expect(res.body.message).toContain('422');
      expect(res.body.details).toHaveProperty('detail');
      expect(await prisma.booking.count()).toBe(0);
    } finally {
      await new Promise<void>((resolve) => invalidResponseServer.close(() => resolve()));
    }
  });

  it('returns 409 NO_PARKING_AVAILABLE when no eligible lots exist for the vehicle type', async () => {
    const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1006');
    await prisma.parkingLot.updateMany({
      data: { allowedVehicleTypes: [VehicleType.BUS] },
    });

    const res = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NO_PARKING_AVAILABLE');
    expect(Array.isArray(res.body.details.excludedLots)).toBe(true);
    expect(res.body.details.excludedLots.length).toBeGreaterThan(0);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('returns 409 NO_PARKING_CONFIGURED when PostgreSQL has no candidate parking lots', async () => {
    const { vehicle, driverToken } = await registerSampleDriver('AP 39 IT 1007');
    await prisma.parkingSlot.deleteMany();
    await prisma.parkingLot.deleteMany();

    const res = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NO_PARKING_CONFIGURED');
    expect(await prisma.booking.count()).toBe(0);
  });
});
