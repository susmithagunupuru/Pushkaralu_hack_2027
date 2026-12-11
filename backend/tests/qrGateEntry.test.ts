import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GateAction, LotStatus, QRPassStatus, SlotStatus } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { seedDatabase } from '../prisma/seed.js';

const app = createApp();

let osrmServer: http.Server;
let osrmBaseUrl = '';
let fastapiProc: ChildProcess | null = null;
let fastapiBaseUrl = '';

function signAuthJwt(
  payload: Record<string, unknown>,
  options: { secret?: string; expiresIn?: string | number } = {}
): string {
  return jwt.sign(payload, options.secret ?? env.AUTH_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: (options.expiresIn ?? '1h') as jwt.SignOptions['expiresIn'],
  });
}

function signOperatorForBooking(
  booking: {
    parkingLot: { code: string; gateName: string };
    parkingZone: { code: string };
  },
  operatorId = 'GATE-OP-01'
): string {
  return signAuthJwt({
    sub: operatorId,
    role: 'GATE_OPERATOR',
    assignedLotCode: booking.parkingLot.code,
    assignedZoneCode: booking.parkingZone.code,
    assignedGateName: booking.parkingLot.gateName,
  });
}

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
  await prisma.parkingSlot.deleteMany();
  await prisma.parkingLot.deleteMany();
  await prisma.parkingZone.deleteMany();
  await seedDatabase();
}

