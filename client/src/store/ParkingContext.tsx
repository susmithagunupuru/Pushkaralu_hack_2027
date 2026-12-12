import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { INITIAL_STATE } from '../data/initialState';
import { TRANSLATIONS } from '../data/i18n';
import {
  adminLoginApi,
  allocateBookingApi,
  ApiError,
  cancelBookingApi,
  demoDriverLoginApi,
  getAdminMeApi,
  getBookingApi,
  getDriverBookingsHistoryApi,
  getDriverMeApi,
  getGhatZonesApi,
  getParkingLotsApi,
  getStaffMeApi,
  registerAdminAuthExpiredHandler,
  registerAuthExpiredHandler,
  registerDriverApi,
  registerStaffAuthExpiredHandler,
  setAdminAuthSessionToken,
  setDriverAuthSessionToken,
  setStaffAuthSessionToken,
  SOCKET_URL,
  staffLoginApi,
  type AdminAuthSessionResponse,
  type AdminProfileDto,
  type BackendBookingDto,
  type BackendGhatZoneDto,
  type BackendParkingLotDto,
  type DriverAuthSessionResponse,
  type DriverBookingHistoryItemDto,
  type DriverBookingHistoryResponse,
  type StaffAuthSessionResponse,
  type StaffProfileDto,
} from '../services/api';
import type {
  Booking,
  GhatCrowdStatus,
  Language,
  ParkingArea,
  ParkingState,
  TrafficLevel,
  VehicleType,
} from '../types/parking';

const STORAGE_KEY = 'godavari_smart_parking_state_v1';
const DRIVER_AUTH_STORAGE_KEY = 'flowgate_driver_auth_v1';
const STAFF_AUTH_STORAGE_KEY = 'flowgate_staff_auth_v1';
const ADMIN_AUTH_STORAGE_KEY = 'flowgate_admin_auth_v1';
const CHANNEL_NAME = 'godavari_smart_parking_sync';

export interface StaffAuthSession {
  token: string;
  expiresAt: string;
  staff: StaffProfileDto;
}

export interface AdminAuthSession {
  token: string;
  expiresAt: string;
  admin: AdminProfileDto;
}

export interface DriverAuthSession {
  token: string;
  expiresAt: string;
  driver: {
    id: string;
    mobileNumber: string;
    preferredLanguage: string;
  };
}

export interface VehicleRegistrationInput {
  vehicleNumber: string;
  vehicleType: VehicleType;
  passengers: number;
  mobileNumber: string;
  destinationGhat: string;
  currentLocation: string;
  originLat?: number;
  originLng?: number;
}

export interface PendingDriverAllocation {
  vehicleId: string;
  input: VehicleRegistrationInput;
  idempotencyKey: string;
}

export interface ComputedKPIs {
  totalCapacity: number;
  totalOccupied: number;
  totalReserved: number;
  totalAvailable: number;
  totalRegisteredVehicles: number;
  totalPassengers: number;
  totalEnteredToday: number;
  totalExitedToday: number;
  totalActiveShuttles: number;
  totalBusDeficit: number;
  activeClosures: number;
}

interface ParkingContextValue {
  state: ParkingState;
  kpis: ComputedKPIs;
  pendingAllocation: PendingDriverAllocation | null;
  driverSession: DriverAuthSession | null;
  driverAuthNotice: string;
  staffAuthSession: StaffAuthSession | null;
  staffAuthChecking: boolean;
  staffAuthNotice: string;
  adminAuthSession: AdminAuthSession | null;
  adminAuthChecking: boolean;
  adminAuthNotice: string;
  liveGhats: BackendGhatZoneDto[];
  ghatsLoading: boolean;
  ghatsError: string | null;
  driverBookings: Booking[];
  activeDriverBooking: Booking | null;
  driverBookingHistory: DriverBookingHistoryItemDto[];
  historyPagination: DriverBookingHistoryResponse['pagination'] | null;
  driverBookingsLoading: boolean;
  driverBookingsError: string | null;
  t: (key: string) => string;
  setLanguage: (lang: Language) => void;
  cycleLanguage: () => void;
  demoDriverLogin: (mobileNumber: string) => Promise<DriverAuthSession>;
  driverLogout: () => void;
  clearDriverAuthNotice: () => void;
  syncBackendGhatZones: () => Promise<void>;
  recoverDriverBookings: (page?: number, limit?: number) => Promise<void>;
  selectDriverBooking: (idOrRef: string) => Promise<Booking | null>;
  submitDriverRegistration: (input: VehicleRegistrationInput) => Promise<PendingDriverAllocation>;
  executePendingAllocation: () => Promise<Booking>;
  refreshActiveBooking: (idOrRef?: string) => Promise<Booking | null>;
  syncBackendParkingLots: () => Promise<void>;
  registerVehicleAndAllocate: (input: VehicleRegistrationInput) => Booking;
  cancelBooking: (bookingId: string) => Promise<void>;
  setActiveBookingId: (bookingId: string) => void;
  staffLogin: (staffId: string, zoneId: string) => void;
  staffLogout: () => void;
  staffSessionLogin: (identifier: string, password: string) => Promise<StaffAuthSession>;
  staffSessionLogout: () => void;
  clearStaffAuthNotice: () => void;
  toggleStaffOnline: () => void;
  setStaffZone: (zoneId: string) => void;
  confirmGateEntry: (bookingId: string) => void;
  confirmGateExit: (bookingId: string) => void;
  toggleSlotStatus: (areaId: string, slotId: string) => void;
  adminLogin: (adminId: string) => void;
  adminLogout: () => void;
  adminSessionLogin: (identifier: string, password: string) => Promise<AdminAuthSession>;
  adminSessionLogout: () => void;
  clearAdminAuthNotice: () => void;
  upsertParkingArea: (input: {
    id?: string;
    name: string;
    associatedGhat: string;
    capacity: number;
    vehicleTypes: VehicleType[];
    staffCount: number;
    shift: string;
    status: ParkingArea['status'];
  }) => void;
  updateGhatStatus: (ghatId: string, crowdStatus: GhatCrowdStatus) => void;
  assignShuttleBuses: (ghatId: string, delta: number) => void;
  updateTrafficCorridor: (corridorId: string, level: TrafficLevel, autoReroute: boolean) => void;
  markAllAlertsRead: () => void;
  updateSettings: (partial: Partial<ParkingState['settings']>) => void;
  simulateTelemetryTick: () => void;
  resetDemoData: () => void;
}

export const ParkingContext = createContext<ParkingContextValue | null>(null);

function formatNowTime(): string {
  const now = new Date();
  return now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

function computeZoneStatus(area: ParkingArea): ParkingArea['status'] {
  if (area.status === 'Maintenance') return 'Maintenance';
  const used = area.occupied + area.reserved;
  if (used >= area.capacity) return 'Full';
  if (used / area.capacity >= 0.85) return 'Near Full';
  return 'Operational';
}

function loadInitialState(): ParkingState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<ParkingState>;
    return {
      ...INITIAL_STATE,
      ...parsed,
      settings: { ...INITIAL_STATE.settings, ...(parsed.settings ?? {}) },
      staffSession: { ...INITIAL_STATE.staffSession, ...(parsed.staffSession ?? {}) },
      adminSession: { ...INITIAL_STATE.adminSession, ...(parsed.adminSession ?? {}) },
    };
  } catch {
    return INITIAL_STATE;
  }
}

