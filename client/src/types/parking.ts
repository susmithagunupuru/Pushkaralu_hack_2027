export type Language = 'en' | 'te' | 'hi';

export type VehicleType = 'Car' | 'Two Wheeler' | 'SUV' | 'Van' | 'Bus' | 'Other';

export type BookingStatus = 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';

export type SlotStatus = 'available' | 'occupied' | 'reserved' | 'disabled';

export type TrafficLevel = 'low' | 'moderate' | 'heavy' | 'closed';

export type GhatCrowdStatus = 'Smooth' | 'Moderate-High' | 'Congested' | 'Restricted';

export interface ParkingSlot {
  id: string; // e.g. 'P1-A01'
  code: string; // e.g. 'A01'
  vehicleType: VehicleType;
  status: SlotStatus;
  bookingId?: string;
}

export interface ParkingArea {
  id: string;
  name: string;
  associatedGhat: string;
  vehicleTypes: VehicleType[];
  capacity: number;
  occupied: number;
  reserved: number;
  disabledCount: number;
  distanceKm: number;
  shuttleFreqMin: number;
  staffCount: number;
  shift: string;
  gateName: string;
  shuttleBay: string;
  status: 'Operational' | 'Near Full' | 'Full' | 'Maintenance';
  corridorId: string;
  enteredToday: number;
  exitedToday: number;
  slots: ParkingSlot[];
}

export interface RouteStepInfo {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  name: string;
  location?: [number, number];
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface Booking {
  id: string; // e.g. 'GSP-2026-8492'
  backendId?: string;
  vehicleNumber: string;
  vehicleType: VehicleType;
  passengers: number;
  mobileNumber: string;
  destinationGhat: string;
  parkingZoneName?: string;
  parkingAreaId: string;
  parkingAreaName: string;
  slotId: string;
  distanceToGhatKm: number;
  estTravelMin: number | null;
  routeSummary: string;
  routeAvailable?: boolean;
  routeDistanceKm?: number | null;
  routeGeometry?: RouteGeometry | null;
  routeSteps?: RouteStepInfo[];
  trafficCongestionLevel?: TrafficLevel;
  originCoords?: { latitude: number; longitude: number };
  lotCoords?: { latitude: number; longitude: number };
  ghatCoords?: { latitude: number; longitude: number };
  qrSignedToken?: string;
  qrImageDataUrl?: string | null;
  qrExpiresAt?: string;
  qrStatus?: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
  allocationScore?: number;
  isBackendBacked?: boolean;
  shuttleBay: string;
  gateName: string;
  status: BookingStatus;
  createdAt: string;
  entryTime?: string;
  exitTime?: string;
  currentLocation: string;
}

export interface GhatInfo {
  id: string;
  name: string;
  location: string;
  registeredPax: number;
  estimatedCrowd: number;
  associatedParkingNames: string;
  crowdStatus: GhatCrowdStatus;
  mapX: number;
  mapY: number;
}

export interface ShuttleDemand {
  ghatId: string;
  ghatName: string;
  regPax: number;
  estShuttlePax: number;
  requiredBuses: number;
  availableBuses: number;
  turnaroundMin: number;
}

export interface TrafficCorridor {
  id: string;
  name: string;
  shortLabel: string;
  level: TrafficLevel;
  autoReroute: boolean;
  updatedAt: string;
}

export interface SystemAlert {
  id: string;
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  timestamp: string;
  read: boolean;
}

export interface StaffSession {
  authenticated: boolean;
  staffId: string;
  staffName: string;
  assignedZoneId: string;
  shift: string;
  online: boolean;
}

export interface AdminSession {
  authenticated: boolean;
  adminId: string;
  adminName: string;
  role: string;
}

export interface AppSettings {
  autoRerouteOnClosure: boolean;
  liveTelemetryPulse: boolean;
  reserveShuttleThresholdPct: number;
}

export interface ParkingState {
  language: Language;
  parkingAreas: ParkingArea[];
  bookings: Booking[];
  activeBookingId: string;
  ghats: GhatInfo[];
  shuttles: ShuttleDemand[];
  corridors: TrafficCorridor[];
  alerts: SystemAlert[];
  staffSession: StaffSession;
  adminSession: AdminSession;
  settings: AppSettings;
  baseRegisteredVehiclesOffset: number;
  basePassengersOffset: number;
}
