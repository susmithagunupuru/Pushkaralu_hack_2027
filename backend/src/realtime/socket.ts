import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { verifyAuthJwt } from '../middleware/auth.js';
import type { AuthenticatedUser } from '../types/domain.js';
import { AppError } from '../utils/errors.js';

let io: Server | null = null;

interface SubscriptionAck {
  ok: boolean;
  code?: string;
  message?: string;
  room?: string;
  bookingId?: string;
  bookingRef?: string;
}

type BookingSubscribePayload =
  | string
  | {
      bookingRef?: string;
      bookingId?: string;
      token?: string;
    };

function extractBearerToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('Bearer ')) {
    return trimmed.slice('Bearer '.length).trim() || null;
  }
  return trimmed;
}

export function initSocketServer(httpServer: HttpServer): Server {
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Socket.IO CORS origin not allowed: ${origin}`));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authenticate optional handshake token so public lot updates remain available
  // while driver-specific booking subscriptions require verified identity & ownership.
  io.use((socket, next) => {
    const rawToken =
      extractBearerToken(socket.handshake.auth?.token) ??
      extractBearerToken(socket.handshake.headers?.authorization);

    if (!rawToken) {
      socket.data.auth = null;
      socket.data.authError = 'AUTH_REQUIRED';
      next();
      return;
    }

    try {
      const user = verifyAuthJwt(rawToken);
      socket.data.auth = user;
      socket.data.authError = null;
    } catch (err) {
      socket.data.auth = null;
      socket.data.authError = err instanceof AppError ? err.code : 'INVALID_TOKEN';
    }
    next();
  });

  io.on('connection', (socket) => {
    const handshakeUser = socket.data.auth as AuthenticatedUser | null | undefined;
    if (handshakeUser?.role === 'DRIVER') {
      void socket.join(`driver:${handshakeUser.driverId}`);
    }

    socket.on('subscribe:lot', (lotCode: string) => {
      if (typeof lotCode === 'string' && lotCode.trim()) {
        void socket.join(`lot:${lotCode.trim()}`);
      }
    });

    socket.on(
      'subscribe:booking',
      async (
        payload: BookingSubscribePayload,
        ack?: (result: SubscriptionAck) => void
      ) => {
        const respond = (result: SubscriptionAck) => {
          if (!result.ok) {
            socket.emit('subscription:error', result);
          }
          if (typeof ack === 'function') {
            ack(result);
          }
        };

        let authUser = (socket.data.auth as AuthenticatedUser | null | undefined) ?? null;
        let authError = (socket.data.authError as string | null | undefined) ?? 'AUTH_REQUIRED';

        const inlineToken =
          typeof payload === 'object' && payload !== null
            ? extractBearerToken(payload.token)
            : null;
        if (inlineToken) {
          try {
            authUser = verifyAuthJwt(inlineToken);
            socket.data.auth = authUser;
            socket.data.authError = null;
            if (authUser.role === 'DRIVER') {
              void socket.join(`driver:${authUser.driverId}`);
            }
          } catch (err) {
            authUser = null;
            authError = err instanceof AppError ? err.code : 'INVALID_TOKEN';
          }
        }

        if (!authUser) {
          respond({
            ok: false,
            code: authError,
            message: 'Authentication is required to subscribe to booking updates.',
          });
          return;
        }

        if (authUser.role !== 'DRIVER' && authUser.role !== 'ADMIN') {
          respond({
            ok: false,
            code: 'FORBIDDEN',
            message: 'Role is not authorized to subscribe to booking rooms.',
          });
          return;
        }

        const identifier =
          typeof payload === 'string'
            ? payload.trim()
            : (payload?.bookingRef ?? payload?.bookingId ?? '').trim();

        if (!identifier) {
          respond({
            ok: false,
            code: 'INVALID_REQUEST',
            message: 'bookingRef or bookingId is required.',
          });
          return;
        }

        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            identifier
          );

        const booking = await prisma.booking.findFirst({
          where: isUuid ? { id: identifier } : { bookingRef: identifier },
          select: { id: true, bookingRef: true, driverId: true },
        });

        if (!booking) {
          respond({
            ok: false,
            code: 'BOOKING_NOT_FOUND',
            message: 'Booking record not found.',
          });
          return;
        }

        if (authUser.role === 'DRIVER' && booking.driverId !== authUser.driverId) {
          respond({
            ok: false,
            code: 'FORBIDDEN',
            message: 'You are not authorized to subscribe to this booking.',
          });
          return;
        }

        const bookingRefRoom = `booking:${booking.bookingRef}`;
        const bookingIdRoom = `booking:${booking.id}`;
        await socket.join(bookingRefRoom);
        await socket.join(bookingIdRoom);
        respond({
          ok: true,
          room: bookingRefRoom,
          bookingId: booking.id,
          bookingRef: booking.bookingRef,
        });
      }
    );
  });

  return io;
}

export function getSocketServer(): Server | null {
  return io;
}

export function emitRealtimeEvent(
  event: string,
  payload: unknown,
  room?: string | string[]
): void {
  if (!io) return;
  if (Array.isArray(room)) {
    const rooms = [...new Set(room.filter(Boolean))];
    if (rooms.length === 0) return;
    io.to(rooms).emit(event, payload);
  } else if (room) {
    io.to(room).emit(event, payload);
  } else {
    io.emit(event, payload);
  }
}