export function mapBackendBookingToFrontend(dto: BackendBookingDto): Booking {
  const estTravelMin =
    dto.route.available && typeof dto.route.durationMin === 'number'
      ? dto.route.durationMin
      : null;

  return {
    id: dto.bookingRef,
    backendId: dto.id,
    vehicleNumber: dto.vehicle.vehicleNumber,
    vehicleType: dto.vehicle.vehicleType,
    passengers: dto.passengers,
    mobileNumber: dto.driver.mobileNumber,
    destinationGhat: dto.destinationGhat,
    parkingZoneName: dto.parkingZone.name,
    parkingAreaId: dto.parkingLot.code,
    parkingAreaName: dto.parkingLot.name,
    slotId: dto.parkingSlot.code,
    distanceToGhatKm: dto.parkingLot.distanceToGhatKm,
    estTravelMin,
    routeSummary: dto.route.available
      ? (dto.route.summary ?? `Via ${dto.parkingLot.corridorName}`)
      : 'Road route unavailable',
    routeAvailable: dto.route.available,
    routeDistanceKm: dto.route.distanceKm,
    routeGeometry: dto.route.geometry,
    routeSteps: dto.route.steps,
    trafficCongestionLevel: dto.parkingLot.trafficCongestionLevel,
    originCoords: {
      latitude: dto.origin.latitude,
      longitude: dto.origin.longitude,
    },
    lotCoords: {
      latitude: dto.parkingLot.latitude,
      longitude: dto.parkingLot.longitude,
    },
    ghatCoords: {
      latitude: dto.parkingZone.latitude,
      longitude: dto.parkingZone.longitude,
    },
    qrSignedToken: dto.qrPass?.signedToken,
    qrImageDataUrl: dto.qrPass?.qrImageDataUrl ?? null,
    qrExpiresAt: dto.qrPass?.expiresAt,
    qrStatus: dto.qrPass?.status,
    allocationScore: dto.allocation.score,
    isBackendBacked: true,
    shuttleBay: dto.parkingLot.shuttleBay,
    gateName: dto.parkingLot.gateName,
    status: dto.status,
    createdAt: new Date(dto.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).toUpperCase(),
    entryTime: dto.entryTime
      ? new Date(dto.entryTime).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }).toUpperCase()
      : undefined,
    exitTime: dto.exitTime
      ? new Date(dto.exitTime).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }).toUpperCase()
      : undefined,
    currentLocation: dto.origin.label,
  };
}

function mapLotStatus(status: string): ParkingArea['status'] {
  if (status === 'FULL') return 'Full';
  if (status === 'NEAR_FULL') return 'Near Full';
  if (status === 'MAINTENANCE' || status === 'CLOSED') return 'Maintenance';
  return 'Operational';
}

