import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LotStatus } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { seedDatabase } from '../prisma/seed.js';

const app = createApp();
const SEED_PASSWORD =
  process.env.SEED_ADMIN_PASSWORD?.trim() ||
  process.env.SEED_STAFF_DEFAULT_PASSWORD?.trim() ||
  'FlowGateStaff#2027';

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

async function loginAsSeedAdmin(): Promise<string> {
  const res = await request(app)
    .post('/api/v1/admin/auth/login')
    .send({
      identifier: 'admin_flowgate',
      password: SEED_PASSWORD,
    });
  expect(res.status).toBe(200);
  return res.body.data.token as string;
}

async function createSampleBooking(vehicleNumber = 'AP 39 AD 1001') {
  const driverRecord = await prisma.driver.upsert({
    where: { mobileNumber: '+919000077111' },
    update: {},
    create: { mobileNumber: '+919000077111', preferredLanguage: 'en' },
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
      passengers: 3,
      mobileNumber: '+91 90000 77111',
      destinationGhat: 'Pushkar Ghat',
      currentLocation: 'NH-16 Diwancheruvu Junction',
    });
  expect(regRes.status).toBe(201);

  const allocRes = await request(app)
    .post('/api/v1/bookings/allocate')
    .set('Authorization', `Bearer ${driverToken}`)
    .send({
      vehicleId: regRes.body.data.vehicle.id,
      passengers: 3,
      destinationGhat: 'Pushkar Ghat',
      currentLocation: 'NH-16 Diwancheruvu Junction',
    });

  return { driverToken, vehicle: regRes.body.data.vehicle, allocRes };
}

