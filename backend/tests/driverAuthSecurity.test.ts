import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { initSocketServer } from '../src/realtime/socket.js';
import { seedDatabase } from '../prisma/seed.js';

const app = createApp();

let httpServer: http.Server;
let httpPort = 0;
let osrmServer: http.Server;
let osrmBaseUrl = '';
let fastapiProc: ChildProcess | null = null;

async function startMockOsrmServer(): Promise<string> {
  osrmServer = http.createServer((_req, res) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        code: 'Ok',
        routes: [
          {
            distance: 5200,
            duration: 600,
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
      // wait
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

async function loginDriverViaDemo(mobileNumber: string) {
  const loginRes = await request(app)
    .post('/api/v1/drivers/auth/demo-login')
    .send({ mobileNumber });
  expect(loginRes.status).toBe(200);
  return {
    token: loginRes.body.data.token as string,
    driver: loginRes.body.data.driver as { id: string; mobileNumber: string },
  };
}

interface SocketTestClient {
  ws: WebSocket;
  events: Array<{ name: string; payload: unknown }>;
  subscribeBooking: (payload: unknown) => Promise<{ ok: boolean; code?: string; room?: string }>;
  close: () => Promise<void>;
}

async function connectSocketIoClient(token?: string): Promise<SocketTestClient> {
  const ws = new WebSocket(
    `ws://127.0.0.1:${httpPort}/socket.io/?EIO=4&transport=websocket`
  );
  const events: Array<{ name: string; payload: unknown }> = [];
  const ackWaiters = new Map<number, (data: unknown) => void>();
  let ackSeq = 1;

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg === '2') {
        ws.send('3'); // pong
        return;
      }
      if (msg.startsWith('0')) {
        // EIO open -> send Socket.IO CONNECT packet (with optional auth payload)
        ws.send(token ? `40${JSON.stringify({ token })}` : '40');
        return;
      }
      if (msg.startsWith('40')) {
        clearTimeout(timer);
        resolve();
        return;
      }
      if (msg.startsWith('43')) {
        const match = /^43(\d+)([\s\S]*)$/.exec(msg);
        if (match) {
          const ackId = Number(match[1]);
          const parsed = JSON.parse(match[2]) as unknown[];
          const waiter = ackWaiters.get(ackId);
          if (waiter) {
            ackWaiters.delete(ackId);
            waiter(parsed[0]);
          }
        }
        return;
      }
      if (msg.startsWith('42')) {
        const parsed = JSON.parse(msg.slice(2)) as [string, unknown];
        events.push({ name: parsed[0], payload: parsed[1] });
      }
    });
  });

  return {
    ws,
    events,
    subscribeBooking: (payload: unknown) =>
      new Promise((resolve, reject) => {
        const ackId = ackSeq++;
        const timer = setTimeout(() => {
          ackWaiters.delete(ackId);
          reject(new Error('subscribe:booking ack timeout'));
        }, 4000);
        ackWaiters.set(ackId, (data) => {
          clearTimeout(timer);
          resolve(data as { ok: boolean; code?: string; room?: string });
        });
        ws.send(`42${ackId}${JSON.stringify(['subscribe:booking', payload])}`);
      }),
    close: () =>
      new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}

