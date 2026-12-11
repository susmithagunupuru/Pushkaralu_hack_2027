import type { VehicleType } from '../types/parking';

const configuredApiBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim();

export const API_BASE_URL = (
  configuredApiBase || (import.meta.env.DEV ? '' : 'http://localhost:4000')
).replace(/\/+$/, '');

const configuredSocketUrl = (import.meta.env.VITE_SOCKET_URL ?? '').trim();

export const SOCKET_URL = (
  configuredSocketUrl || (import.meta.env.DEV ? '' : API_BASE_URL)
).replace(/\/+$/, '');

let driverAuthToken: string | null = null;
let authExpiredListener: ((reason: string) => void) | null = null;
let staffAuthToken: string | null = null;
let staffAuthExpiredListener: ((reason: string) => void) | null = null;

export function setDriverAuthSessionToken(token: string | null): void {
  driverAuthToken = token ? token.trim() : null;
}

export function getDriverAuthSessionToken(): string | null {
  return driverAuthToken;
}

export function registerAuthExpiredHandler(handler: ((reason: string) => void) | null): void {
  authExpiredListener = handler;
}

export function setStaffAuthSessionToken(token: string | null): void {
  staffAuthToken = token ? token.trim() : null;
}

export function getStaffAuthSessionToken(): string | null {
  return staffAuthToken;
}

export function registerStaffAuthExpiredHandler(
  handler: ((reason: string) => void) | null
): void {
  staffAuthExpiredListener = handler;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.name = 'ApiError';
  }
}

interface RequestOptions extends RequestInit {
  requiresDriverAuth?: boolean;
  requiresStaffAuth?: boolean;
}

async function requestJson<T>(path: string, init?: RequestOptions): Promise<T> {
  let response: Response;
  const { headers: initHeaders, requiresDriverAuth, requiresStaffAuth, ...restInit } = init ?? {};

  const authHeaders: Record<string, string> = {};
  if (requiresDriverAuth) {
    if (!driverAuthToken) {
      const msg = 'Driver authentication session required. Please sign in to continue.';
      authExpiredListener?.(msg);
      throw new ApiError(401, 'AUTH_REQUIRED', msg);
    }
    authHeaders.Authorization = `Bearer ${driverAuthToken}`;
  } else if (requiresStaffAuth) {
    if (!staffAuthToken) {
      const msg = 'Gate operator session required. Please sign in to continue.';
      staffAuthExpiredListener?.(msg);
      throw new ApiError(401, 'AUTH_REQUIRED', msg);
    }
    authHeaders.Authorization = `Bearer ${staffAuthToken}`;
  }

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...restInit,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...(initHeaders ?? {}),
      },
    });
  } catch (err) {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the FlowGate backend server. Please verify the API is running.',
      (err as Error).message
    );
  }

  let body: {
    success?: boolean;
    code?: string;
    message?: string;
    details?: unknown;
    data?: T;
  } | null = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok || body?.success === false) {
    const errCode = body?.code || `HTTP_${response.status}`;
    const errMsg = body?.message || `Request failed with status ${response.status}.`;
    if (
      requiresDriverAuth &&
      response.status === 401 &&
      (errCode === 'TOKEN_EXPIRED' || errCode === 'INVALID_TOKEN' || errCode === 'AUTH_REQUIRED')
    ) {
      authExpiredListener?.(errMsg);
    }
    if (
      requiresStaffAuth &&
      response.status === 401 &&
      (errCode === 'TOKEN_EXPIRED' || errCode === 'INVALID_TOKEN' || errCode === 'AUTH_REQUIRED')
    ) {
      staffAuthExpiredListener?.(errMsg);
    }
    throw new ApiError(response.status, errCode, errMsg, body?.details);
  }

  return (body?.data ?? body) as T;
}

export interface DriverAuthSessionResponse {
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
  authMode?: 'demo';
  driver: {
    id: string;
    mobileNumber: string;
    preferredLanguage: string;
    createdAt: string;
  };
}

export interface DriverProfileResponse {
  id: string;
  mobileNumber: string;
  preferredLanguage: string;
  createdAt: string;
  vehicles: Array<{
    id: string;
    vehicleNumber: string;
    vehicleType: VehicleType;
    defaultPassengers: number;
  }>;
  bookings: Array<{
    id: string;
    bookingRef: string;
    status: 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';
    destinationGhat: string;
    parkingZoneName: string;
    parkingLotCode: string;
    parkingLotName: string;
    slotCode: string;
    vehicleNumber: string;
    vehicleType: VehicleType;
    passengers: number;
    allocatedAt: string;
    qrStatus: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED' | null;
  }>;
}

export interface RegisterDriverRequest {
  vehicleNumber: string;
  vehicleType: VehicleType;
  passengers: number;
  mobileNumber?: string;
  destinationGhat: string;
  currentLocation: string;
  originLat?: number;
  originLng?: number;
  preferredLanguage?: 'en' | 'te' | 'hi';
}