describe('Admin Module MVP — Auth, Staff, Parking Lots & Bookings', () => {
  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    fastapiBaseUrl = await startFastApiAllocationService(18005);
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

  it('1 & 2. authenticates admin with username or email, issues ADMIN JWT, fetches dashboard, and rejects invalid credentials', async () => {
    // Login via username
    const userLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        identifier: 'admin_flowgate',
        password: SEED_PASSWORD,
      });
    expect(userLogin.status).toBe(200);
    expect(userLogin.body.data.admin).toMatchObject({
      staffCode: 'GSP-ADM-01',
      username: 'admin_flowgate',
      email: 'admin@flowgate.gov.in',
      role: 'ADMIN',
    });
    expect(userLogin.body.data.admin.passwordHash).toBeUndefined();

    const decoded = jwt.verify(
      userLogin.body.data.token as string,
      env.AUTH_JWT_SECRET
    ) as Record<string, unknown>;
    expect(decoded.sub).toBe(userLogin.body.data.admin.id);
    expect(decoded.role).toBe('ADMIN');

    // Login via email
    const emailLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        identifier: 'admin@flowgate.gov.in',
        password: SEED_PASSWORD,
      });
    expect(emailLogin.status).toBe(200);
    expect(emailLogin.body.data.admin.id).toBe(userLogin.body.data.admin.id);

    // Dashboard & profile
    const meRes = await request(app)
      .get('/api/v1/admin/me')
      .set('Authorization', `Bearer ${userLogin.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.role).toBe('ADMIN');

    const dashRes = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${userLogin.body.data.token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.totalParkingLots).toBe(12);
    expect(dashRes.body.data.availableSlots).toBeGreaterThan(0);

    // 2. Reject wrong password & unknown account
    const wrongPass = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        identifier: 'admin_flowgate',
        password: 'WrongAdminPassword!',
      });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.code).toBe('INVALID_CREDENTIALS');

    const unknownAdmin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        identifier: 'nobody@flowgate.gov.in',
        password: SEED_PASSWORD,
      });
    expect(unknownAdmin.status).toBe(401);
    expect(unknownAdmin.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('3 & 11. rejects unauthenticated requests (401) and forbids Staff/Driver JWTs from admin APIs (403)', async () => {
    const lot = await prisma.parkingLot.findFirstOrThrow();

    // 11. Unauthenticated requests rejected
    const unauthGets = await Promise.all([
      request(app).get('/api/v1/admin/me'),
      request(app).get('/api/v1/admin/dashboard'),
      request(app).get('/api/v1/admin/staff'),
      request(app).get('/api/v1/admin/parking'),
      request(app).get('/api/v1/admin/bookings'),
    ]);
    for (const res of unauthGets) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_REQUIRED');
    }

    const unauthWrite = await request(app)
      .patch(`/api/v1/admin/parking/lots/${lot.id}/status`)
      .send({ status: 'CLOSED' });
    expect(unauthWrite.status).toBe(401);

    // 3. GATE_OPERATOR cannot log in as Admin or access admin routes
    const staffLogin = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({ identifier: 'gate_p1', password: SEED_PASSWORD });
    expect(staffLogin.status).toBe(200);
    const staffToken = staffLogin.body.data.token as string;

    const opAdminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ identifier: 'gate_p1', password: SEED_PASSWORD });
    expect(opAdminLogin.status).toBe(403);
    expect(opAdminLogin.body.code).toBe('FORBIDDEN');

    const forbiddenStaffCalls = await Promise.all([
      request(app).get('/api/v1/admin/me').set('Authorization', `Bearer ${staffToken}`),
      request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${staffToken}`),
      request(app).get('/api/v1/admin/staff').set('Authorization', `Bearer ${staffToken}`),
      request(app).get('/api/v1/admin/parking').set('Authorization', `Bearer ${staffToken}`),
      request(app).get('/api/v1/admin/bookings').set('Authorization', `Bearer ${staffToken}`),
      request(app)
        .patch(`/api/v1/admin/parking/lots/${lot.id}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: 'CLOSED' }),
    ]);
    for (const res of forbiddenStaffCalls) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });

  it('4, 5, 6. allows Admin to create staff, update gate/lot assignment, reset password, and deactivate staff with immediate QR enforcement', async () => {
    const adminToken = await loginAsSeedAdmin();
    const { allocRes } = await createSampleBooking('AP 39 AD 1002');
    expect(allocRes.status).toBe(201);
    const booking = allocRes.body.data;
    const bookingLotCode = booking.parkingLot.code as string;

    const assignedLot = await prisma.parkingLot.findUniqueOrThrow({
      where: { code: bookingLotCode },
    });
    const otherLot = await prisma.parkingLot.findFirstOrThrow({
      where: { code: bookingLotCode === 'P9' ? 'P5' : 'P9' },
    });

    // Reject client-supplied role in strict schema
    const privilegeEscalationAttempt = await request(app)
      .post('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Rogue Operator',
        username: 'rogue_op',
        mobileNumber: '+919848099900',
        password: 'StrongPassword#2027',
        assignedLotId: assignedLot.id,
        role: 'ADMIN',
      });
    expect(privilegeEscalationAttempt.status).toBe(400);

    // 4. Create new Gate Operator assigned to booking's lot
    const createRes = await request(app)
      .post('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'R. Kiran Kumar',
        username: 'gate_custom_1',
        email: 'kiran@flowgate.gov.in',
        mobileNumber: '+919848099111',
        password: 'OperatorPass#2027',
        assignedLotId: assignedLot.id,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.username).toBe('gate_custom_1');
    expect(createRes.body.data.role).toBe('GATE_OPERATOR');
    expect(createRes.body.data.assignedLotCode).toBe(assignedLot.code);
    expect(createRes.body.data.passwordHash).toBeUndefined();

    const createdStaffId = createRes.body.data.id as string;

    // Staff list must never expose passwordHash
    const listRes = await request(app)
      .get('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    const createdItem = (listRes.body.data as Array<Record<string, unknown>>).find(
      (s) => s.id === createdStaffId
    );
    expect(createdItem).toBeDefined();
    expect(createdItem?.passwordHash).toBeUndefined();

    // New operator logs in
    const opLogin1 = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({ identifier: 'gate_custom_1', password: 'OperatorPass#2027' });
    expect(opLogin1.status).toBe(200);
    const oldLotToken = opLogin1.body.data.token as string;

    // 5. Admin reassigns operator to another lot
    const reassignRes = await request(app)
      .patch(`/api/v1/admin/staff/${createdStaffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedLotId: otherLot.id });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.data.assignedLotCode).toBe(otherLot.code);
    expect(reassignRes.body.data.assignedGateName).toBe(otherLot.gateName);

    // Operator's stale JWT must be rejected immediately on the old lot's booking
    const staleQrAttempt = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${oldLotToken}`)
      .send({ token: booking.qrPass.signedToken, mode: 'ENTRY' });
    expect(staleQrAttempt.status).toBe(403);
    expect(staleQrAttempt.body.code).toBe('GATE_ACCESS_DENIED');

    // Reset password and verify new login uses updated assignment & new password
    const resetRes = await request(app)
      .post(`/api/v1/admin/staff/${createdStaffId}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ newPassword: 'NewOperatorPass#2027' });
    expect(resetRes.status).toBe(200);

    const reloginWithNewPass = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({ identifier: 'gate_custom_1', password: 'NewOperatorPass#2027' });
    expect(reloginWithNewPass.status).toBe(200);
    expect(reloginWithNewPass.body.data.staff.assignedLotCode).toBe(otherLot.code);

    // 6. Admin deactivates operator -> blocked from login AND QR verification
    const deactivateRes = await request(app)
      .patch(`/api/v1/admin/staff/${createdStaffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);

    const blockedLogin = await request(app)
      .post('/api/v1/staff/auth/login')
      .send({ identifier: 'gate_custom_1', password: 'NewOperatorPass#2027' });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('STAFF_INACTIVE');

    const blockedQrVerify = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${reloginWithNewPass.body.data.token}`)
      .send({ token: booking.qrPass.signedToken, mode: 'ENTRY' });
    expect(blockedQrVerify.status).toBe(403);
    expect(blockedQrVerify.body.code).toBe('STAFF_INACTIVE');
  });

  it('7, 8, 9. lets Admin view parking lots, close/reopen a lot without altering occupancy counters, and excludes closed lots from allocations', async () => {
    const adminToken = await loginAsSeedAdmin();

    // 7. View parking zones & lots
    const parkingRes = await request(app)
      .get('/api/v1/admin/parking')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(parkingRes.status).toBe(200);
    expect(parkingRes.body.data.zones).toHaveLength(5);
    expect(parkingRes.body.data.lots).toHaveLength(12);

    const lotP2 = (parkingRes.body.data.lots as Array<{
      id: string;
      code: string;
      occupiedCount: number;
      reservedCount: number;
      totalCapacity: number;
      availableSlots: number;
    }>).find((l) => l.code === 'P2')!;
    expect(lotP2).toBeDefined();

    // 8. Close P2 and verify counters stay intact
    const closeRes = await request(app)
      .patch(`/api/v1/admin/parking/lots/${lotP2.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CLOSED' });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe(LotStatus.CLOSED);
    expect(closeRes.body.data.occupiedCount).toBe(lotP2.occupiedCount);
    expect(closeRes.body.data.reservedCount).toBe(lotP2.reservedCount);
    expect(closeRes.body.data.totalCapacity).toBe(lotP2.totalCapacity);

    // 9. Closed lot P2 must be excluded from new allocations
    const { driverToken, vehicle } = await createSampleBooking('AP 39 AD 1009');
    expect(driverToken).toBeDefined();
    expect(vehicle).toBeDefined();
    // Note: createSampleBooking already ran /allocate — verify P2 was NOT allocated while CLOSED
    const checkBooking = await prisma.booking.findFirstOrThrow({
      where: { vehicleId: vehicle.id },
      include: { parkingLot: true },
    });
    expect(checkBooking.parkingLot.code).not.toBe('P2');

    // Reopen P2 -> status returns to OPERATIONAL
    const reopenRes = await request(app)
      .patch(`/api/v1/admin/parking/lots/${lotP2.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'OPERATIONAL' });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.status).toBe(LotStatus.OPERATIONAL);
    expect(reopenRes.body.data.occupiedCount).toBe(lotP2.occupiedCount);

    // Close ALL lots -> allocation fails cleanly with 409 NO_PARKING_AVAILABLE
    const allLots = await prisma.parkingLot.findMany({ select: { id: true } });
    for (const l of allLots) {
      const r = await request(app)
        .patch(`/api/v1/admin/parking/lots/${l.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'CLOSED' });
      expect(r.status).toBe(200);
    }

    const reg2 = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleNumber: 'AP 39 AD 9988',
        vehicleType: 'Car',
        passengers: 2,
        mobileNumber: '+91 90000 77111',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(reg2.status).toBe(201);

    const blockedAlloc = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleId: reg2.body.data.vehicle.id,
        passengers: 2,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(blockedAlloc.status).toBe(409);
    expect(blockedAlloc.body.code).toBe('NO_PARKING_AVAILABLE');
  });

  it('10. allows Admin to view and search bookings by bookingRef or vehicleNumber and filter by status', async () => {
    const adminToken = await loginAsSeedAdmin();
    const { allocRes } = await createSampleBooking('AP 39 BM 7744');
    expect(allocRes.status).toBe(201);
    const createdRef = allocRes.body.data.bookingRef as string;

    // List all bookings
    const allRes = await request(app)
      .get('/api/v1/admin/bookings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(allRes.body.data.items[0].qrPass).toBeUndefined();

    // Search by vehicleNumber
    const byPlate = await request(app)
      .get('/api/v1/admin/bookings')
      .query({ search: 'BM 7744' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(byPlate.status).toBe(200);
    expect(byPlate.body.data.items).toHaveLength(1);
    expect(byPlate.body.data.items[0].bookingRef).toBe(createdRef);
    expect(byPlate.body.data.items[0].parkingLot.code).toBe(allocRes.body.data.parkingLot.code);
    expect(byPlate.body.data.items[0].parkingSlot.code).toBe(allocRes.body.data.parkingSlot.code);

    // Search by bookingRef + status filter
    const byRef = await request(app)
      .get('/api/v1/admin/bookings')
      .query({ search: createdRef, status: 'RESERVED' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(byRef.status).toBe(200);
    expect(byRef.body.data.items).toHaveLength(1);

    const wrongStatus = await request(app)
      .get('/api/v1/admin/bookings')
      .query({ search: createdRef, status: 'COMPLETED' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(wrongStatus.status).toBe(200);
    expect(wrongStatus.body.data.items).toHaveLength(0);
  });
});