function isDriverSessionValid(session: DriverAuthSession | null): session is DriverAuthSession {
  if (!session?.token || !session?.expiresAt) return false;
  const expiresMs = Date.parse(session.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > Date.now();
}

function loadInitialDriverSession(): {
  session: DriverAuthSession | null;
  expiredNotice: string;
} {
  try {
    const raw = localStorage.getItem(DRIVER_AUTH_STORAGE_KEY);
    if (!raw) return { session: null, expiredNotice: '' };
    const parsed = JSON.parse(raw) as DriverAuthSession;
    if (!isDriverSessionValid(parsed)) {
      localStorage.removeItem(DRIVER_AUTH_STORAGE_KEY);
      setDriverAuthSessionToken(null);
      return {
        session: null,
        expiredNotice: 'Your driver session has expired. Please sign in again.',
      };
    }
    setDriverAuthSessionToken(parsed.token);
    return { session: parsed, expiredNotice: '' };
  } catch {
    setDriverAuthSessionToken(null);
    return { session: null, expiredNotice: '' };
  }
}

function isStaffSessionValid(session: StaffAuthSession | null): session is StaffAuthSession {
  if (!session?.token || !session?.expiresAt || session?.staff?.role !== 'GATE_OPERATOR') {
    return false;
  }
  const expiresMs = Date.parse(session.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > Date.now();
}

function loadInitialStaffSession(): {
  session: StaffAuthSession | null;
  expiredNotice: string;
} {
  try {
    const raw = localStorage.getItem(STAFF_AUTH_STORAGE_KEY);
    if (!raw) return { session: null, expiredNotice: '' };
    const parsed = JSON.parse(raw) as StaffAuthSession;
    if (!isStaffSessionValid(parsed)) {
      localStorage.removeItem(STAFF_AUTH_STORAGE_KEY);
      setStaffAuthSessionToken(null);
      return {
        session: null,
        expiredNotice: 'Your staff session has expired. Please sign in again.',
      };
    }
    setStaffAuthSessionToken(parsed.token);
    return { session: parsed, expiredNotice: '' };
  } catch {
    setStaffAuthSessionToken(null);
    return { session: null, expiredNotice: '' };
  }
}

function isAdminSessionValid(session: AdminAuthSession | null): session is AdminAuthSession {
  if (!session?.token || !session?.expiresAt || session?.admin?.role !== 'ADMIN') {
    return false;
  }
  const expiresMs = Date.parse(session.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > Date.now();
}

function loadInitialAdminSession(): {
  session: AdminAuthSession | null;
  expiredNotice: string;
} {
  try {
    const raw = localStorage.getItem(ADMIN_AUTH_STORAGE_KEY);
    if (!raw) return { session: null, expiredNotice: '' };
    const parsed = JSON.parse(raw) as AdminAuthSession;
    if (!isAdminSessionValid(parsed)) {
      localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
      setAdminAuthSessionToken(null);
      return {
        session: null,
        expiredNotice: 'Your administrator session has expired. Please sign in again.',
      };
    }
    setAdminAuthSessionToken(parsed.token);
    return { session: parsed, expiredNotice: '' };
  } catch {
    setAdminAuthSessionToken(null);
    return { session: null, expiredNotice: '' };
  }
}

export const ParkingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialStaffAuth = useMemo(() => loadInitialStaffSession(), []);
  const initialAdminAuth = useMemo(() => loadInitialAdminSession(), []);
  const [state, setState] = useState<ParkingState>(() => {
    const loaded = loadInitialState();
    return {
      ...loaded,
      staffSession: {
        ...loaded.staffSession,
        authenticated: Boolean(initialStaffAuth.session),
        staffId: initialStaffAuth.session?.staff.staffCode ?? loaded.staffSession.staffId,
        staffName: initialStaffAuth.session?.staff.name ?? loaded.staffSession.staffName,
        assignedZoneId:
          initialStaffAuth.session?.staff.assignedLotCode ?? loaded.staffSession.assignedZoneId,
      },
      adminSession: {
        ...loaded.adminSession,
        authenticated: Boolean(initialAdminAuth.session),
        adminId: initialAdminAuth.session?.admin.staffCode ?? loaded.adminSession.adminId,
        adminName: initialAdminAuth.session?.admin.name ?? loaded.adminSession.adminName,
      },
    };
  });
  const initialAuth = useMemo(() => loadInitialDriverSession(), []);
  const [driverSession, setDriverSession] = useState<DriverAuthSession | null>(
    initialAuth.session
  );
  const [driverAuthNotice, setDriverAuthNotice] = useState<string>(initialAuth.expiredNotice);
  const [staffAuthSession, setStaffAuthSession] = useState<StaffAuthSession | null>(
    initialStaffAuth.session
  );
  const [staffAuthChecking, setStaffAuthChecking] = useState<boolean>(
    Boolean(initialStaffAuth.session)
  );
  const [staffAuthNotice, setStaffAuthNotice] = useState<string>(initialStaffAuth.expiredNotice);
  const [adminAuthSession, setAdminAuthSession] = useState<AdminAuthSession | null>(
    initialAdminAuth.session
  );
  const [adminAuthChecking, setAdminAuthChecking] = useState<boolean>(
    Boolean(initialAdminAuth.session)
  );
  const [adminAuthNotice, setAdminAuthNotice] = useState<string>(initialAdminAuth.expiredNotice);
  const [liveGhats, setLiveGhats] = useState<BackendGhatZoneDto[]>([]);
  const [ghatsLoading, setGhatsLoading] = useState<boolean>(true);
  const [ghatsError, setGhatsError] = useState<string | null>(null);
  const [driverBookings, setDriverBookings] = useState<Booking[]>([]);
  const [activeDriverBookingId, setActiveDriverBookingId] = useState<string | null>(null);
  const [driverBookingHistory, setDriverBookingHistory] = useState<
    DriverBookingHistoryItemDto[]
  >([]);
  const [historyPagination, setHistoryPagination] = useState<
    DriverBookingHistoryResponse['pagination'] | null
  >(null);
  const [driverBookingsLoading, setDriverBookingsLoading] = useState<boolean>(false);
  const [driverBookingsError, setDriverBookingsError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [pendingAllocation, setPendingAllocation] =
    useState<PendingDriverAllocation | null>(() => {
      try {
        const raw = sessionStorage.getItem('flowgate_pending_allocation');
        return raw ? (JSON.parse(raw) as PendingDriverAllocation) : null;
      } catch {
        return null;
      }
    });

  const persistAndBroadcast = useCallback((next: ParkingState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(CHANNEL_NAME);
        ch.postMessage({ type: 'SYNC', payload: next });
        ch.close();
      }
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const updateState = useCallback(
    (updater: (prev: ParkingState) => ParkingState) => {
      setState((prev) => {
        const next = updater(prev);
        persistAndBroadcast(next);
        return next;
      });
    },
    [persistAndBroadcast]
  );

  // Sync across tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'SYNC' && ev.data?.payload) {
          setState(ev.data.payload);
        }
      };
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      ch?.close();
    };
  }, []);

  // Optional live telemetry pulse
  useEffect(() => {
    if (!state.settings.liveTelemetryPulse) return;
    const id = window.setInterval(() => {
      updateState((prev) => {
        const idx = Math.floor(Math.random() * prev.parkingAreas.length);
        const area = prev.parkingAreas[idx];
        if (!area || area.status === 'Maintenance') return prev;
        const enter = Math.random() > 0.42;
        const free = Math.max(0, area.capacity - area.occupied - area.reserved - area.disabledCount);
        const nextAreas = prev.parkingAreas.map((a, i) => {
          if (i !== idx) return a;
          if (enter && free > 2) {
            const updated = {
              ...a,
              occupied: a.occupied + 1,
              enteredToday: a.enteredToday + 1,
            };
            return { ...updated, status: computeZoneStatus(updated) };
          }
          if (!enter && a.occupied > 5) {
            const updated = {
              ...a,
              occupied: a.occupied - 1,
              exitedToday: a.exitedToday + 1,
            };
            return { ...updated, status: computeZoneStatus(updated) };
          }
          return a;
        });
        return {
          ...prev,
          parkingAreas: nextAreas,
          baseRegisteredVehiclesOffset: enter
            ? prev.baseRegisteredVehiclesOffset + 1
            : prev.baseRegisteredVehiclesOffset,
          basePassengersOffset: enter
            ? prev.basePassengersOffset + 4
            : prev.basePassengersOffset,
        };
      });
    }, 3500);
    return () => window.clearInterval(id);
  }, [state.settings.liveTelemetryPulse, updateState]);

  const kpis = useMemo<ComputedKPIs>(() => {
    const totalCapacity = state.parkingAreas.reduce((acc, a) => acc + a.capacity, 0);
    const totalOccupied = state.parkingAreas.reduce((acc, a) => acc + a.occupied, 0);
    const totalReserved = state.parkingAreas.reduce((acc, a) => acc + a.reserved, 0);
    const totalDisabled = state.parkingAreas.reduce((acc, a) => acc + a.disabledCount, 0);
    const totalAvailable = Math.max(0, totalCapacity - totalOccupied - totalReserved - totalDisabled);
    const totalEnteredToday = state.parkingAreas.reduce((acc, a) => acc + a.enteredToday, 0);
    const totalExitedToday = state.parkingAreas.reduce((acc, a) => acc + a.exitedToday, 0);
    const totalRegisteredVehicles = state.baseRegisteredVehiclesOffset + state.bookings.length;
    const totalPassengers =
      state.basePassengersOffset + state.bookings.reduce((acc, b) => acc + b.passengers, 0);
    const totalActiveShuttles = state.shuttles.reduce((acc, s) => acc + s.availableBuses, 0);
    const totalBusDeficit = state.shuttles.reduce(
      (acc, s) => acc + Math.max(0, s.requiredBuses - s.availableBuses),
      0
    );
    const activeClosures = state.corridors.filter((c) => c.level === 'closed').length;

    return {
      totalCapacity,
      totalOccupied,
      totalReserved,
      totalAvailable,
      totalRegisteredVehicles,
      totalPassengers,
      totalEnteredToday,
      totalExitedToday,
      totalActiveShuttles,
      totalBusDeficit,
      activeClosures,
    };
  }, [state]);

  const t = useCallback(
    (key: string) => TRANSLATIONS[state.language]?.[key] ?? TRANSLATIONS.en[key] ?? key,
    [state.language]
  );

  const setLanguage = useCallback(
    (lang: Language) => {
      updateState((prev) => ({ ...prev, language: lang }));
    },
    [updateState]
  );

  const cycleLanguage = useCallback(() => {
    const order: Language[] = ['en', 'te', 'hi'];
    updateState((prev) => {
      const nextIdx = (order.indexOf(prev.language) + 1) % order.length;
      return { ...prev, language: order[nextIdx] };
    });
  }, [updateState]);

  const syncBackendParkingLots = useCallback(async () => {
    try {
      const lots: BackendParkingLotDto[] = await getParkingLotsApi();
      if (!lots.length) return;
      const lotMap = new Map(lots.map((l) => [l.code, l]));
      updateState((prev) => ({
        ...prev,
        parkingAreas: prev.parkingAreas.map((area) => {
          const remote = lotMap.get(area.id);
          if (!remote) return area;
          return {
            ...area,
            name: remote.name,
            associatedGhat: remote.associatedGhat,
            vehicleTypes: remote.allowedVehicleTypes,
            capacity: remote.totalCapacity,
            occupied: remote.occupiedCount,
            reserved: remote.reservedCount,
            disabledCount: remote.disabledCount,
            distanceKm: remote.distanceToGhatKm,
            shuttleFreqMin: remote.shuttleFreqMin,
            gateName: remote.gateName,
            shuttleBay: remote.shuttleBay,
            status: mapLotStatus(remote.status),
          };
        }),
      }));
    } catch {
      // Backend optional during offline demo preview
    }
  }, [updateState]);

  const syncBackendGhatZones = useCallback(async () => {
    setGhatsLoading(true);
    try {
      const zones = await getGhatZonesApi();
      setLiveGhats(zones);
      setGhatsError(null);
      if (zones.length > 0) {
        const zoneMap = new Map(zones.map((z) => [z.ghatName, z]));
        updateState((prev) => ({
          ...prev,
          ghats: prev.ghats.map((g) => {
            const remote = zoneMap.get(g.name);
            if (!remote) return g;
            const crowd =
              remote.crowdStatus === 'Smooth' ||
              remote.crowdStatus === 'Moderate-High' ||
              remote.crowdStatus === 'Congested' ||
              remote.crowdStatus === 'Restricted'
                ? remote.crowdStatus
                : g.crowdStatus;
            return {
              ...g,
              location: remote.location,
              crowdStatus: crowd,
              associatedParkingNames:
                remote.associatedParkingNames || g.associatedParkingNames,
            };
          }),
        }));
      }
    } catch (err) {
      setGhatsError(
        err instanceof ApiError
          ? err.message
          : 'Unable to fetch live ghat availability from server.'
      );
    } finally {
      setGhatsLoading(false);
    }
  }, [updateState]);

  const clearDriverSession = useCallback((notice = '') => {
    setDriverAuthSessionToken(null);
    setDriverSession(null);
    setPendingAllocation(null);
    setDriverBookings([]);
    setDriverBookingHistory([]);
    setHistoryPagination(null);
    setActiveDriverBookingId(null);
    setDriverBookingsError(null);
    try {
      localStorage.removeItem(DRIVER_AUTH_STORAGE_KEY);
      sessionStorage.removeItem('flowgate_pending_allocation');
    } catch {
      // ignore storage errors
    }
    if (notice) {
      setDriverAuthNotice(notice);
    }
  }, []);

  const recoverDriverBookings = useCallback(
    async (page = 1, limit = 10) => {
      if (!driverSession?.token) {
        setDriverBookings([]);
        setDriverBookingHistory([]);
        setHistoryPagination(null);
        setActiveDriverBookingId(null);
        return;
      }

      setDriverBookingsLoading(true);
      setDriverBookingsError(null);
      try {
        const [profile, history] = await Promise.all([
          getDriverMeApi(),
          getDriverBookingsHistoryApi({ page, limit }),
        ]);

        setDriverBookingHistory(history.items);
        setHistoryPagination(history.pagination);

        // Identify candidate booking IDs to recover full QR + route state from PostgreSQL
        const candidateIds = Array.from(
          new Set([
            ...history.items
              .filter((b) => b.status === 'RESERVED' || b.status === 'OCCUPIED')
              .map((b) => b.id),
            ...profile.bookings.slice(0, 3).map((b) => b.id),
            ...history.items.slice(0, 3).map((b) => b.id),
          ])
        ).slice(0, 5);

        if (candidateIds.length === 0) {
          setDriverBookings([]);
          setActiveDriverBookingId(null);
          return;
        }

        const fetched = await Promise.all(
          candidateIds.map((id) => getBookingApi(id).catch(() => null))
        );
        const mappedList = fetched
          .filter((b): b is BackendBookingDto => b !== null)
          .map(mapBackendBookingToFrontend);

        setDriverBookings(mappedList);
        if (mappedList.length > 0) {
          const preferred =
            mappedList.find((b) => b.status === 'RESERVED' || b.status === 'OCCUPIED') ??
            mappedList[0];
          setActiveDriverBookingId((prevId) =>
            prevId && mappedList.some((b) => b.id === prevId) ? prevId : preferred.id
          );
        } else {
          setActiveDriverBookingId(null);
        }
      } catch (err) {
        setDriverBookingsError(
          err instanceof ApiError
            ? err.message
            : 'Unable to recover your booking history from server.'
        );
      } finally {
        setDriverBookingsLoading(false);
      }
    },
    [driverSession?.token]
  );

  const selectDriverBooking = useCallback(async (idOrRef: string): Promise<Booking | null> => {
    try {
      const dto = await getBookingApi(idOrRef);
      const mapped = mapBackendBookingToFrontend(dto);
      setDriverBookings((prev) =>
        prev.some((b) => b.id === mapped.id)
          ? prev.map((b) => (b.id === mapped.id ? mapped : b))
          : [mapped, ...prev]
      );
      setActiveDriverBookingId(mapped.id);
      return mapped;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    registerAuthExpiredHandler((reason) => {
      clearDriverSession(
        reason || 'Your driver session has expired. Please sign in again.'
      );
    });
    return () => registerAuthExpiredHandler(null);
  }, [clearDriverSession]);

  const clearStaffSession = useCallback(
    (notice = '') => {
      setStaffAuthSessionToken(null);
      setStaffAuthSession(null);
      setStaffAuthChecking(false);
      try {
        localStorage.removeItem(STAFF_AUTH_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      updateState((prev) => ({
        ...prev,
        staffSession: { ...prev.staffSession, authenticated: false },
      }));
      if (notice) {
        setStaffAuthNotice(notice);
      }
    },
    [updateState]
  );

  useEffect(() => {
    registerStaffAuthExpiredHandler((reason) => {
      clearStaffSession(
        reason || 'Your gate operator session has expired. Please sign in again.'
      );
    });
    return () => registerStaffAuthExpiredHandler(null);
  }, [clearStaffSession]);

  useEffect(() => {
    if (!staffAuthSession) {
      setStaffAuthChecking(false);
      return;
    }
    const msRemaining = Date.parse(staffAuthSession.expiresAt) - Date.now();
    if (!Number.isFinite(msRemaining) || msRemaining <= 0) {
      clearStaffSession('Your gate operator session has expired. Please sign in again.');
      return;
    }
    const timer = window.setTimeout(() => {
      clearStaffSession('Your gate operator session has expired. Please sign in again.');
    }, Math.min(msRemaining, 2147483647));
    return () => window.clearTimeout(timer);
  }, [staffAuthSession, clearStaffSession]);

  useEffect(() => {
    if (!staffAuthSession?.token) {
      setStaffAuthChecking(false);
      return;
    }
    let cancelled = false;
    setStaffAuthChecking(true);
    void getStaffMeApi()
      .then((profile) => {
        if (cancelled) return;
        setStaffAuthSession((prev) => {
          if (!prev) return prev;
          const updated: StaffAuthSession = { ...prev, staff: profile };
          try {
            localStorage.setItem(STAFF_AUTH_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage errors
          }
          return updated;
        });
        updateState((prev) => ({
          ...prev,
          staffSession: {
            ...prev.staffSession,
            authenticated: true,
            staffId: profile.staffCode,
            staffName: profile.name,
            assignedZoneId: profile.assignedLotCode,
          },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearStaffSession(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setStaffAuthChecking(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [staffAuthSession?.token, clearStaffSession, updateState]);

  const clearAdminSession = useCallback(
    (notice = '') => {
      setAdminAuthSessionToken(null);
      setAdminAuthSession(null);
      setAdminAuthChecking(false);
      try {
        localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      updateState((prev) => ({
        ...prev,
        adminSession: { ...prev.adminSession, authenticated: false },
      }));
      if (notice) {
        setAdminAuthNotice(notice);
      }
    },
    [updateState]
  );

  useEffect(() => {
    registerAdminAuthExpiredHandler((reason) => {
      clearAdminSession(
        reason || 'Your administrator session has expired. Please sign in again.'
      );
    });
    return () => registerAdminAuthExpiredHandler(null);
  }, [clearAdminSession]);

  useEffect(() => {
    if (!adminAuthSession) {
      setAdminAuthChecking(false);
      return;
    }
    const msRemaining = Date.parse(adminAuthSession.expiresAt) - Date.now();
    if (!Number.isFinite(msRemaining) || msRemaining <= 0) {
      clearAdminSession('Your administrator session has expired. Please sign in again.');
      return;
    }
    const timer = window.setTimeout(() => {
      clearAdminSession('Your administrator session has expired. Please sign in again.');
    }, Math.min(msRemaining, 2147483647));
    return () => window.clearTimeout(timer);
  }, [adminAuthSession, clearAdminSession]);

  useEffect(() => {
    if (!adminAuthSession?.token) {
      setAdminAuthChecking(false);
      return;
    }
    let cancelled = false;
    setAdminAuthChecking(true);
    void getAdminMeApi()
      .then((profile) => {
        if (cancelled) return;
        setAdminAuthSession((prev) => {
          if (!prev) return prev;
          const updated: AdminAuthSession = { ...prev, admin: profile };
          try {
            localStorage.setItem(ADMIN_AUTH_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage errors
          }
          return updated;
        });
        updateState((prev) => ({
          ...prev,
          adminSession: {
            ...prev.adminSession,
            authenticated: true,
            adminId: profile.staffCode,
            adminName: profile.name,
          },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearAdminSession(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAdminAuthChecking(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [adminAuthSession?.token, clearAdminSession, updateState]);

  useEffect(() => {
    if (!driverSession) return;
    const msRemaining = Date.parse(driverSession.expiresAt) - Date.now();
    if (!Number.isFinite(msRemaining) || msRemaining <= 0) {
      clearDriverSession('Your driver session has expired. Please sign in again.');
      return;
    }
    const timer = window.setTimeout(() => {
      clearDriverSession('Your driver session has expired. Please sign in again.');
    }, Math.min(msRemaining, 2147483647));
    return () => window.clearTimeout(timer);
  }, [driverSession, clearDriverSession]);

  useEffect(() => {
    void syncBackendParkingLots();
    void syncBackendGhatZones();
    const socket = io(SOCKET_URL || undefined, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: driverSession?.token ? { token: driverSession.token } : undefined,
    });
    socketRef.current = socket;

    socket.on('lot:updated', () => {
      void syncBackendParkingLots();
      void syncBackendGhatZones();
    });

    const applyRealtimeBookingState = (payload: {
      bookingRef?: string;
      status?: Booking['status'];
      bookingStatus?: Booking['status'];
      qrStatus?: Booking['qrStatus'];
    }) => {
      const ref = payload?.bookingRef;
      const nextStatus = payload?.status ?? payload?.bookingStatus;
      if (!ref || !nextStatus) return;

      setDriverBookings((prev) =>
        prev.map((b) =>
          b.id === ref
            ? {
                ...b,
                status: nextStatus,
                qrStatus: payload.qrStatus ?? b.qrStatus,
              }
            : b
        )
      );
      setDriverBookingHistory((prev) =>
        prev.map((h) =>
          h.bookingRef === ref
            ? {
                ...h,
                status: nextStatus,
                qrStatus: payload.qrStatus ?? h.qrStatus,
              }
            : h
        )
      );
      updateState((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === ref
            ? {
                ...b,
                status: nextStatus,
                qrStatus: payload.qrStatus ?? b.qrStatus,
              }
            : b
        ),
      }));
    };

    socket.on('booking:updated', applyRealtimeBookingState);
    socket.on('qr:verified', applyRealtimeBookingState);
    socket.on('subscription:error', (err: { code?: string; message?: string }) => {
      if (err?.code === 'TOKEN_EXPIRED' || err?.code === 'INVALID_TOKEN') {
        clearDriverSession(err.message || 'Your driver session has expired.');
      }
    });

    return () => {
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [
    driverSession?.token,
    syncBackendParkingLots,
    syncBackendGhatZones,
    updateState,
    clearDriverSession,
  ]);

  // Recover driver bookings and QR passes automatically on page refresh / session restoration
  useEffect(() => {
    if (driverSession?.token) {
      void recoverDriverBookings(1, 10);
    }
  }, [driverSession?.token, recoverDriverBookings]);

  const activeDriverBooking = useMemo<Booking | null>(() => {
    if (driverBookings.length === 0) return null;
    return (
      driverBookings.find((b) => b.id === activeDriverBookingId) ?? driverBookings[0] ?? null
    );
  }, [driverBookings, activeDriverBookingId]);

  const activeBackendBookingRef = activeDriverBooking?.id ?? null;

  useEffect(() => {
    if (!driverSession?.token || !activeBackendBookingRef || !socketRef.current) return;
    socketRef.current.emit('subscribe:booking', { bookingRef: activeBackendBookingRef });
  }, [driverSession?.token, activeBackendBookingRef]);

  const demoDriverLogin = useCallback(
    async (mobileNumber: string) => {
      const auth: DriverAuthSessionResponse = await demoDriverLoginApi({
        mobileNumber: mobileNumber.trim(),
        preferredLanguage: state.language,
      });
      const nextSession: DriverAuthSession = {
        token: auth.token,
        expiresAt: auth.expiresAt,
        driver: {
          id: auth.driver.id,
          mobileNumber: auth.driver.mobileNumber,
          preferredLanguage: auth.driver.preferredLanguage,
        },
      };
      setDriverAuthSessionToken(nextSession.token);
      setDriverSession(nextSession);
      setDriverAuthNotice('');
      try {
        localStorage.setItem(DRIVER_AUTH_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // ignore storage errors
      }

      return nextSession;
    },
    [state.language]
  );

  const driverLogout = useCallback(() => {
    clearDriverSession('');
  }, [clearDriverSession]);

  const clearDriverAuthNotice = useCallback(() => {
    setDriverAuthNotice('');
  }, []);

  const submitDriverRegistration = useCallback(
    async (input: VehicleRegistrationInput): Promise<PendingDriverAllocation> => {
      const res = await registerDriverApi({
        vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
        vehicleType: input.vehicleType,
        passengers: Math.max(1, Number(input.passengers) || 1),
        mobileNumber: input.mobileNumber.trim(),
        destinationGhat: input.destinationGhat,
        currentLocation: input.currentLocation,
        originLat: input.originLat,
        originLng: input.originLng,
        preferredLanguage: state.language,
      });

      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `fg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const pending: PendingDriverAllocation = {
        vehicleId: res.vehicle.id,
        input: {
          ...input,
          vehicleNumber: res.vehicle.vehicleNumber,
          originLat: res.origin.latitude,
          originLng: res.origin.longitude,
        },
        idempotencyKey,
      };
      setPendingAllocation(pending);
      try {
        sessionStorage.setItem('flowgate_pending_allocation', JSON.stringify(pending));
      } catch {
        // ignore storage errors
      }
      return pending;
    },
    [state.language]
  );

  const executePendingAllocation = useCallback(async (): Promise<Booking> => {
    if (!pendingAllocation) {
      throw new Error('No pending driver registration found. Please register your vehicle first.');
    }
    const dto = await allocateBookingApi({
      vehicleId: pendingAllocation.vehicleId,
      passengers: pendingAllocation.input.passengers,
      destinationGhat: pendingAllocation.input.destinationGhat,
      currentLocation: pendingAllocation.input.currentLocation,
      originLat: pendingAllocation.input.originLat,
      originLng: pendingAllocation.input.originLng,
      idempotencyKey: pendingAllocation.idempotencyKey,
    });

    const mapped = mapBackendBookingToFrontend(dto);
    setDriverBookings((prev) =>
      prev.some((b) => b.id === mapped.id)
        ? prev.map((b) => (b.id === mapped.id ? mapped : b))
        : [mapped, ...prev]
    );
    setActiveDriverBookingId(mapped.id);
    updateState((prev) => {
      const exists = prev.bookings.some((b) => b.id === mapped.id);
      const nextBookings = exists
        ? prev.bookings.map((b) => (b.id === mapped.id ? mapped : b))
        : [mapped, ...prev.bookings];
      return {
        ...prev,
        bookings: nextBookings,
        activeBookingId: mapped.id,
      };
    });
    setPendingAllocation(null);
    try {
      sessionStorage.removeItem('flowgate_pending_allocation');
    } catch {
      // ignore
    }
    void syncBackendParkingLots();
    void syncBackendGhatZones();
    void recoverDriverBookings(1, 10);
    return mapped;
  }, [
    pendingAllocation,
    syncBackendParkingLots,
    syncBackendGhatZones,
    recoverDriverBookings,
    updateState,
  ]);

  const refreshActiveBooking = useCallback(
    async (idOrRef?: string): Promise<Booking | null> => {
      const target = idOrRef ?? activeDriverBookingId ?? state.activeBookingId;
      if (!target) return null;
      try {
        const dto = await getBookingApi(target);
        const mapped = mapBackendBookingToFrontend(dto);
        setDriverBookings((prev) =>
          prev.some((b) => b.id === mapped.id)
            ? prev.map((b) => (b.id === mapped.id ? mapped : b))
            : [mapped, ...prev]
        );
        updateState((prev) => ({
          ...prev,
          bookings: prev.bookings.some((b) => b.id === mapped.id)
            ? prev.bookings.map((b) => (b.id === mapped.id ? mapped : b))
            : [mapped, ...prev.bookings],
        }));
        return mapped;
      } catch {
        return null;
      }
    },
    [activeDriverBookingId, state.activeBookingId, updateState]
  );

  const registerVehicleAndAllocate = useCallback(
    (input: VehicleRegistrationInput): Booking => {
      const cleanVeh = input.vehicleNumber.trim().toUpperCase();
      const bookingCode = `GSP-2026-${Math.floor(1000 + Math.random() * 8999)}`;
      let createdBooking!: Booking;

      updateState((prev) => {
        const corridorMap = new Map(prev.corridors.map((c) => [c.id, c]));
        // Score candidate zones
        const candidates = prev.parkingAreas
          .filter((a) => a.status !== 'Maintenance' && a.status !== 'Full')
          .map((area) => {
            const free = area.capacity - area.occupied - area.reserved - area.disabledCount;
            if (free <= 0) return null;
            const ghatMatch = area.associatedGhat === input.destinationGhat ? 100 : 0;
            const typeMatch = area.vehicleTypes.includes(input.vehicleType) ? 40 : 5;
            const corridor = corridorMap.get(area.corridorId);
            let roadPenalty = 0;
            if (corridor?.level === 'closed') roadPenalty = -80;
            else if (corridor?.level === 'heavy') roadPenalty = -20;
            else if (corridor?.level === 'moderate') roadPenalty = -5;

            const capBonus = Math.min(25, Math.floor((free / area.capacity) * 25));
            const score = ghatMatch + typeMatch + roadPenalty + capBonus - area.distanceKm * 2;
            return { area, score, corridor };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .sort((a, b) => b.score - a.score);

        const chosen = candidates[0]?.area ?? prev.parkingAreas[0];
        const corridor = corridorMap.get(chosen.corridorId);

        // Find available slot in matrix or allocate next slot number
        const openSlot =
          chosen.slots.find(
            (s) => s.status === 'available' && s.vehicleType === input.vehicleType
          ) ?? chosen.slots.find((s) => s.status === 'available');

        const slotId =
          openSlot?.id ??
          `${chosen.id}-B${String((chosen.occupied + chosen.reserved + 1) % 99).padStart(2, '0')}`;

        const extraTime =
          corridor?.level === 'closed'
            ? 9
            : corridor?.level === 'heavy'
              ? 6
              : corridor?.level === 'moderate'
                ? 2
                : 0;
        const estTravelMin = Math.max(8, Math.round(chosen.distanceKm * 9 + 4 + extraTime));
        const routeSummary =
          corridor?.level === 'closed' || corridor?.level === 'heavy'
            ? 'Via NH-16 Bypass (Auto-Rerouted)'
            : corridor?.id === 'road-stadium'
              ? 'Via NH-16 Bypass & Stadium Road'
              : `Via ${corridor?.name ?? 'NH-16 Bypass'}`;

        createdBooking = {
          id: bookingCode,
          vehicleNumber: cleanVeh,
          vehicleType: input.vehicleType,
          passengers: Math.max(1, input.passengers),
          mobileNumber: input.mobileNumber.trim(),
          destinationGhat: input.destinationGhat,
          parkingAreaId: chosen.id,
          parkingAreaName: chosen.name,
          slotId,
          distanceToGhatKm: chosen.distanceKm,
          estTravelMin,
          routeSummary,
          shuttleBay: chosen.shuttleBay,
          gateName: chosen.gateName,
          status: 'RESERVED',
          createdAt: formatNowTime(),
          currentLocation: input.currentLocation,
        };

        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== chosen.id) return a;
          const updatedSlots = openSlot
            ? a.slots.map((s) =>
                s.id === openSlot.id
                  ? { ...s, status: 'reserved' as const, bookingId: bookingCode }
                  : s
              )
            : a.slots;
          const updated = {
            ...a,
            reserved: a.reserved + 1,
            slots: updatedSlots,
          };
          return { ...updated, status: computeZoneStatus(updated) };
        });

        const nextGhats = prev.ghats.map((g) =>
          g.name === input.destinationGhat
            ? { ...g, registeredPax: g.registeredPax + input.passengers }
            : g
        );

        const nextAlerts = [
          {
            id: `al-${Date.now()}`,
            title: `New Pass Issued: ${cleanVeh}`,
            detail: `Allocated ${slotId} at ${chosen.name} for ${input.destinationGhat}.`,
            severity: 'info' as const,
            timestamp: formatNowTime(),
            read: false,
          },
          ...prev.alerts.slice(0, 14),
        ];

        return {
          ...prev,
          parkingAreas: nextAreas,
          ghats: nextGhats,
          bookings: [createdBooking, ...prev.bookings],
          activeBookingId: bookingCode,
          alerts: nextAlerts,
        };
      });

      return createdBooking;
    },
    [updateState]
  );

  const cancelBooking = useCallback(
    async (bookingId: string) => {
      const target =
        driverBookings.find((b) => b.id === bookingId) ??
        state.bookings.find((b) => b.id === bookingId);
      if (target?.isBackendBacked || driverSession?.token) {
        await cancelBookingApi(target?.backendId ?? bookingId);
        void syncBackendParkingLots();
        void syncBackendGhatZones();
        void recoverDriverBookings(historyPagination?.page ?? 1, historyPagination?.limit ?? 10);
      }

      setDriverBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId || b.backendId === bookingId
            ? { ...b, status: 'CANCELLED' as const, qrStatus: 'REVOKED' as const }
            : b
        )
      );
      setDriverBookingHistory((prev) =>
        prev.map((h) =>
          h.bookingRef === bookingId || h.id === bookingId
            ? { ...h, status: 'CANCELLED' as const, qrStatus: 'REVOKED' as const }
            : h
        )
      );

      updateState((prev) => {
        const prevTarget = prev.bookings.find((b) => b.id === bookingId);
        if (!prevTarget || prevTarget.status !== 'RESERVED') return prev;
        const nextBookings = prev.bookings.map((b) =>
          b.id === bookingId
            ? { ...b, status: 'CANCELLED' as const, qrStatus: 'REVOKED' as const }
            : b
        );
        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== prevTarget.parkingAreaId) return a;
          const updated = {
            ...a,
            reserved: Math.max(0, a.reserved - 1),
            slots: a.slots.map((s) =>
              s.id === prevTarget.slotId || s.bookingId === bookingId
                ? { ...s, status: 'available' as const, bookingId: undefined }
                : s
            ),
          };
          return { ...updated, status: computeZoneStatus(updated) };
        });
        return {
          ...prev,
          bookings: nextBookings,
          parkingAreas: nextAreas,
        };
      });
    },
    [
      driverBookings,
      driverSession?.token,
      historyPagination?.limit,
      historyPagination?.page,
      recoverDriverBookings,
      state.bookings,
      syncBackendGhatZones,
      syncBackendParkingLots,
      updateState,
    ]
  );

  const setActiveBookingId = useCallback(
    (bookingId: string) => {
      setActiveDriverBookingId(bookingId);
      updateState((prev) => ({ ...prev, activeBookingId: bookingId }));
    },
    [updateState]
  );

  const staffLogin = useCallback(
    (staffId: string, zoneId: string) => {
      updateState((prev) => ({
        ...prev,
        staffSession: {
          ...prev.staffSession,
          authenticated: true,
          staffId: staffId.trim() || 'GSP-STF-042',
          assignedZoneId: zoneId || 'P1',
        },
      }));
    },
    [updateState]
  );

  const staffSessionLogin = useCallback(
    async (identifier: string, password: string): Promise<StaffAuthSession> => {
      const auth: StaffAuthSessionResponse = await staffLoginApi({
        identifier: identifier.trim(),
        password,
      });
      const nextSession: StaffAuthSession = {
        token: auth.token,
        expiresAt: auth.expiresAt,
        staff: auth.staff,
      };
      setStaffAuthSessionToken(nextSession.token);
      setStaffAuthSession(nextSession);
      setStaffAuthChecking(false);
      setStaffAuthNotice('');
      try {
        localStorage.setItem(STAFF_AUTH_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // ignore storage errors
      }
      updateState((prev) => ({
        ...prev,
        staffSession: {
          ...prev.staffSession,
          authenticated: true,
          staffId: auth.staff.staffCode,
          staffName: auth.staff.name,
          assignedZoneId: auth.staff.assignedLotCode,
        },
      }));
      return nextSession;
    },
    [updateState]
  );

  const staffSessionLogout = useCallback(() => {
    clearStaffSession('');
  }, [clearStaffSession]);

  const clearStaffAuthNotice = useCallback(() => {
    setStaffAuthNotice('');
  }, []);

  const staffLogout = useCallback(() => {
    clearStaffSession('');
  }, [clearStaffSession]);

  const toggleStaffOnline = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      staffSession: { ...prev.staffSession, online: !prev.staffSession.online },
    }));
  }, [updateState]);

  const setStaffZone = useCallback(
    (zoneId: string) => {
      updateState((prev) => ({
        ...prev,
        staffSession: { ...prev.staffSession, assignedZoneId: zoneId },
      }));
    },
    [updateState]
  );

  const confirmGateEntry = useCallback(
    (bookingId: string) => {
      const now = formatNowTime();
      updateState((prev) => {
        const target = prev.bookings.find((b) => b.id === bookingId);
        if (!target || target.status !== 'RESERVED') return prev;
        const nextBookings = prev.bookings.map((b) =>
          b.id === bookingId
            ? { ...b, status: 'OCCUPIED' as const, entryTime: now, currentLocation: target.parkingAreaName }
            : b
        );
        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== target.parkingAreaId) return a;
          const updated = {
            ...a,
            reserved: Math.max(0, a.reserved - 1),
            occupied: a.occupied + 1,
            enteredToday: a.enteredToday + 1,
            slots: a.slots.map((s) =>
              s.id === target.slotId || s.bookingId === bookingId
                ? { ...s, status: 'occupied' as const, bookingId }
                : s
            ),
          };
          return { ...updated, status: computeZoneStatus(updated) };
        });
        return {
          ...prev,
          bookings: nextBookings,
          parkingAreas: nextAreas,
          alerts: [
            {
              id: `al-${Date.now()}`,
              title: `Gate Entry Confirmed: ${target.vehicleNumber}`,
              detail: `Entered ${target.parkingAreaName} • Slot ${target.slotId} at ${now}.`,
              severity: 'success' as const,
              timestamp: now,
              read: false,
            },
            ...prev.alerts.slice(0, 14),
          ],
        };
      });
    },
    [updateState]
  );

  const confirmGateExit = useCallback(
    (bookingId: string) => {
      const now = formatNowTime();
      updateState((prev) => {
        const target = prev.bookings.find((b) => b.id === bookingId);
        if (!target || target.status !== 'OCCUPIED') return prev;
        const nextBookings = prev.bookings.map((b) =>
          b.id === bookingId
            ? { ...b, status: 'COMPLETED' as const, exitTime: now, currentLocation: 'Departed' }
            : b
        );
        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== target.parkingAreaId) return a;
          const updated = {
            ...a,
            occupied: Math.max(0, a.occupied - 1),
            exitedToday: a.exitedToday + 1,
            slots: a.slots.map((s) =>
              s.id === target.slotId || s.bookingId === bookingId
                ? { ...s, status: 'available' as const, bookingId: undefined }
                : s
            ),
          };
          return { ...updated, status: computeZoneStatus(updated) };
        });
        return {
          ...prev,
          bookings: nextBookings,
          parkingAreas: nextAreas,
          alerts: [
            {
              id: `al-${Date.now()}`,
              title: `Gate Exit Completed: ${target.vehicleNumber}`,
              detail: `Slot ${target.slotId} freed at ${target.parkingAreaName} (${now}).`,
              severity: 'info' as const,
              timestamp: now,
              read: false,
            },
            ...prev.alerts.slice(0, 14),
          ],
        };
      });
    },
    [updateState]
  );

  const toggleSlotStatus = useCallback(
    (areaId: string, slotId: string) => {
      updateState((prev) => {
        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== areaId) return a;
          let disabledDelta = 0;
          let occupiedDelta = 0;
          let reservedDelta = 0;
          const nextSlots = a.slots.map((s) => {
            if (s.id !== slotId) return s;
            if (s.status === 'disabled') {
              disabledDelta = -1;
              return { ...s, status: 'available' as const };
            }
            if (s.status === 'available') {
              disabledDelta = 1;
              return { ...s, status: 'disabled' as const };
            }
            if (s.status === 'occupied') {
              occupiedDelta = -1;
              return { ...s, status: 'available' as const, bookingId: undefined };
            }
            if (s.status === 'reserved') {
              reservedDelta = -1;
              return { ...s, status: 'available' as const, bookingId: undefined };
            }
            return s;
          });
          const updated: ParkingArea = {
            ...a,
            disabledCount: Math.max(0, a.disabledCount + disabledDelta),
            occupied: Math.max(0, a.occupied + occupiedDelta),
            reserved: Math.max(0, a.reserved + reservedDelta),
            slots: nextSlots,
          };
          return { ...updated, status: computeZoneStatus(updated) };
        });
        return { ...prev, parkingAreas: nextAreas };
      });
    },
    [updateState]
  );

  const adminLogin = useCallback(
    (adminId: string) => {
      updateState((prev) => ({
        ...prev,
        adminSession: {
          ...prev.adminSession,
          authenticated: true,
          adminId: adminId.trim() || 'CMD-AP-2026-01',
        },
      }));
    },
    [updateState]
  );

  const adminSessionLogin = useCallback(
    async (identifier: string, password: string): Promise<AdminAuthSession> => {
      const auth: AdminAuthSessionResponse = await adminLoginApi({
        identifier: identifier.trim(),
        password,
      });
      const nextSession: AdminAuthSession = {
        token: auth.token,
        expiresAt: auth.expiresAt,
        admin: auth.admin,
      };
      setAdminAuthSessionToken(nextSession.token);
      setAdminAuthSession(nextSession);
      setAdminAuthChecking(false);
      setAdminAuthNotice('');
      try {
        localStorage.setItem(ADMIN_AUTH_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // ignore storage errors
      }
      updateState((prev) => ({
        ...prev,
        adminSession: {
          ...prev.adminSession,
          authenticated: true,
          adminId: auth.admin.staffCode,
          adminName: auth.admin.name,
        },
      }));
      return nextSession;
    },
    [updateState]
  );

  const adminSessionLogout = useCallback(() => {
    clearAdminSession('');
  }, [clearAdminSession]);

  const clearAdminAuthNotice = useCallback(() => {
    setAdminAuthNotice('');
  }, []);

  const adminLogout = useCallback(() => {
    clearAdminSession('');
  }, [clearAdminSession]);

  const upsertParkingArea = useCallback(
    (input: {
      id?: string;
      name: string;
      associatedGhat: string;
      capacity: number;
      vehicleTypes: VehicleType[];
      staffCount: number;
      shift: string;
      status: ParkingArea['status'];
    }) => {
      updateState((prev) => {
        if (input.id) {
          const nextAreas = prev.parkingAreas.map((a) => {
            if (a.id !== input.id) return a;
            const updated: ParkingArea = {
              ...a,
              name: input.name,
              associatedGhat: input.associatedGhat,
              capacity: Math.max(50, input.capacity),
              vehicleTypes: input.vehicleTypes.length ? input.vehicleTypes : a.vehicleTypes,
              staffCount: input.staffCount,
              shift: input.shift,
              status: input.status,
            };
            return {
              ...updated,
              status: input.status === 'Maintenance' ? 'Maintenance' : computeZoneStatus(updated),
            };
          });
          return { ...prev, parkingAreas: nextAreas };
        }

        const newId = `P${prev.parkingAreas.length + 1}`;
        const codes = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10'];
        const newArea: ParkingArea = {
          id: newId,
          name: input.name,
          associatedGhat: input.associatedGhat,
          vehicleTypes: input.vehicleTypes.length ? input.vehicleTypes : ['Car', 'SUV'],
          capacity: Math.max(50, input.capacity),
          occupied: 0,
          reserved: 0,
          disabledCount: 0,
          distanceKm: 1.6,
          shuttleFreqMin: 5,
          staffCount: input.staffCount,
          shift: input.shift,
          gateName: `${input.name.split(' ')[0]} Gate 1`,
          shuttleBay: 'Shuttle Bay 1',
          status: input.status,
          corridorId: 'road-nh16',
          enteredToday: 0,
          exitedToday: 0,
          slots: codes.map((code) => ({
            id: `${newId}-${code}`,
            code,
            vehicleType: 'Car',
            status: 'available',
          })),
        };
        return {
          ...prev,
          parkingAreas: [...prev.parkingAreas, newArea],
          alerts: [
            {
              id: `al-${Date.now()}`,
              title: `New Parking Zone Added: ${input.name}`,
              detail: `Capacity ${input.capacity} slots linked to ${input.associatedGhat}.`,
              severity: 'success',
              timestamp: formatNowTime(),
              read: false,
            },
            ...prev.alerts.slice(0, 14),
          ],
        };
      });
    },
    [updateState]
  );

  const updateGhatStatus = useCallback(
    (ghatId: string, crowdStatus: GhatCrowdStatus) => {
      updateState((prev) => {
        const ghat = prev.ghats.find((g) => g.id === ghatId);
        const nextGhats = prev.ghats.map((g) =>
          g.id === ghatId ? { ...g, crowdStatus } : g
        );
        return {
          ...prev,
          ghats: nextGhats,
          alerts: ghat
            ? [
                {
                  id: `al-${Date.now()}`,
                  title: `Ghat Advisory: ${ghat.name}`,
                  detail: `Crowd status set to ${crowdStatus}. Gate guidance updated.`,
                  severity: crowdStatus === 'Congested' || crowdStatus === 'Restricted' ? 'warning' : 'info',
                  timestamp: formatNowTime(),
                  read: false,
                },
                ...prev.alerts.slice(0, 14),
              ]
            : prev.alerts,
        };
      });
    },
    [updateState]
  );

  const assignShuttleBuses = useCallback(
    (ghatId: string, delta: number) => {
      updateState((prev) => {
        const target = prev.shuttles.find((s) => s.ghatId === ghatId);
        if (!target) return prev;
        const nextAvailable = Math.max(2, target.availableBuses + delta);
        const nextShuttles = prev.shuttles.map((s) =>
          s.ghatId === ghatId
            ? {
                ...s,
                availableBuses: nextAvailable,
                turnaroundMin: Math.max(7, Math.round(12 - (nextAvailable - s.requiredBuses) * 0.2)),
              }
            : s
        );

        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.associatedGhat !== target.ghatName) return a;
          const freq = nextAvailable >= target.requiredBuses ? Math.max(2, a.shuttleFreqMin - 1) : a.shuttleFreqMin;
          return { ...a, shuttleFreqMin: freq };
        });

        return {
          ...prev,
          shuttles: nextShuttles,
          parkingAreas: nextAreas,
          alerts: [
            {
              id: `al-${Date.now()}`,
              title: `Shuttle Fleet Updated: ${target.ghatName}`,
              detail: `${delta > 0 ? `+${delta} reserve buses dispatched` : `${Math.abs(delta)} buses recalled`}. Active fleet: ${nextAvailable}.`,
              severity: 'success',
              timestamp: formatNowTime(),
              read: false,
            },
            ...prev.alerts.slice(0, 14),
          ],
        };
      });
    },
    [updateState]
  );

  const updateTrafficCorridor = useCallback(
    (corridorId: string, level: TrafficLevel, autoReroute: boolean) => {
      const now = formatNowTime();
      updateState((prev) => {
        const corridor = prev.corridors.find((c) => c.id === corridorId);
        const nextCorridors = prev.corridors.map((c) =>
          c.id === corridorId ? { ...c, level, autoReroute, updatedAt: now } : c
        );

        const extraTime =
          level === 'closed' ? 8 : level === 'heavy' ? 5 : level === 'moderate' ? 2 : 0;

        const nextBookings = prev.bookings.map((b) => {
          if (b.status !== 'RESERVED') return b;
          const area = prev.parkingAreas.find((a) => a.id === b.parkingAreaId);
          if (!area || area.corridorId !== corridorId) return b;
          const nextRoute =
            autoReroute && (level === 'closed' || level === 'heavy')
              ? 'Via Morampudi Bypass (Auto-Rerouted)'
              : 'Via NH-16 Bypass & Stadium Road';
          return {
            ...b,
            estTravelMin: Math.max(10, Math.round(area.distanceKm * 9 + 4 + extraTime)),
            routeSummary: nextRoute,
          };
        });

        return {
          ...prev,
          corridors: nextCorridors,
          bookings: nextBookings,
          alerts: corridor
            ? [
                {
                  id: `al-${Date.now()}`,
                  title: `Traffic Corridor Updated: ${corridor.shortLabel}`,
                  detail: `Status changed to ${level.toUpperCase()}${autoReroute ? ' • Drivers auto-rerouted' : ''}.`,
                  severity: level === 'closed' || level === 'heavy' ? 'warning' : 'info',
                  timestamp: now,
                  read: false,
                },
                ...prev.alerts.slice(0, 14),
              ]
            : prev.alerts,
        };
      });
    },
    [updateState]
  );

  const markAllAlertsRead = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => ({ ...a, read: true })),
    }));
  }, [updateState]);

  const updateSettings = useCallback(
    (partial: Partial<ParkingState['settings']>) => {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
      }));
    },
    [updateState]
  );

  const simulateTelemetryTick = useCallback(() => {
    updateState((prev) => {
      const nextAreas = prev.parkingAreas.map((a, idx) => {
        if (a.status === 'Maintenance' || idx > 4) return a;
        const free = Math.max(0, a.capacity - a.occupied - a.reserved - a.disabledCount);
        if (free > 3) {
          const updated = {
            ...a,
            occupied: a.occupied + 2,
            enteredToday: a.enteredToday + 2,
          };
          return { ...updated, status: computeZoneStatus(updated) };
        }
        return a;
      });
      return {
        ...prev,
        parkingAreas: nextAreas,
        baseRegisteredVehiclesOffset: prev.baseRegisteredVehiclesOffset + 4,
        basePassengersOffset: prev.basePassengersOffset + 16,
      };
    });
  }, [updateState]);

  const resetDemoData = useCallback(() => {
    persistAndBroadcast(INITIAL_STATE);
    setState(INITIAL_STATE);
  }, [persistAndBroadcast]);

  const value = useMemo<ParkingContextValue>(
    () => ({
      state,
      kpis,
      pendingAllocation,
      driverSession,
      driverAuthNotice,
      staffAuthSession,
      staffAuthChecking,
      staffAuthNotice,
      adminAuthSession,
      adminAuthChecking,
      adminAuthNotice,
      liveGhats,
      ghatsLoading,
      ghatsError,
      driverBookings,
      activeDriverBooking,
      driverBookingHistory,
      historyPagination,
      driverBookingsLoading,
      driverBookingsError,
      t,
      setLanguage,
      cycleLanguage,
      demoDriverLogin,
      driverLogout,
      clearDriverAuthNotice,
      syncBackendGhatZones,
      recoverDriverBookings,
      selectDriverBooking,
      submitDriverRegistration,
      executePendingAllocation,
      refreshActiveBooking,
      syncBackendParkingLots,
      registerVehicleAndAllocate,
      cancelBooking,
      setActiveBookingId,
      staffLogin,
      staffLogout,
      staffSessionLogin,
      staffSessionLogout,
      clearStaffAuthNotice,
      toggleStaffOnline,
      setStaffZone,
      confirmGateEntry,
      confirmGateExit,
      toggleSlotStatus,
      adminLogin,
      adminLogout,
      adminSessionLogin,
      adminSessionLogout,
      clearAdminAuthNotice,
      upsertParkingArea,
      updateGhatStatus,
      assignShuttleBuses,
      updateTrafficCorridor,
      markAllAlertsRead,
      updateSettings,
      simulateTelemetryTick,
      resetDemoData,
    }),
    [
      state,
      kpis,
      pendingAllocation,
      driverSession,
      driverAuthNotice,
      staffAuthSession,
      staffAuthChecking,
      staffAuthNotice,
      adminAuthSession,
      adminAuthChecking,
      adminAuthNotice,
      liveGhats,
      ghatsLoading,
      ghatsError,
      driverBookings,
      activeDriverBooking,
      driverBookingHistory,
      historyPagination,
      driverBookingsLoading,
      driverBookingsError,
      t,
      setLanguage,
      cycleLanguage,
      demoDriverLogin,
      driverLogout,
      clearDriverAuthNotice,
      syncBackendGhatZones,
      recoverDriverBookings,
      selectDriverBooking,
      submitDriverRegistration,
      executePendingAllocation,
      refreshActiveBooking,
      syncBackendParkingLots,
      registerVehicleAndAllocate,
      cancelBooking,
      setActiveBookingId,
      staffLogin,
      staffLogout,
      staffSessionLogin,
      staffSessionLogout,
      clearStaffAuthNotice,
      toggleStaffOnline,
      setStaffZone,
      confirmGateEntry,
      confirmGateExit,
      toggleSlotStatus,
      adminLogin,
      adminLogout,
      adminSessionLogin,
      adminSessionLogout,
      clearAdminAuthNotice,
      upsertParkingArea,
      updateGhatStatus,
      assignShuttleBuses,
      updateTrafficCorridor,
      markAllAlertsRead,
      updateSettings,
      simulateTelemetryTick,
      resetDemoData,
    ]
  );

  return <ParkingContext.Provider value={value}>{children}</ParkingContext.Provider>;
};

export function useParking(): ParkingContextValue {
  const ctx = useContext(ParkingContext);
  if (!ctx) {
    throw new Error('useParking must be used within ParkingProvider');
  }
  return ctx;
}