export interface RegisterDriverResponse {
  driver: {
    id: string;
    mobileNumber: string;
    preferredLanguage: string;
    createdAt: string;
  };
  vehicle: {
    id: string;
    driverId: string;
    vehicleNumber: string;
    vehicleType: VehicleType;
    passengers: number;
    createdAt: string;
  };
  destinationGhat: string;
  passengers: number;
  origin: {
    label: string;
    latitude: number;
    longitude: number;
  };
}

export interface AllocateBookingRequest {
  vehicleId: string;
  passengers: number;
  destinationGhat: string;
  currentLocation: string;
  originLat?: number;
  originLng?: number;
  idempotencyKey?: string;
}

export interface RouteStepDto {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  name: string;
  location?: [number, number];
}

export interface BackendBookingDto {
  id: string;
  bookingRef: string;
  status: 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';
  passengers: number;
  destinationGhat: string;
  origin: {
    label: string;
    latitude: number;
    longitude: number;
  };
  driver: {
    id: string;
    mobileNumber: string;
  };
  vehicle: {
    id: string;
    vehicleNumber: string;
    vehicleType: VehicleType;
  };
  parkingZone: {
    id: string;
    code: string;
    name: string;
    ghatName: string;
    location: string;
    crowdStatus: string;
    latitude: number;
    longitude: number;
  };
  parkingLot: {
    id: string;
    code: string;
    name: string;
    gateName: string;
    shuttleBay: string;
    shuttleFreqMin: number;
    distanceToGhatKm: number;
    corridorName: string;
    trafficCongestionLevel: 'low' | 'moderate' | 'heavy' | 'closed';
    trafficDataSource: string;
    status: string;
    totalCapacity: number;
    availableSlots: number;
    latitude: number;
    longitude: number;
  };
  parkingSlot: {
    id: string;
    code: string;
    slotLabel: string;
    vehicleType: VehicleType;
    status: string;
  };
  route: {
    available: boolean;
    provider: string;
    distanceKm: number | null;
    durationMin: number | null;
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    } | null;
    summary: string | null;
    steps: RouteStepDto[];
  };
  allocation: {
    score: number;
    breakdown: Record<string, unknown>;
    allocatedAt: string;
  };
  qrPass: {
    id: string;
    tokenId: string;
    signedToken: string;
    status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
    expiresAt: string;
    usedAt: string | null;
    qrImageDataUrl: string | null;
    qrSvg: string | null;
  } | null;
  entryTime: string | null;
  exitTime: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

export interface BackendParkingLotDto {
  id: string;
  code: string;
  name: string;
  zoneId: string;
  zoneName: string;
  associatedGhat: string;
  allowedVehicleTypes: VehicleType[];
  totalCapacity: number;
  occupiedCount: number;
  reservedCount: number;
  disabledCount: number;
  availableSlots: number;
  distanceToGhatKm: number;
  shuttleFreqMin: number;
  gateName: string;
  shuttleBay: string;
  corridorId: string;
  corridorName: string;
  trafficCongestionLevel: 'low' | 'moderate' | 'heavy' | 'closed';
  trafficDataSource: string;
  roadAccessibilityScore: number;
  status: string;
  latitude: number;
  longitude: number;
}

