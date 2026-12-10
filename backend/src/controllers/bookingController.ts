import type { NextFunction, Request, Response } from 'express';
import {
  allocateParkingSlot,
  cancelBooking,
  formatBookingResponse,
  getBookingRoute,
} from '../services/bookingService.js';
import { AppError } from '../utils/errors.js';
import type { AllocateBookingDto } from '../validators/driverValidators.js';

export async function allocateBookingHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const headerIdemKey = req.header('idempotency-key') ?? req.header('x-idempotency-key');
    const body = req.body as AllocateBookingDto;

    // Derive driver identity strictly from verified JWT claims, ignoring any body.driverId
    const booking = await allocateParkingSlot({
      vehicleId: body.vehicleId,
      passengers: body.passengers,
      destinationGhat: body.destinationGhat,
      currentLocation: body.currentLocation,
      originLat: body.originLat,
      originLng: body.originLng,
      authenticatedDriverId: req.auth.driverId,
      idempotencyKey: body.idempotencyKey ?? headerIdemKey ?? undefined,
    });
    res.status(201).json({
      success: true,
      message: 'Parking slot allocated and QR pass issued.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function getBookingHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const booking = await formatBookingResponse(String(req.params.id), req.auth.driverId);
    res.status(200).json({
      success: true,
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function getBookingRouteHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const routeData = await getBookingRoute(String(req.params.id), req.auth.driverId);
    res.status(200).json({
      success: true,
      data: routeData,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelBookingHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication Bearer token is required.');
    }
    const booking = await cancelBooking(String(req.params.id), req.auth.driverId);
    res.status(200).json({
      success: true,
      message: 'Reservation cancelled and slot released.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}
