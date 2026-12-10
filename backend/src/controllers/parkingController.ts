import type { NextFunction, Request, Response } from 'express';
import { listGhatZones, listParkingLots } from '../services/parkingService.js';

export async function getParkingLotsHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const lots = await listParkingLots();
    res.status(200).json({
      success: true,
      data: lots,
    });
  } catch (err) {
    next(err);
  }
}

export async function getGhatZonesHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const ghats = await listGhatZones();
    res.status(200).json({
      success: true,
      data: ghats,
    });
  } catch (err) {
    next(err);
  }
}