async function createTestBooking(vehicleNumber = 'AP 39 QR 1001') {
  const driverRecord = await prisma.driver.upsert({
    where: { mobileNumber: '+919000011223' },
    update: {},
    create: { mobileNumber: '+919000011223', preferredLanguage: 'en' },
  });
  const driverToken = signAuthJwt({
    sub: driverRecord.id,
    role: 'DRIVER',
    mobileNumber: driverRecord.mobileNumber,
  });

  const regRes = await request(app)
    .post('/api/v1/drivers/register')
    .set('Authorization', `Bearer ${driverToken}`)
    .send({
      vehicleNumber,
      vehicleType: 'Car',
      passengers: 4,
      mobileNumber: '+91 90000 11223',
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
  return allocRes.body.data;
}

describe('QR Verification and Gate Entry Module (Authenticated & Authorized)', () => {
  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    fastapiBaseUrl = await startFastApiAllocationService(18003);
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

  it('rejects missing, invalid, and expired authentication JWTs with 401', async () => {
    const booking = await createTestBooking('AP 39 AU 1001');
    const qrToken = booking.qrPass.signedToken as string;

    // 1. Missing Authorization header
    const missingRes = await request(app).post('/api/v1/qr/verify').send({
      token: qrToken,
    });
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.code).toBe('AUTH_REQUIRED');

    // 2. Invalid / malformed JWT or wrong secret (including QR_SIGNING_SECRET reuse attempt)
    const malformedRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', 'Bearer not-a-jwt')
      .send({ token: qrToken });
    expect(malformedRes.status).toBe(401);
    expect(malformedRes.body.code).toBe('INVALID_TOKEN');

    const qrSecretReuseJwt = signAuthJwt(
      { sub: 'GATE-OP-01', role: 'GATE_OPERATOR', assignedLotCode: booking.parkingLot.code },
      { secret: env.QR_SIGNING_SECRET }
    );
    const wrongSecretRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${qrSecretReuseJwt}`)
      .send({ token: qrToken });
    expect(wrongSecretRes.status).toBe(401);
    expect(wrongSecretRes.body.code).toBe('INVALID_TOKEN');

    // 3. Expired auth JWT
    const expiredAuthJwt = jwt.sign(
      {
        sub: 'GATE-OP-01',
        role: 'GATE_OPERATOR',
        assignedLotCode: booking.parkingLot.code,
        exp: Math.floor(Date.now() / 1000) - 30,
      },
      env.AUTH_JWT_SECRET,
      { algorithm: 'HS256' }
    );
    const expiredRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${expiredAuthJwt}`)
      .send({ token: qrToken });
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.code).toBe('TOKEN_EXPIRED');

    // Booking and QR pass must remain untouched
    const dbQr = await prisma.qRPass.findUniqueOrThrow({ where: { bookingId: booking.id } });
    expect(dbQr.status).toBe(QRPassStatus.ACTIVE);
  });

  it('forbids Driver accounts and non-operator roles with 403', async () => {
    const booking = await createTestBooking('AP 39 AU 1002');
    const driverJwt = signAuthJwt({ sub: booking.driver.id, role: 'DRIVER' });

    const driverRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${driverJwt}`)
      .send({ token: booking.qrPass.signedToken });
    expect(driverRes.status).toBe(403);
    expect(driverRes.body.code).toBe('FORBIDDEN');

    const adminJwt = signAuthJwt({ sub: 'ADMIN-01', role: 'ADMIN' });
    const adminRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${adminJwt}`)
      .send({ token: booking.qrPass.signedToken });
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.code).toBe('FORBIDDEN');
  });

  it('rejects gate operators without assignment or assigned to a different gate/lot/zone', async () => {
    const booking = await createTestBooking('AP 39 AU 1003');
    const qrToken = booking.qrPass.signedToken as string;

    // Operator with no gate/lot/zone assignment
    const unassignedOpJwt = signAuthJwt({ sub: 'GATE-OP-UNASSIGNED', role: 'GATE_OPERATOR' });
    const unassignedRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${unassignedOpJwt}`)
      .send({ token: qrToken });
    expect(unassignedRes.status).toBe(403);
    expect(unassignedRes.body.code).toBe('GATE_ASSIGNMENT_REQUIRED');

    // Operator assigned to a different lot
    const wrongLotOpJwt = signAuthJwt({
      sub: 'GATE-OP-P9',
      role: 'GATE_OPERATOR',
      assignedLotCode: 'P9',
    });
    const wrongLotRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${wrongLotOpJwt}`)
      .send({ token: qrToken });
    expect(wrongLotRes.status).toBe(403);
    expect(wrongLotRes.body.code).toBe('GATE_ACCESS_DENIED');

    // Operator assigned to a different gate name
    const wrongGateOpJwt = signAuthJwt({
      sub: 'GATE-OP-OTHER',
      role: 'GATE_OPERATOR',
      assignedLotCode: booking.parkingLot.code,
      assignedGateName: 'Different Unassigned Gate',
    });
    const wrongGateRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${wrongGateOpJwt}`)
      .send({ token: qrToken });
    expect(wrongGateRes.status).toBe(403);
    expect(wrongGateRes.body.code).toBe('GATE_ACCESS_DENIED');
  });

  it('ignores spoofed operatorId in request body and records authenticated operator identity', async () => {
    const booking = await createTestBooking('AP 39 AU 1004');
    const opJwt = signOperatorForBooking(booking, 'AUTH-OP-777');

    const res = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: booking.qrPass.signedToken,
        gateName: booking.parkingLot.gateName,
        operatorId: 'SPOOFED-ATTACKER-ID',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.operatorId).toBe('AUTH-OP-777');

    const log = await prisma.gateLog.findFirstOrThrow({
      where: { bookingId: booking.id, action: GateAction.ENTRY_VERIFIED },
    });
    expect(log.operatorId).toBe('AUTH-OP-777');
  });

  it('completes full gate entry and exit lifecycle atomically and keeps counters consistent', async () => {
    const booking = await createTestBooking('AP 39 QR 1001');
    const token = booking.qrPass.signedToken as string;
    const opJwt = signOperatorForBooking(booking, 'GATE-OP-01');

    // QR payload must not contain personal driver info
    const decoded = jwt.decode(token) as Record<string, unknown>;
    expect(Object.keys(decoded).sort()).toEqual(['exp', 'iat', 'jti', 'lot', 'ref', 'slot']);
    expect(decoded.mobileNumber).toBeUndefined();

    const lotBefore = await prisma.parkingLot.findUniqueOrThrow({
      where: { id: booking.parkingLot.id },
    });

    // Gate Entry
    const entryRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token,
        gateName: booking.parkingLot.gateName,
        mode: 'ENTRY',
        vehicleNumber: 'AP 39 QR 1001',
        expectedLotCode: booking.parkingLot.code,
      });

    expect(entryRes.status).toBe(200);
    expect(entryRes.body.data.action).toBe('ENTRY_VERIFIED');
    expect(entryRes.body.data.bookingStatus).toBe('OCCUPIED');
    expect(entryRes.body.data.qrStatus).toBe('USED');

    const [dbBookingAfterEntry, dbQrAfterEntry, dbSlotAfterEntry, lotAfterEntry] =
      await Promise.all([
        prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }),
        prisma.qRPass.findUniqueOrThrow({ where: { bookingId: booking.id } }),
        prisma.parkingSlot.findUniqueOrThrow({ where: { id: booking.parkingSlot.id } }),
        prisma.parkingLot.findUniqueOrThrow({ where: { id: booking.parkingLot.id } }),
      ]);

    expect(dbBookingAfterEntry.status).toBe('OCCUPIED');
    expect(dbBookingAfterEntry.entryTime).not.toBeNull();
    expect(dbQrAfterEntry.status).toBe(QRPassStatus.USED);
    expect(dbQrAfterEntry.usedAt).not.toBeNull();
    expect(dbSlotAfterEntry.status).toBe(SlotStatus.OCCUPIED);
    expect(lotAfterEntry.reservedCount).toBe(lotBefore.reservedCount - 1);
    expect(lotAfterEntry.occupiedCount).toBe(lotBefore.occupiedCount + 1);

    // Gate Exit
    const exitRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token,
        gateName: booking.parkingLot.gateName,
        mode: 'EXIT',
      });

    expect(exitRes.status).toBe(200);
    expect(exitRes.body.data.action).toBe('EXIT_VERIFIED');
    expect(exitRes.body.data.bookingStatus).toBe('COMPLETED');

    const [dbBookingAfterExit, dbSlotAfterExit, lotAfterExit] = await Promise.all([
      prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }),
      prisma.parkingSlot.findUniqueOrThrow({ where: { id: booking.parkingSlot.id } }),
      prisma.parkingLot.findUniqueOrThrow({ where: { id: booking.parkingLot.id } }),
    ]);
    expect(dbBookingAfterExit.status).toBe('COMPLETED');
    expect(dbBookingAfterExit.exitTime).not.toBeNull();
    expect(dbSlotAfterExit.status).toBe(SlotStatus.AVAILABLE);
    expect(lotAfterExit.occupiedCount).toBe(lotBefore.occupiedCount);
    expect(lotAfterExit.status).toBe(LotStatus.OPERATIONAL);
  });

  it('rejects invalid and tampered QR tokens and records INVALID_REJECTED gate logs', async () => {
    const booking = await createTestBooking('AP 39 QR 1002');
    const validToken = booking.qrPass.signedToken as string;
    const opJwt = signOperatorForBooking(booking, 'GATE-OP-02');

    // 1. Malformed token
    const badRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: 'not-a-valid-jwt-token',
        gateName: 'Main Gate',
      });
    expect(badRes.status).toBe(401);
    expect(badRes.body.code).toBe('QR_INVALID');

    // 2. Tampered signature / payload
    const parts = validToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ jti: booking.qrPass.tokenId, ref: 'GSP-FAKE', lot: 'P99', slot: 'P99-A01' })
    ).toString('base64url');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const tamperedRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: tamperedToken,
        gateName: 'Main Gate',
      });
    expect(tamperedRes.status).toBe(401);
    expect(tamperedRes.body.code).toBe('QR_INVALID');

    // 3. Token signed with wrong secret
    const wrongSecretToken = jwt.sign(
      { jti: booking.qrPass.tokenId, ref: booking.bookingRef, lot: 'P2', slot: 'P2-A01' },
      'wrong-secret-key-1234567890',
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const wrongSigRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: wrongSecretToken,
        gateName: 'Main Gate',
      });
    expect(wrongSigRes.status).toBe(401);
    expect(wrongSigRes.body.code).toBe('QR_INVALID');

    const invalidLogs = await prisma.gateLog.count({
      where: { action: GateAction.INVALID_REJECTED, operatorId: 'GATE-OP-02' },
    });
    expect(invalidLogs).toBe(3);
  });

  it('rejects expired QR passes (JWT exp and DB expiresAt) with 410 QR_EXPIRED', async () => {
    const booking = await createTestBooking('AP 39 QR 1003');
    const opJwt = signOperatorForBooking(booking, 'GATE-OP-03');

    // Test 1: DB expiresAt in the past
    await prisma.qRPass.update({
      where: { bookingId: booking.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const dbExpiredRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: booking.qrPass.signedToken,
        gateName: booking.parkingLot.gateName,
      });
    expect(dbExpiredRes.status).toBe(410);
    expect(dbExpiredRes.body.code).toBe('QR_EXPIRED');

    const updatedQr = await prisma.qRPass.findUniqueOrThrow({
      where: { bookingId: booking.id },
    });
    expect(updatedQr.status).toBe(QRPassStatus.EXPIRED);

    // Test 2: JWT exp already expired
    const booking2 = await createTestBooking('AP 39 QR 1004');
    const opJwt2 = signOperatorForBooking(booking2, 'GATE-OP-03');
    const expiredJwt = jwt.sign(
      {
        jti: booking2.qrPass.tokenId,
        ref: booking2.bookingRef,
        lot: booking2.parkingLot.code,
        slot: booking2.parkingSlot.code,
        exp: Math.floor(Date.now() / 1000) - 30,
      },
      env.QR_SIGNING_SECRET,
      { algorithm: 'HS256' }
    );
    const jwtExpiredRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt2}`)
      .send({
        token: expiredJwt,
        gateName: booking2.parkingLot.gateName,
      });
    expect(jwtExpiredRes.status).toBe(410);
    expect(jwtExpiredRes.body.code).toBe('QR_EXPIRED');

    const expiredLogs = await prisma.gateLog.count({
      where: { action: GateAction.EXPIRED_REJECTED },
    });
    expect(expiredLogs).toBe(2);
  });

  it('rejects revoked QR passes and cancelled bookings with 409 QR_REVOKED', async () => {
    const booking = await createTestBooking('AP 39 QR 1005');
    const token = booking.qrPass.signedToken as string;
    const opJwt = signOperatorForBooking(booking, 'GATE-OP-05');
    const driverJwt = signAuthJwt({
      sub: booking.driver.id as string,
      role: 'DRIVER',
      mobileNumber: booking.driver.mobileNumber as string,
    });

    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/cancel`)
      .set('Authorization', `Bearer ${driverJwt}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const verifyRes = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token,
        gateName: booking.parkingLot.gateName,
      });
    expect(verifyRes.status).toBe(409);
    expect(verifyRes.body.code).toBe('QR_REVOKED');
  });

  it('rejects wrong vehicle, wrong lot, and claim-mismatched tokens', async () => {
    const booking = await createTestBooking('AP 39 QR 1006');
    const token = booking.qrPass.signedToken as string;
    const opJwt = signOperatorForBooking(booking, 'GATE-OP-06');

    // Wrong vehicle plate at gate
    const wrongVeh = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token,
        vehicleNumber: 'AP 39 XX 9999',
        gateName: booking.parkingLot.gateName,
      });
    expect(wrongVeh.status).toBe(409);
    expect(wrongVeh.body.code).toBe('VEHICLE_MISMATCH');

    // Wrong parking lot gate
    const wrongLot = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token,
        expectedLotCode: 'P99',
        gateName: booking.parkingLot.gateName,
      });
    expect(wrongLot.status).toBe(409);
    expect(wrongLot.body.code).toBe('LOT_MISMATCH');

    // Signed token with mismatched lot claim stored in DB hash
    const badClaimsToken = jwt.sign(
      {
        jti: booking.qrPass.tokenId,
        ref: booking.bookingRef,
        lot: 'P99',
        slot: booking.parkingSlot.code,
      },
      env.QR_SIGNING_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const badHash = crypto.createHash('sha256').update(badClaimsToken).digest('hex');
    await prisma.qRPass.update({
      where: { bookingId: booking.id },
      data: { signedToken: badClaimsToken, tokenHash: badHash },
    });

    const claimMismatch = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .send({
        token: badClaimsToken,
        gateName: booking.parkingLot.gateName,
      });
    expect(claimMismatch.status).toBe(409);
    expect(claimMismatch.body.code).toBe('QR_CLAIM_MISMATCH');
  });

  it('prevents duplicate gate entries when two simultaneous scans occur on the same QR', async () => {
    const booking = await createTestBooking('AP 39 QR 1007');
    const token = booking.qrPass.signedToken as string;
    const opJwt1 = signOperatorForBooking(booking, 'SCANNER-A');
    const opJwt2 = signOperatorForBooking(booking, 'SCANNER-B');
    const lotBefore = await prisma.parkingLot.findUniqueOrThrow({
      where: { id: booking.parkingLot.id },
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${opJwt1}`)
        .send({
          token,
          gateName: booking.parkingLot.gateName,
          idempotencyKey: 'scan-concurrent-1',
        }),
      request(app)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${opJwt2}`)
        .send({
          token,
          gateName: booking.parkingLot.gateName,
          idempotencyKey: 'scan-concurrent-2',
        }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const failed = r1.status === 409 ? r1 : r2;
    expect(failed.body.code).toBe('DUPLICATE_QR_SCAN');

    const entryCount = await prisma.gateLog.count({
      where: { bookingId: booking.id, action: GateAction.ENTRY_VERIFIED },
    });
    const dupRejectedCount = await prisma.gateLog.count({
      where: { bookingId: booking.id, action: GateAction.DUPLICATE_REJECTED },
    });
    expect(entryCount).toBe(1);
    expect(dupRejectedCount).toBe(1);

    const lotAfter = await prisma.parkingLot.findUniqueOrThrow({
      where: { id: booking.parkingLot.id },
    });
    expect(lotAfter.reservedCount).toBe(lotBefore.reservedCount - 1);
    expect(lotAfter.occupiedCount).toBe(lotBefore.occupiedCount + 1);
  });

  it('replays identical result for repeated requests with the same idempotency key', async () => {
    const booking = await createTestBooking('AP 39 QR 1008');
    const token = booking.qrPass.signedToken as string;
    const opJwt = signOperatorForBooking(booking, 'SCANNER-A');
    const idemKey = 'gate-scan-idem-001';

    const first = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .set('Idempotency-Key', idemKey)
      .send({
        token,
        gateName: booking.parkingLot.gateName,
      });
    expect(first.status).toBe(200);
    expect(first.body.data.action).toBe('ENTRY_VERIFIED');
    expect(first.body.data.idempotentReplay).toBe(false);

    // Retry with the exact same idempotency key (e.g. network retry)
    const retry = await request(app)
      .post('/api/v1/qr/verify')
      .set('Authorization', `Bearer ${opJwt}`)
      .set('Idempotency-Key', idemKey)
      .send({
        token,
        gateName: booking.parkingLot.gateName,
      });
    expect(retry.status).toBe(200);
    expect(retry.body.data.action).toBe('ENTRY_VERIFIED');
    expect(retry.body.data.idempotentReplay).toBe(true);
    expect(retry.body.data.bookingId).toBe(first.body.data.bookingId);

    const logs = await prisma.gateLog.findMany({
      where: { bookingId: booking.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].action).toBe(GateAction.ENTRY_VERIFIED);
    expect(logs[0].operatorId).toBe('SCANNER-A');
  });
});
