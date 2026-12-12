import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookingStatus, LotStatus, QRPassStatus, SlotStatus } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { seedDatabase } from '../prisma/seed.js';

const app = createApp();
const SEED_STAFF_PASSWORD =
  process.env.SEED_STAFF_DEFAULT_PASSWORD?.trim() || 'FlowGateStaff#2027';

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
            distance: 4200,
            duration: 540,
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
  await prisma.staff.deleteMany();
  await prisma.parkingSlot.deleteMany();
  await prisma.parkingLot.deleteMany();
  await prisma.parkingZone.deleteMany();
  await seedDatabase();
}

async function createTestBooking(vehicleNumber = 'AP 39 ST 1001') {
  const driverRecord = await prisma.driver.upsert({
    where: { mobileNumber: '+919000088111' },
    update: {},
    create: { mobileNumber: '+919000088111', preferredLanguage: 'en' },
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

  const regRes = await request(app)
    .post('/api/v1/drivers/register')
    .set('Authorization', `Bearer ${driverToken}`)
    .send({
      vehicleNumber,
      vehicleType: 'Car',
      passengers: 4,
      mobileNumber: '+91 90000 88111',
      destinationGhat: 'Pushkar Ghat',
      currentLocation: 'NH-16 Diwancheruvu Junction',
    });
  expect(regRes.status).toBe(201);
  const { vehicle } = regRes.body.data;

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
  return { booking: allocRes.body.data, driverToken };
}

describe('Staff Module MVP — Auth, Gate Entry & Exit', () => {
  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    fastapiBaseUrl = await startFastApiAllocationService(18004);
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
    await resetDbToSeed();
  });

  it('1. authenticates gate operator with username or mobile number and issues GATE_OPERATOR JWT with gate/lot claims', async () => {
    // Login via username
    const loginRes = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: 'gate_p1',
        password: SEED_STAFF_PASSWORD,
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.tokenType).toBe('Bearer');
    expect(loginRes.body.data.staff).toMatchObject({
      staffCode: 'GSP-STF-P1',
      username: 'gate_p1',
      role: 'GATE_OPERATOR',
      assignedLotCode: 'P1',
      assignedZoneCode: 'ghat-pushkar',
    });

    const decoded = jwt.verify(
      loginRes.body.data.token as string,
      env.AUTH_JWT_SECRET
    ) as Record<string, unknown>;
    expect(decoded.sub).toBe(loginRes.body.data.staff.id);
    expect(decoded.role).toBe('GATE_OPERATOR');
    expect(decoded.assignedLotCode).toBe('P1');
    expect(decoded.assignedZoneCode).toBe('ghat-pushkar');
    expect(decoded.assignedGateName).toBe(loginRes.body.data.staff.assignedGateName);

    // Login via mobile number
    const mobileLoginRes = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: '+91 98480 00001',
        password: SEED_STAFF_PASSWORD,
      });
    expect(mobileLoginRes.status).toBe(200);
    expect(mobileLoginRes.body.data.staff.username).toBe('gate_p1');

    // Protected /staff/me succeeds with token and rejects without token
    const meRes = await request(app)
      .get('/api/v1/staff/me')
      .set('Authorization', `Bearer ${loginRes.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.assignedLotCode).toBe('P1');

    const unauthMeRes = await request(app).get('/api/v1/staff/me');
    expect(unauthMeRes.status).toBe(401);
  });

  it('2. rejects invalid password and unknown staff identifier with 401', async () => {
    const wrongPass = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: 'gate_p1',
        password: 'WrongPassword!123',
      });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.code).toBe('INVALID_CREDENTIALS');

    const unknownUser = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: 'nonexistent_operator',
        password: SEED_STAFF_PASSWORD,
      });
    expect(unknownUser.status).toBe(401);
    expect(unknownUser.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('3. rejects non-GATE_OPERATOR accounts and non-GATE_OPERATOR JWTs with 403', async () => {
    // ADMIN account attempting staff gate login
    const adminLoginRes = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: 'admin_flowgate',
        password: SEED_STAFF_PASSWORD,
      });
    expect(adminLoginRes.status).toBe(403);
    expect(adminLoginRes.body.code).toBe('FORBIDDEN');

    // Non-GATE_OPERATOR JWTs against /staff/me and /qr/verify
    const adminJwt = jwt.sign(
      { sub: 'ADMIN-01', role: 'ADMIN' },
      env.AUTH_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const adminMeRes = await request(app)
      .get('/api/v1/staff/me')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminMeRes.status).toBe(403);
    expect(adminMeRes.body.code).toBe('FORBIDDEN');

    const { booking, driverToken } = await createTestBooking('AP 39 ST 1002');
    const driverQrRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ token: booking.qrPass.signedToken, mode: 'ENTRY' });
    expect(driverQrRes.status).toBe(403);
    expect(driverQrRes.body.code).toBe('FORBIDDEN');
  });

  it('4. prevents staff from verifying bookings assigned to a different gate or parking lot', async () => {
    const { booking } = await createTestBooking('AP 39 ST 1003');
    const assignedLotCode = booking.parkingLot.code as string;
    const otherLotCode = assignedLotCode === 'P9' ? 'P5' : 'P9';
    const otherUsername = `gate_${otherLotCode.toLowerCase()}`;

    const otherOpLogin = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: otherUsername,
        password: SEED_STAFF_PASSWORD,
      });
    expect(otherOpLogin.status).toBe(200);

    const crossGateRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${otherOpLogin.body.data.token}`)
      .send({
        token: booking.qrPass.signedToken,
        mode: 'ENTRY',
      });

    expect(crossGateRes.status).toBe(403);
    expect(crossGateRes.body.code).toBe('GATE_ACCESS_DENIED');

    // Booking must remain RESERVED
    const dbBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
    });
    expect(dbBooking.status).toBe(BookingStatus.RESERVED);
  });

  it('5, 7, 8, 9, 10. completes authenticated entry -> duplicate entry rejection -> exit -> duplicate exit rejection -> availability restoration', async () => {
    const { booking } = await createTestBooking('AP 39 ST 1004');
    const allocatedLotCode = booking.parkingLot.code as string;
    const operatorUsername = `gate_${allocatedLotCode.toLowerCase()}`;

    // Log in as the matching Gate Operator via password auth
    const staffLoginRes = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: operatorUsername,
        password: SEED_STAFF_PASSWORD,
      });
    expect(staffLoginRes.status).toBe(200);
    const staffJwt = staffLoginRes.body.data.token as string;
    const gateName = staffLoginRes.body.data.staff.assignedGateName as string;
    const qrToken = booking.qrPass.signedToken as string;

    const lotBeforeEntry = await prisma.parkingLot.findUniqueOrThrow({
      where: { id: booking.parkingLot.id },
    });
    const availSlotsBeforeEntry = await prisma.parkingSlot.count({
      where: { parkingLotId: booking.parkingLot.id, status: SlotStatus.AVAILABLE },
    });

    // 5. Valid QR entry succeeds
    const entryRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: qrToken,
        mode: 'ENTRY',
        gateName,
        expectedLotCode: allocatedLotCode,
      });
    expect(entryRes.status).toBe(200);
    expect(entryRes.body.data.action).toBe('ENTRY_VERIFIED');
    expect(entryRes.body.data.bookingRef).toBe(booking.bookingRef);
    expect(entryRes.body.data.vehicleNumber).toBe('AP 39 ST 1004');
    expect(entryRes.body.data.lotCode).toBe(allocatedLotCode);
    expect(entryRes.body.data.slotCode).toBe(booking.parkingSlot.code);
    expect(entryRes.body.data.bookingStatus).toBe('OCCUPIED');
    expect(entryRes.body.data.qrStatus).toBe('USED');

    const [lotAfterEntry, slotAfterEntry, qrAfterEntry] = await Promise.all([
      prisma.parkingLot.findUniqueOrThrow({ where: { id: booking.parkingLot.id } }),
      prisma.parkingSlot.findUniqueOrThrow({ where: { id: booking.parkingSlot.id } }),
      prisma.qRPass.findUniqueOrThrow({ where: { bookingId: booking.id } }),
    ]);
    expect(slotAfterEntry.status).toBe(SlotStatus.OCCUPIED);
    expect(qrAfterEntry.status).toBe(QRPassStatus.USED);
    expect(lotAfterEntry.reservedCount).toBe(lotBeforeEntry.reservedCount - 1);
    expect(lotAfterEntry.occupiedCount).toBe(lotBeforeEntry.occupiedCount + 1);

    // 7. Duplicate entry rejected
    const dupEntryRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: qrToken,
        mode: 'ENTRY',
        gateName,
        expectedLotCode: allocatedLotCode,
      });
    expect(dupEntryRes.status).toBe(409);
    expect(dupEntryRes.body.code).toBe('DUPLICATE_QR_SCAN');

    // 8. Valid exit succeeds
    const exitRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: qrToken,
        mode: 'EXIT',
        gateName,
        expectedLotCode: allocatedLotCode,
      });
    expect(exitRes.status).toBe(200);
    expect(exitRes.body.data.action).toBe('EXIT_VERIFIED');
    expect(exitRes.body.data.bookingStatus).toBe('COMPLETED');

    // 9. Duplicate exit rejected
    const dupExitRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: qrToken,
        mode: 'EXIT',
        gateName,
        expectedLotCode: allocatedLotCode,
      });
    expect(dupExitRes.status).toBe(409);
    expect(dupExitRes.body.code).toBe('INVALID_EXIT_STATE');

    // 10. Parking slot availability restored after exit
    const [bookingAfterExit, slotAfterExit, lotAfterExit, availSlotsAfterExit] =
      await Promise.all([
        prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }),
        prisma.parkingSlot.findUniqueOrThrow({ where: { id: booking.parkingSlot.id } }),
        prisma.parkingLot.findUniqueOrThrow({ where: { id: booking.parkingLot.id } }),
        prisma.parkingSlot.count({
          where: { parkingLotId: booking.parkingLot.id, status: SlotStatus.AVAILABLE },
        }),
      ]);

    expect(bookingAfterExit.status).toBe(BookingStatus.COMPLETED);
    expect(slotAfterExit.status).toBe(SlotStatus.AVAILABLE);
    expect(lotAfterExit.occupiedCount).toBe(lotBeforeEntry.occupiedCount);
    expect(lotAfterExit.status).toBe(LotStatus.OPERATIONAL);
    expect(availSlotsAfterExit).toBe(availSlotsBeforeEntry + 1);
  });

  it('6. rejects invalid and expired QR tokens authenticated as gate operator', async () => {
    const { booking } = await createTestBooking('AP 39 ST 1005');
    const allocatedLotCode = booking.parkingLot.code as string;

    const staffLoginRes = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({
        identifier: `gate_${allocatedLotCode.toLowerCase()}`,
        password: SEED_STAFF_PASSWORD,
      });
    expect(staffLoginRes.status).toBe(200);
    const staffJwt = staffLoginRes.body.data.token as string;

    const invalidRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: 'invalid.tampered.token-payload',
        mode: 'ENTRY',
      });
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.body.code).toBe('QR_INVALID');

    // Expire QR in PostgreSQL and verify rejection
    await prisma.qRPass.update({
      where: { bookingId: booking.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${staffJwt}`)
      .send({
        token: booking.qrPass.signedToken,
        mode: 'ENTRY',
      });
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.code).toBe('QR_EXPIRED');
  });
});