describe('Driver Authentication, Ownership Authorization & Socket.IO Security', () => {
  beforeAll(async () => {
    osrmBaseUrl = await startMockOsrmServer();
    (env as { OSRM_BASE_URL: string }).OSRM_BASE_URL = osrmBaseUrl;
    (env as { DEMO_AUTH_ENABLED: boolean }).DEMO_AUTH_ENABLED = true;

    await startFastApiAllocationService(18004);
    (env as { ALLOCATION_SERVICE_URL: string }).ALLOCATION_SERVICE_URL = 'http://127.0.0.1:18004';

    httpServer = http.createServer(app);
    initSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    httpPort = (httpServer.address() as { port: number }).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await new Promise<void>((resolve) => osrmServer.close(() => resolve()));
    if (fastapiProc) {
      fastapiProc.kill('SIGTERM');
    }
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    (env as { DEMO_AUTH_ENABLED: boolean }).DEMO_AUTH_ENABLED = true;
    await resetDbToSeed();
  });

  it('fails closed with 503 when DEMO_AUTH_ENABLED is false', async () => {
    (env as { DEMO_AUTH_ENABLED: boolean }).DEMO_AUTH_ENABLED = false;

    const res = await request(app)
      .post('/api/v1/drivers/auth/demo-login')
      .send({ mobileNumber: '+91 98480 61001' });

    expect(res.status).toBe(503);
    expect(res.body.code).toBe('DEMO_AUTH_DISABLED');
    expect(await prisma.driver.count()).toBe(0);
  });

  it('authenticates via demo login when DEMO_AUTH_ENABLED=true, issues DRIVER JWT, rejects invalid mobile, and blocks QR_SIGNING_SECRET forgery', async () => {
    const invalidRes = await request(app)
      .post('/api/v1/drivers/auth/demo-login')
      .send({ mobileNumber: '123' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe('VALIDATION_ERROR');

    const loginRes = await request(app)
      .post('/api/v1/drivers/auth/demo-login')
      .send({ mobileNumber: '+91 98480 61002', preferredLanguage: 'te' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.tokenType).toBe('Bearer');
    expect(loginRes.body.data.authMode).toBe('demo');
    expect(loginRes.body.data.driver.mobileNumber).toBe('+919848061002');
    expect(loginRes.body.data.driver.preferredLanguage).toBe('te');

    const decoded = jwt.verify(loginRes.body.data.token, env.AUTH_JWT_SECRET) as {
      sub: string;
      role: string;
      mobileNumber: string;
    };
    expect(decoded.sub).toBe(loginRes.body.data.driver.id);
    expect(decoded.role).toBe('DRIVER');
    expect(decoded.mobileNumber).toBe('+919848061002');

    // Token must NOT verify under QR_SIGNING_SECRET
    expect(() => jwt.verify(loginRes.body.data.token, env.QR_SIGNING_SECRET)).toThrow();

    // Removed OTP routes must return 404
    const removedOtp = await request(app)
      .post('/api/v1/drivers/auth/otp/request')
      .send({ mobileNumber: '+91 98480 61002' });
    expect(removedOtp.status).toBe(404);
  });

  it('rejects missing, invalid, wrong-secret, expired JWTs and non-DRIVER roles on protected endpoints', async () => {
    const expiredToken = jwt.sign(
      { sub: '00000000-0000-4000-8000-000000000001', role: 'DRIVER' },
      env.AUTH_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: -10 }
    );
    const qrSecretToken = jwt.sign(
      { sub: '00000000-0000-4000-8000-000000000001', role: 'DRIVER' },
      env.QR_SIGNING_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const operatorToken = jwt.sign(
      { sub: 'GATE-OP-01', role: 'GATE_OPERATOR', assignedLotCode: 'P1' },
      env.AUTH_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const endpoints: Array<{ method: 'get' | 'post'; path: string }> = [
      { method: 'post', path: '/api/v1/drivers/register' },
      { method: 'get', path: '/api/v1/drivers/me' },
      { method: 'get', path: '/api/v1/drivers/bookings' },
      { method: 'get', path: '/api/v1/drivers/00000000-0000-4000-8000-000000000001' },
      { method: 'post', path: '/api/v1/bookings/allocate' },
      { method: 'get', path: '/api/v1/bookings/GSP-2026-000001' },
      { method: 'get', path: '/api/v1/bookings/GSP-2026-000001/route' },
      { method: 'get', path: '/api/v1/bookings/GSP-2026-000001/qr' },
      { method: 'post', path: '/api/v1/bookings/GSP-2026-000001/cancel' },
    ];

    for (const ep of endpoints) {
      const noAuth = await request(app)[ep.method](ep.path).send({});
      expect(noAuth.status).toBe(401);
      expect(noAuth.body.code).toBe('AUTH_REQUIRED');

      const badJwt = await request(app)[ep.method](ep.path)
        .set('Authorization', 'Bearer not-a-jwt')
        .send({});
      expect(badJwt.status).toBe(401);
      expect(badJwt.body.code).toBe('INVALID_TOKEN');

      const wrongSecret = await request(app)[ep.method](ep.path)
        .set('Authorization', `Bearer ${qrSecretToken}`)
        .send({});
      expect(wrongSecret.status).toBe(401);
      expect(wrongSecret.body.code).toBe('INVALID_TOKEN');

      const expired = await request(app)[ep.method](ep.path)
        .set('Authorization', `Bearer ${expiredToken}`)
        .send({});
      expect(expired.status).toBe(401);
      expect(expired.body.code).toBe('TOKEN_EXPIRED');

      const wrongRole = await request(app)[ep.method](ep.path)
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({});
      expect(wrongRole.status).toBe(403);
      expect(wrongRole.body.code).toBe('FORBIDDEN');
    }
  });

  it('enforces strict driver ownership across profile, booking, QR, route, cancel, vehicle ownership & vehicle registration', async () => {
    const driverA = await loginDriverViaDemo('+91 98480 62001');
    const driverB = await loginDriverViaDemo('+91 98480 62002');

    // Driver A registers vehicle
    const regA = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverA.token}`)
      .send({
        vehicleNumber: 'AP 39 OW 1001',
        vehicleType: 'Car',
        passengers: 4,
        mobileNumber: '+91 98480 62001',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(regA.status).toBe(201);
    const vehicleA = regA.body.data.vehicle;

    // Driver A cannot spoof another mobileNumber during registration
    const spoofMobileReg = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverA.token}`)
      .send({
        vehicleNumber: 'AP 39 OW 1099',
        vehicleType: 'Car',
        passengers: 2,
        mobileNumber: '+91 98480 62002',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(spoofMobileReg.status).toBe(403);
    expect(spoofMobileReg.body.code).toBe('MOBILE_MISMATCH');

    // Driver B cannot hijack/reassign Driver A's existing vehicleNumber
    const hijackRes = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverB.token}`)
      .send({
        vehicleNumber: 'AP 39 OW 1001',
        vehicleType: 'Car',
        passengers: 2,
        mobileNumber: '+91 98480 62002',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(hijackRes.status).toBe(409);
    expect(hijackRes.body.code).toBe('VEHICLE_OWNERSHIP_CONFLICT');
    const persistedVehicleA = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleA.id } });
    expect(persistedVehicleA.driverId).toBe(driverA.driver.id);

    // Driver B cannot allocate using Driver A's vehicleId even if spoofing driverId in body
    const mismatchAlloc = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverB.token}`)
      .send({
        driverId: driverA.driver.id,
        vehicleId: vehicleA.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(mismatchAlloc.status).toBe(403);
    expect(mismatchAlloc.body.code).toBe('VEHICLE_OWNERSHIP_DENIED');

    // Driver A allocates own booking (without sending driverId, or with driverId ignored)
    const allocA = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverA.token}`)
      .set('Idempotency-Key', 'driver-a-idem-key-01')
      .send({
        vehicleId: vehicleA.id,
        passengers: 4,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(allocA.status).toBe(201);
    const bookingA = allocA.body.data;
    expect(bookingA.driver.id).toBe(driverA.driver.id);

    // Driver A can read own profile, booking, route, QR
    expect(
      (
        await request(app)
          .get(`/api/v1/drivers/${driverA.driver.id}`)
          .set('Authorization', `Bearer ${driverA.token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/bookings/${bookingA.id}`)
          .set('Authorization', `Bearer ${driverA.token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/bookings/${bookingA.bookingRef}/route`)
          .set('Authorization', `Bearer ${driverA.token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/bookings/${bookingA.bookingRef}/qr`)
          .set('Authorization', `Bearer ${driverA.token}`)
      ).status
    ).toBe(200);

    // Driver B cannot read Driver A's profile, booking, route, QR, or cancel it
    const bProfile = await request(app)
      .get(`/api/v1/drivers/${driverA.driver.id}`)
      .set('Authorization', `Bearer ${driverB.token}`);
    expect(bProfile.status).toBe(403);
    expect(bProfile.body.code).toBe('FORBIDDEN');

    const bBooking = await request(app)
      .get(`/api/v1/bookings/${bookingA.bookingRef}`)
      .set('Authorization', `Bearer ${driverB.token}`);
    expect(bBooking.status).toBe(403);
    expect(bBooking.body.code).toBe('FORBIDDEN');

    const bRoute = await request(app)
      .get(`/api/v1/bookings/${bookingA.id}/route`)
      .set('Authorization', `Bearer ${driverB.token}`);
    expect(bRoute.status).toBe(403);
    expect(bRoute.body.code).toBe('FORBIDDEN');

    const bQr = await request(app)
      .get(`/api/v1/bookings/${bookingA.id}/qr`)
      .set('Authorization', `Bearer ${driverB.token}`);
    expect(bQr.status).toBe(403);
    expect(bQr.body.code).toBe('FORBIDDEN');

    const bCancel = await request(app)
      .post(`/api/v1/bookings/${bookingA.id}/cancel`)
      .set('Authorization', `Bearer ${driverB.token}`);
    expect(bCancel.status).toBe(403);
    expect(bCancel.body.code).toBe('FORBIDDEN');

    // Verify Driver B cannot replay Driver A's idempotencyKey
    const regB = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverB.token}`)
      .send({
        vehicleNumber: 'AP 39 OW 2002',
        vehicleType: 'Car',
        passengers: 2,
        mobileNumber: '+91 98480 62002',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    const bIdemRes = await request(app)
      .post('/api/v1/bookings/allocate')
      .set('Authorization', `Bearer ${driverB.token}`)
      .set('Idempotency-Key', 'driver-a-idem-key-01')
      .send({
        vehicleId: regB.body.data.vehicle.id,
        passengers: 2,
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(bIdemRes.status).toBe(403);
    expect(bIdemRes.body.code).toBe('FORBIDDEN');

    // Driver A can cancel own reservation cleanly
    const aCancel = await request(app)
      .post(`/api/v1/bookings/${bookingA.id}/cancel`)
      .set('Authorization', `Bearer ${driverA.token}`);
    expect(aCancel.status).toBe(200);
    expect(aCancel.body.data.status).toBe('CANCELLED');
  });

  it('protects Socket.IO booking rooms, prevents global booking/QR leaks, and preserves Gate Operator QR verification', async () => {
    const driverA = await loginDriverViaDemo('+91 98480 63001');
    const driverB = await loginDriverViaDemo('+91 98480 63002');

    const regA = await request(app)
      .post('/api/v1/drivers/register')
      .set('Authorization', `Bearer ${driverA.token}`)
      .send({
        vehicleNumber: 'AP 39 WS 1001',
        vehicleType: 'Car',
        passengers: 4,
        mobileNumber: '+91 98480 63001',
        destinationGhat: 'Pushkar Ghat',
        currentLocation: 'NH-16 Diwancheruvu Junction',
      });
    expect(regA.status).toBe(201);

    const anonClient = await connectSocketIoClient();
    const expiredClient = await connectSocketIoClient(
      jwt.sign({ sub: driverA.driver.id, role: 'DRIVER' }, env.AUTH_JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: -5,
      })
    );
    const clientA = await connectSocketIoClient(driverA.token);
    const clientB = await connectSocketIoClient(driverB.token);

    try {
      const allocA = await request(app)
        .post('/api/v1/bookings/allocate')
        .set('Authorization', `Bearer ${driverA.token}`)
        .send({
          vehicleId: regA.body.data.vehicle.id,
          passengers: 4,
          destinationGhat: 'Pushkar Ghat',
          currentLocation: 'NH-16 Diwancheruvu Junction',
        });
      expect(allocA.status).toBe(201);
      const bookingA = allocA.body.data;

      // Unauthenticated, expired, and Driver B cannot subscribe to Driver A's booking room
      const anonSub = await anonClient.subscribeBooking({ bookingRef: bookingA.bookingRef });
      expect(anonSub.ok).toBe(false);
      expect(anonSub.code).toBe('AUTH_REQUIRED');

      const expSub = await expiredClient.subscribeBooking({ bookingRef: bookingA.bookingRef });
      expect(expSub.ok).toBe(false);
      expect(expSub.code).toBe('TOKEN_EXPIRED');

      const bSub = await clientB.subscribeBooking({ bookingRef: bookingA.bookingRef });
      expect(bSub.ok).toBe(false);
      expect(bSub.code).toBe('FORBIDDEN');

      // Driver A CAN subscribe to own booking room
      const aSub = await clientA.subscribeBooking({ bookingRef: bookingA.bookingRef });
      expect(aSub.ok).toBe(true);
      expect(aSub.room).toBe(`booking:${bookingA.bookingRef}`);

      // Gate Operator verifies QR pass (existing Gate Operator auth preserved)
      const operatorToken = jwt.sign(
        {
          sub: 'GSP-OP-WS',
          role: 'GATE_OPERATOR',
          assignedLotCode: bookingA.parkingLot.code,
          assignedZoneCode: bookingA.parkingZone.code,
          assignedGateName: bookingA.parkingLot.gateName,
        },
        env.AUTH_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      const verifyRes = await request(app)
        .post('/api/v1/qr/verify')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({
          token: bookingA.qrPass.signedToken,
          mode: 'ENTRY',
        });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.bookingStatus).toBe('OCCUPIED');

      // Allow socket delivery microtask/tick
      await new Promise((r) => setTimeout(r, 100));

      // Driver A receives booking:created, qr:verified, booking:updated & public lot:updated
      expect(clientA.events.some((e) => e.name === 'booking:created')).toBe(true);
      expect(clientA.events.some((e) => e.name === 'qr:verified')).toBe(true);
      expect(clientA.events.some((e) => e.name === 'booking:updated')).toBe(true);
      expect(clientA.events.some((e) => e.name === 'lot:updated')).toBe(true);

      // Unauthenticated socket & Driver B NEVER receive booking:created, booking:updated, or qr:verified
      for (const unauthorizedClient of [anonClient, clientB]) {
        const sensitiveEvents = unauthorizedClient.events.filter(
          (e) =>
            e.name === 'booking:created' ||
            e.name === 'booking:updated' ||
            e.name === 'qr:verified'
        );
        expect(sensitiveEvents).toHaveLength(0);
      }

      // Public parking lot availability updates remain accessible on public sockets
      expect(anonClient.events.some((e) => e.name === 'lot:updated')).toBe(true);
    } finally {
      await Promise.all([
        anonClient.close(),
        expiredClient.close(),
        clientA.close(),
        clientB.close(),
      ]);
    }
  });
});
