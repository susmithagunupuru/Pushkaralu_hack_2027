export type FrontendVehicleType =
  | 'Car'
  | 'Two Wheeler'
  | 'SUV'
  | 'Van'
  | 'Bus'
  | 'Other';

export interface RouteStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  name: string;
  location?: [number, number]; // [lng, lat]
}

export interface RouteResult {
  available: boolean;
  provider: 'osrm';
  distanceKm: number | null;
  durationMin: number | null;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  } | null;
  summary: string;
  steps: RouteStep[];
  error?: string;
}

export type UserRole = 'DRIVER' | 'GATE_OPERATOR' | 'ADMIN';

export interface OperatorGateAssignment {
  assignedLotCode?: string;
  assignedLotName?: string;
  assignedZoneCode?: string;
  assignedGateName?: string;
}

export interface AuthenticatedUser extends OperatorGateAssignment {
  operatorId: string;
  driverId: string;
  role: UserRole;
  mobileNumber?: string;
  staffCode?: string;
  staffName?: string;
}

export interface OriginLocation {
  label: string;
  latitude: number;
  longitude: number;
}
