import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LotStatus, SlotStatus } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { seedDatabase } from '../prisma/seed.js';

const app = createApp();

let osrmServer: http.Server;
let osrmMode: 'ok' | 'fail' = 'ok';
let osrmBaseUrl = '';
let fastapiProc: ChildProcess | null = null;

async function authenticateDriverViaOtp(mobileNumber: string): Promise<{
  token: string;
  driver: { id: string; mobileNumber: string };
}> {
  const loginRes = await request(app)
    .post('/api/v1/drivers/auth/demo-login')
    .send({ mobileNumber });
  expect(loginRes.status).toBe(200);
  return {
    token: loginRes.body.data.token as string,
    driver: loginRes.body.data.driver as { id: string; mobileNumber: string },
  };
}

async function startMockOsrmServer(): Promise<string> {
  osrmServer = http.createServer((req, res) => {
    if (osrmMode === 'fail') {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ code: 'ServiceUnavailable', message: 'OSRM down' }));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        code: 'Ok',
        routes: [
          {
            distance: 6420,
            duration: 840,
            geometry: {
              type: 'LineString',
              coordinates: [
                [81.8165, 17.0531],
                [81.798, 17.028],
                [81.7805, 17.0038],
              ],
            },
            legs: [
              {
                summary: 'NH-16 Bypass & Stadium Rd',
                steps: [
                  {
                    name: 'NH-16 Bypass',
                    distance: 4200,
                    duration: 540,
                    maneuver: {
                      type: 'depart',
                      location: [81.8165, 17.0531],
                    },
                  },
                  {
                    name: 'Stadium Road',
                    distance: 2220,
                    duration: 300,
                    maneuver: {
                      type: 'turn',
                      modifier: 'left',
                      location: [81.798, 17.028],
                    },
                  },
                  {
                    name: '',
                    distance: 0,
                    duration: 0,
                    maneuver: {
                      type: 'arrive',
                      location: [81.7805, 17.0038],
                    },
                  },
                ],
              },
            ],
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

async function startFastApiAllocationService(port: number): Promise<void> {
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
      if (res.ok) return;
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

describe('FlowGate Driver Portal End-to-End Backend', () => {
  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    (env as { DEMO_AUTH_ENABLED: boolean }).DEMO_AUTH_ENABLED = true;

    const allocPort = 18001;
    await startFastApiAllocationService(allocPort);
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = `http://127.0.0.1:${allocPort}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => osrmServer.close(() => resolve()));
    if (fastapiProc) {
      fastapiProc.kill('SIGTERM');
    }
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    osrmMode = 'ok';
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    (env as { DEMO_AUTH_ENABLED: boolean }).DEMO_AUTH_ENABLED = true;
    await resetDbToSeed();
  });

  it('registers driver and vehicle, persists to PostgreSQL, and retrieves via GET /drivers/:id', async () => {
    const { token } = await authenticateDriverViaOtp('+91 98480 12345');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'ap 39 tr 4821',
        vehicleType: 'Car',
        passengers: 4,
        mobileNumber: '+91 98480 12345',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.vehicle.vehicleNumber).toBe('AP 39 TR 4821');
    expect(regRes.body.data.driver.mobileNumber).toBe('+919848012345');

    const driverId = regRes.body.data.driver.id as string;
    const getRes = await request(app)
      .get(`/api/v1/drivers/${driverId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.vehicles).toHaveLength(1);
    expect(getRes.body.data.vehicles[0].vehicleNumber).toBe('AP 39 TR 4821');
  });

  it('rejects invalid registration data with 400 validation errors', async () => {
    const { token } = await authenticateDriverViaOtp('+91 98480 11111');
    const res = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'AB',
        vehicleType: 'Spaceship',
        passengers: 0,
        mobileNumber: '123',
        destinationGhat: 'Unknown Ghat',
        currentLocation: 'X',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.details)).toBe(true);
  });

  it('allocates slot using FastAPI scoring, calculates OSRM route, and issues PII-free signed QR', async () => {
    const { token } = await authenticateDriverViaOtp('+91 98480 55555');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'AP 05 AB 7788',
        vehicleType: 'Car',
        passengers: 4,
        mobileNumber: '+91 98480 55555',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(regRes.status).toBe(201);

    const { vehicle } = regRes.body.data;
    const idemKey = 'idem-test-001';

    const allocRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idemKey)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(allocRes.status).toBe(201);
    const booking = allocRes.body.data;
    expect(booking.bookingRef).toMatch(/^GSP-2026-\d{6}$/);
    expect(booking.status).toBe('RESERVED');
    expect(booking.parkingLot.code).toBeDefined();
    expect(booking.parkingSlot.code).toBeDefined();
    expect(booking.route.available).toBe(true);
    expect(booking.route.distanceKm).toBe(6.42);
    expect(booking.route.durationMin).toBe(14);
    expect(booking.route.geometry.type).toBe('LineString');
    expect(booking.qrPass.signedToken).toBeTruthy();
    expect(booking.qrPass.qrImageDataUrl).toContain('data:image/png;base64,');

    // Verify QR token contains NO personal driver info (e.g. mobile number)
    const decoded = jwt.decode(booking.qrPass.signedToken) as Record<string, unknown>;
    expect(decoded.ref).toBe(booking.bookingRef);
    expect(decoded.slot).toBe(booking.parkingSlot.code);
    expect(decoded.mobileNumber).toBeUndefined();
    expect(decoded.mobile).toBeUndefined();

    // Idempotency: repeat request with same Idempotency-Key returns same booking without creating a second slot
    const repeatRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idemKey)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });

    expect(repeatRes.status).toBe(201);
    expect(repeatRes.body.data.id).toBe(booking.id);
    expect(repeatRes.body.data.parkingSlot.id).toBe(booking.parkingSlot.id);
  });

  it('verifies QR pass once and detects duplicate QR scans with 409', async () => {
    const { token } = await authenticateDriverViaOtp('+91 98480 44444');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'TS 09 CD 2026',
        vehicleType: 'SUV',
        passengers: 5,
        mobileNumber: '+91 98480 44444',
        destinationGhat: 'Saraswati Ghat',
        currentLocation: 'Morampudi Junction',
      });
    const { vehicle } = regRes.body.data;

    const allocRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleId: vehicle.id,
        passengers: 5,
        destinationGhat: 'Saraswati Ghat',
        currentLocation: 'Morampudi Junction',
      });
    const booking = allocRes.body.data;

    // Fetch QR endpoint
    const qrRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}/qr`)
      .set('Authorization', `Bearer ${token}`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.data.qrStatus).toBe('ACTIVE');

    const operatorJwt = jwt.sign(
      {
        sub: 'GSP-STF-042',
        role: 'GATE_OPERATOR',
        assignedLotCode: booking.parkingLot.code,
        assignedGateName: booking.parkingLot.gateName,
      },
      env.AUTH_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    // First gate verification succeeds
    const verify1 = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${operatorJwt}`)
      .send({
        token: booking.qrPass.signedToken,
        gateName: booking.parkingLot.gateName,
      });
    expect(verify1.status).toBe(200);
    expect(verify1.body.data.action).toBe('ENTRY_VERIFIED');
    expect(verify1.body.data.bookingStatus).toBe('OCCUPIED');

    // Second scan of same QR token is rejected as duplicate
    const verify2 = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${operatorJwt}`)
      .send({
        token: booking.qrPass.signedToken,
        gateName: booking.parkingLot.gateName,
      });
    expect(verify2.status).toBe(409);
    expect(verify2.body.code).toBe('DUPLICATE_QR_SCAN');

    // Check gate logs recorded both ENTRY_VERIFIED and DUPLICATE_REJECTED
    const logs = await prisma.gateLog.findMany({
      where: { bookingId: booking.id },
      orderBy: { scannedAt: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual(['ENTRY_VERIFIED', 'DUPLICATE_REJECTED']);
  });

  it('prevents duplicate slot allocation under concurrent booking requests', async () => {
    // Make only P4 operational with strictly 4 available slots
    await prisma.parkingLot.updateMany({
      where: { code: { not: 'P4' } },
      data: { status: LotStatus.CLOSED },
    });

    const p4 = await prisma.parkingLot.findUniqueOrThrow({ where: { code: 'P4' } });
    const p4Available = await prisma.parkingSlot.findMany({
      where: { parkingLotId: p4.id, status: SlotStatus.AVAILABLE },
      orderBy: { code: 'asc' },
    });
    const toDisableIds = p4Available.slice(4).map((s) => s.id);
    await prisma.parkingSlot.updateMany({
      where: { id: { in: toDisableIds } },
      data: { status: SlotStatus.DISABLED },
    });
    await prisma.parkingLot.update({
      where: { id: p4.id },
      data: {
        disabledCount: p4.disabledCount + toDisableIds.length,
      },
    });

    // Register 7 distinct authenticated drivers simultaneously
    const authSessions = await Promise.all(
      Array.from({ length: 7 }, (_, idx) =>
        authenticateDriverViaOtp(`+91 98480 9000${idx}`)
      )
    );
    const registrations = await Promise.all(
      authSessions.map((session, idx) =>
        request(app)
          .post('/api/v1/drivers/register')
          .set('Authorization', `Bearer ${session.token}`)
          .send({
            vehicleNumber: `AP 39 CC 100${idx}`,
            vehicleType: 'Car',
            passengers: 3,
            mobileNumber: `+91 98480 9000${idx}`,
            destinationGhat: 'Saraswati Ghat',
            currentLocation: 'NH-16 Diwancheruvu Junction',
          })
      )
    );
    expect(registrations.every((r) => r.status === 201)).toBe(true);

    // Fire all 7 booking allocations concurrently
    const results = await Promise.all(
      registrations.map((reg, idx) =>
        request(app)
          .post('/api/v1/bookings/allocate')
          .set('Authorization', `Bearer ${authSessions[idx].token}`)
          .send({
            vehicleId: reg.body.data.vehicle.id,
            passengers: 3,
            destinationGhat: 'Saraswati Ghat',
            currentLocation: 'NH-16 Diwancheruvu Junction',
          })
      )
    );

    const successes = results.filter((r) => r.status === 201);
    const rejections = results.filter((r) => r.status === 409);

    expect(successes).toHaveLength(4);
    expect(rejections).toHaveLength(3);

    const allocatedSlotIds = successes.map((r) => r.body.data.parkingSlot.id);
    expect(new Set(allocatedSlotIds).size).toBe(4);
  });

  it('handles full parking lots cleanly without creating fake bookings', async () => {
    await prisma.parkingLot.updateMany({
      data: { status: LotStatus.FULL },
    });

    const { token } = await authenticateDriverViaOtp('+91 98480 77777');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'AP 16 ZZ 9999',
        vehicleType: 'Car',
        passengers: 2,
        mobileNumber: '+91 98480 77777',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'Morampudi Junction',
      });
    expect(regRes.status).toBe(201);

    const allocRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleId: regRes.body.data.vehicle.id,
        passengers: 2,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'Morampudi Junction',
      });

    expect(allocRes.status).toBe(409);
    expect(allocRes.body.code).toBe('NO_PARKING_AVAILABLE');

    const bookingCount = await prisma.booking.count();
    expect(bookingCount).toBe(0);
  });

  it('handles OSRM routing service failure gracefully without fabricating a straight-line route', async () => {
    osrmMode = 'fail';

    const { token } = await authenticateDriverViaOtp('+91 98480 33333');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'AP 07 RT 1122',
        vehicleType: 'Car',
        passengers: 4,
        mobileNumber: '+91 98480 33333',
        destinationGhat: 'Gowthami Ghat',
        currentLocation: 'Kovvur Toll Gate',
      });
    const { vehicle } = regRes.body.data;

    const allocRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleId: vehicle.id,
        passengers: 4,
        destinationGhat: 'Gowthami Ghat',
        currentLocation: 'Kovvur Toll Gate',
      });

    expect(allocRes.status).toBe(201);
    const booking = allocRes.body.data;
    expect(booking.route.available).toBe(false);
    expect(booking.route.geometry).toBeNull();
    expect(booking.route.distanceKm).toBeNull();

    const routeRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}/route`)
      .set('Authorization', `Bearer ${token}`);
    expect(routeRes.status).toBe(503);
    expect(routeRes.body.code).toBe('ROUTING_SERVICE_UNAVAILABLE');
  });

  it('serves live ghat zones from PostgreSQL and reflects updated availability after booking', async () => {
    const initialRes = await request(app).get('/api/v1/parking/ghats');
    expect(initialRes.status).toBe(200);
    expect(initialRes.body.success).toBe(true);
    expect(initialRes.body.data.length).toBeGreaterThanOrEqual(5);

    const pushkarBefore = (
      initialRes.body.data as Array<{
        ghatName: string;
        availableSlots: number;
        totalCapacity: number;
        crowdStatus: string;
        associatedParkingNames?: string;
        minDistanceKm?: number | null;
        minShuttleFreqMin?: number | null;
      }>
    ).find((z) => z.ghatName === 'Pushkar Ghat');
    expect(pushkarBefore).toBeDefined();
    expect(pushkarBefore!.totalCapacity).toBeGreaterThan(0);
    expect(pushkarBefore!.availableSlots).toBeGreaterThan(0);
    expect(pushkarBefore!.associatedParkingNames).toBeTruthy();
    expect(typeof pushkarBefore!.minDistanceKm).toBe('number');
    expect(typeof pushkarBefore!.minShuttleFreqMin).toBe('number');

    const { token } = await authenticateDriverViaOtp('+91 98480 88881');
    const regRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleNumber: 'AP 39 GH 1001',
        vehicleType: 'Car',
        passengers: 3,
        mobileNumber: '+91 98480 88881',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(regRes.status).toBe(201);

    const allocRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        vehicleId: regRes.body.data.vehicle.id,
        passengers: 3,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(allocRes.status).toBe(201);

    const afterRes = await request(app).get('/api/v1/parking/ghats');
    expect(afterRes.status).toBe(200);
    const pushkarAfter = (
      afterRes.body.data as Array<{ ghatName: string; availableSlots: number }>
    ).find((z) => z.ghatName === 'Pushkar Ghat');
    expect(pushkarAfter!.availableSlots).toBe(pushkarBefore!.availableSlots - 1);
  });

  it('supports paginated driver booking history, empty history, cross-driver isolation, and QR recovery on session restore', async () => {
    // 1. New driver with zero bookings sees clean empty history
    const emptyDriver = await authenticateDriverViaOtp('+91 98480 88890');
    const emptyHist = await request(app)
      .get('/api/v1/drivers/bookings')
      .set('Authorization', `Bearer ${emptyDriver.token}`);
    expect(emptyHist.status).toBe(200);
    expect(emptyHist.body.data.items).toEqual([]);
    expect(emptyHist.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });

    // Unauthenticated access to booking history rejected
    const unauthHist = await request(app).get('/api/v1/drivers/bookings');
    expect(unauthHist.status).toBe(401);

    // 2. Driver A creates 3 bookings across 3 vehicles (cancelling first 2, leaving 3rd RESERVED)
    const mobileA = '+91 98480 88891';
    const sessionA1 = await authenticateDriverViaOtp(mobileA);
    const createdRefs: string[] = [];

    for (let i = 1; i <= 3; i++) {
      const reg = await request(app)
        .post('/api/v1/drivers/register')
        .set('Authorization', `Bearer ${sessionA1.token}`)
        .send({
          vehicleNumber: `AP 39 HS 100${i}`,
          vehicleType: 'Car',
          passengers: 2,
          mobileNumber: mobileA,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });
      expect(reg.status).toBe(201);

      const alloc = await request(app)
        .post('/api/v1/bookings/allocate')
        .set('Authorization', `Bearer ${sessionA1.token}`)
        .send({
          vehicleId: reg.body.data.vehicle.id,
          passengers: 2,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });
      expect(alloc.status).toBe(201);
      createdRefs.push(alloc.body.data.bookingRef as string);

      if (i < 3) {
        const cancel = await request(app)
          .post(`/api/v1/bookings/${alloc.body.data.id}/cancel`)
          .set('Authorization', `Bearer ${sessionA1.token}`);
        expect(cancel.status).toBe(200);
      }
    }

    // 3. Re-authenticate Driver A (simulating browser refresh / localStorage wipe) and recover history + QR
    const sessionA2 = await authenticateDriverViaOtp(mobileA);

    const meRes = await request(app)
      .get('/api/v1/drivers/me')
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.bookings).toHaveLength(3);

    // Page 1 (limit 2)
    const page1 = await request(app)
      .get('/api/v1/drivers/bookings?page=1&limit=2')
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    // Ensure signedToken is NOT exposed in history list items
    expect(page1.body.data.items[0].signedToken).toBeUndefined();
    expect(page1.body.data.items[0].bookingRef).toBe(createdRefs[2]);
    expect(page1.body.data.items[0].status).toBe('RESERVED');
    expect(page1.body.data.items[0].qrStatus).toBe('ACTIVE');

    // Page 2 (limit 2)
    const page2 = await request(app)
      .get('/api/v1/drivers/bookings?page=2&limit=2')
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.pagination.hasNextPage).toBe(false);
    expect(page2.body.data.pagination.hasPreviousPage).toBe(true);
    expect(page2.body.data.items[0].status).toBe('CANCELLED');
    expect(page2.body.data.items[0].qrStatus).toBe('REVOKED');

    // Status filter works
    const reservedOnly = await request(app)
      .get('/api/v1/drivers/bookings?status=RESERVED')
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(reservedOnly.status).toBe(200);
    expect(reservedOnly.body.data.items).toHaveLength(1);
    expect(reservedOnly.body.data.items[0].bookingRef).toBe(createdRefs[2]);

    // QR + booking recovery using restored session
    const recoveredBooking = await request(app)
      .get(`/api/v1/bookings/${page1.body.data.items[0].id}`)
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(recoveredBooking.status).toBe(200);
    expect(recoveredBooking.body.data.qrPass.signedToken).toBeTruthy();

    const recoveredQr = await request(app)
      .get(`/api/v1/bookings/${page1.body.data.items[0].id}/qr`)
      .set('Authorization', `Bearer ${sessionA2.token}`);
    expect(recoveredQr.status).toBe(200);
    expect(recoveredQr.body.data.signedToken).toBe(
      recoveredBooking.body.data.qrPass.signedToken
    );
    expect(recoveredQr.body.data.qrImageDataUrl).toContain('data:image/png;base64,');

    // 4. Cross-driver isolation: Driver B sees zero of Driver A's bookings
    const driverBHist = await request(app)
      .get('/api/v1/drivers/bookings')
      .set('Authorization', `Bearer ${emptyDriver.token}`);
    expect(driverBHist.status).toBe(200);
    expect(driverBHist.body.data.items).toHaveLength(0);
  });
});
