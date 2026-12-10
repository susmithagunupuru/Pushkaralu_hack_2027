import { TrafficLevel, VehicleType } from '@prisma/client';
import type { FrontendVehicleType, OriginLocation } from '../types/domain.js';

const FRONTEND_TO_PRISMA_VEHICLE: Record<FrontendVehicleType, VehicleType> = {
  Car: VehicleType.CAR,
  'Two Wheeler': VehicleType.TWO_WHEELER,
  SUV: VehicleType.SUV,
  Van: VehicleType.VAN,
  Bus: VehicleType.BUS,
  Other: VehicleType.OTHER,
};

const PRISMA_TO_FRONTEND_VEHICLE: Record<VehicleType, FrontendVehicleType> = {
  CAR: 'Car',
  TWO_WHEELER: 'Two Wheeler',
  SUV: 'SUV',
  VAN: 'Van',
  BUS: 'Bus',
  OTHER: 'Other',
};

export function toPrismaVehicleType(value: FrontendVehicleType): VehicleType {
  return FRONTEND_TO_PRISMA_VEHICLE[value];
}

export function toFrontendVehicleType(value: VehicleType): FrontendVehicleType {
  return PRISMA_TO_FRONTEND_VEHICLE[value];
}

export function toTrafficString(
  level: TrafficLevel
): 'low' | 'moderate' | 'heavy' | 'closed' {
  switch (level) {
    case TrafficLevel.LOW:
      return 'low';
    case TrafficLevel.MODERATE:
      return 'moderate';
    case TrafficLevel.HEAVY:
      return 'heavy';
    case TrafficLevel.CLOSED:
      return 'closed';
  }
}

export function normalizeVehicleNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, ' ');
}

export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return digits;
}

const KNOWN_ENTRY_POINTS: Record<string, { latitude: number; longitude: number }> = {
  'NH-16 Diwancheruvu Junction': { latitude: 17.0531, longitude: 81.8165 },
  'Morampudi Junction': { latitude: 16.9974, longitude: 81.8051 },
  'Kovvur Toll Gate': { latitude: 17.0190, longitude: 81.7160 },
  'Dowleswaram Barrage Entry': { latitude: 16.9420, longitude: 81.7735 },
};

export function resolveOriginLocation(
  currentLocation: string,
  originLat?: number,
  originLng?: number
): OriginLocation {
  const trimmed = currentLocation.trim() || 'NH-16 Diwancheruvu Junction';

  if (
    typeof originLat === 'number' &&
    typeof originLng === 'number' &&
    Number.isFinite(originLat) &&
    Number.isFinite(originLng)
  ) {
    return {
      label: trimmed,
      latitude: originLat,
      longitude: originLng,
    };
  }

  const gpsMatch = trimmed.match(/GPS\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (gpsMatch) {
    const lat = Number(gpsMatch[1]);
    const lng = Number(gpsMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return {
        label: trimmed,
        latitude: lat,
        longitude: lng,
      };
    }
  }

  const known = KNOWN_ENTRY_POINTS[trimmed];
  if (known) {
    return {
      label: trimmed,
      latitude: known.latitude,
      longitude: known.longitude,
    };
  }

  // Fallback to Rajahmundry NH-16 Diwancheruvu entry when label is custom text
  return {
    label: trimmed,
    latitude: 17.0531,
    longitude: 81.8165,
  };
}