export async function demoDriverLoginApi(payload: {
  mobileNumber: string;
  preferredLanguage?: 'en' | 'te' | 'hi';
}): Promise<DriverAuthSessionResponse> {
  return requestJson<DriverAuthSessionResponse>('/api/v1/drivers/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getDriverMeApi(): Promise<DriverProfileResponse> {
  return requestJson<DriverProfileResponse>('/api/v1/drivers/me', {
    requiresDriverAuth: true,
  });
}

export async function registerDriverApi(
  payload: RegisterDriverRequest
): Promise<RegisterDriverResponse> {
  return requestJson<RegisterDriverResponse>('/api/v1/drivers/register', {
    method: 'POST',
    requiresDriverAuth: true,
    body: JSON.stringify(payload),
  });
}

export async function allocateBookingApi(
  payload: AllocateBookingRequest
): Promise<BackendBookingDto> {
  return requestJson<BackendBookingDto>('/api/v1/bookings/allocate', {
    method: 'POST',
    requiresDriverAuth: true,
    headers: {
      'Content-Type': 'application/json',
      ...(payload.idempotencyKey
        ? { 'Idempotency-Key': payload.idempotencyKey }
        : {}),
    },
    body: JSON.stringify(payload),
  });
}

export async function getBookingApi(idOrRef: string): Promise<BackendBookingDto> {
  return requestJson<BackendBookingDto>(`/api/v1/bookings/${encodeURIComponent(idOrRef)}`, {
    requiresDriverAuth: true,
  });
}

export async function getBookingRouteApi(idOrRef: string): Promise<{
  bookingId: string;
  bookingRef: string;
  origin: { label: string; latitude: number; longitude: number };
  destinationLot: {
    code: string;
    name: string;
    latitude: number;
    longitude: number;
    gateName: string;
  };
  route: BackendBookingDto['route'];
}> {
  return requestJson(`/api/v1/bookings/${encodeURIComponent(idOrRef)}/route`, {
    requiresDriverAuth: true,
  });
}

export async function getBookingQrApi(idOrRef: string): Promise<{
  bookingId: string;
  bookingRef: string;
  bookingStatus: string;
  tokenId: string;
  signedToken: string;
  qrStatus: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  usedAt: string | null;
  qrImageDataUrl: string | null;
  qrSvg: string | null;
}> {
  return requestJson(`/api/v1/bookings/${encodeURIComponent(idOrRef)}/qr`, {
    requiresDriverAuth: true,
  });
}

export async function cancelBookingApi(idOrRef: string): Promise<BackendBookingDto> {
  return requestJson<BackendBookingDto>(
    `/api/v1/bookings/${encodeURIComponent(idOrRef)}/cancel`,
    {
      method: 'POST',
      requiresDriverAuth: true,
    }
  );
}

export interface BackendGhatZoneDto {
  id: string;
  code: string;
  name: string;
  ghatName: string;
  location: string;
  crowdStatus: string;
  latitude: number;
  longitude: number;
  lotCount: number;
  totalCapacity: number;
  availableSlots: number;
  associatedParkingNames?: string;
  minDistanceKm?: number | null;
  minShuttleFreqMin?: number | null;
}

export interface DriverBookingHistoryItemDto {
  id: string;
  bookingRef: string;
  status: 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';
  vehicleNumber: string;
  vehicleType: VehicleType;
  passengers: number;
  destinationGhat: string;
  parkingZoneName: string;
  parkingLotCode: string;
  parkingLotName: string;
  slotCode: string;
  gateName: string;
  shuttleBay: string;
  distanceToGhatKm: number;
  routeDistanceKm: number | null;
  routeDurationMin: number | null;
  qrStatus: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED' | null;
  qrExpiresAt: string | null;
  createdAt: string;
  allocatedAt: string;
  entryTime: string | null;
  exitTime: string | null;
  cancelledAt: string | null;
}

export interface DriverBookingHistoryResponse {
  items: DriverBookingHistoryItemDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export async function getDriverBookingsHistoryApi(params?: {
  page?: number;
  limit?: number;
  status?: 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';
}): Promise<DriverBookingHistoryResponse> {
  const search = new URLSearchParams();
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  if (params?.status) search.set('status', params.status);
  const qs = search.toString();
  return requestJson<DriverBookingHistoryResponse>(
    `/api/v1/drivers/bookings${qs ? `?${qs}` : ''}`,
    {
      requiresDriverAuth: true,
    }
  );
}

export async function getParkingLotsApi(): Promise<BackendParkingLotDto[]> {
  return requestJson<BackendParkingLotDto[]>('/api/v1/parking/lots');
}

export async function getGhatZonesApi(): Promise<BackendGhatZoneDto[]> {
  return requestJson<BackendGhatZoneDto[]>('/api/v1/parking/ghats');
}

export interface StaffProfileDto {
  id: string;
  staffCode: string;
  username: string;
  name: string;
  mobileNumber: string;
  role: 'GATE_OPERATOR';
  assignedLotId: string;
  assignedLotCode: string;
  assignedLotName: string;
  assignedZoneCode: string;
  assignedZoneName: string;
  assignedGateName: string;
}

export interface StaffAuthSessionResponse {
  token: string;
  tokenType: 'Bearer';
  expiresAt: string;
  staff: StaffProfileDto;
}

export interface VerifyQrPassResponse {
  idempotentReplay: boolean;
  verified: boolean;
  action: 'ENTRY_VERIFIED' | 'EXIT_VERIFIED';
  bookingId: string;
  bookingRef: string;
  bookingStatus: 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';
  qrStatus: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
  vehicleNumber: string;
  lotCode: string;
  lotName: string;
  slotCode: string;
  gateName: string;
  operatorId: string;
  scannedAt: string;
}

export async function staffLoginApi(payload: {
  identifier: string;
  password: string;
}): Promise<StaffAuthSessionResponse> {
  return requestJson<StaffAuthSessionResponse>('/api/v1/staff/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getStaffMeApi(): Promise<StaffProfileDto> {
  return requestJson<StaffProfileDto>('/api/v1/staff/me', {
    requiresStaffAuth: true,
  });
}

export async function verifyQrPassApi(payload: {
  token: string;
  mode: 'ENTRY' | 'EXIT';
  gateName?: string;
  expectedLotCode?: string;
  idempotencyKey?: string;
}): Promise<VerifyQrPassResponse> {
  return requestJson<VerifyQrPassResponse>('/api/v1/qr/verify', {
    method: 'POST',
    requiresStaffAuth: true,
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
    body: JSON.stringify(payload),
  });
}
