import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { INITIAL_STATE } from '../data/initialState';
import { TRANSLATIONS } from '../data/i18n';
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
const CHANNEL_NAME = 'godavari_smart_parking_sync';

export interface VehicleRegistrationInput {
  vehicleNumber: string;
  vehicleType: VehicleType;
  passengers: number;
  mobileNumber: string;
  destinationGhat: string;
  currentLocation: string;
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
  t: (key: string) => string;
  setLanguage: (lang: Language) => void;
  cycleLanguage: () => void;
  registerVehicleAndAllocate: (input: VehicleRegistrationInput) => Booking;
  cancelBooking: (bookingId: string) => void;
  setActiveBookingId: (bookingId: string) => void;
  staffLogin: (staffId: string, zoneId: string) => void;
  staffLogout: () => void;
  toggleStaffOnline: () => void;
  setStaffZone: (zoneId: string) => void;
  confirmGateEntry: (bookingId: string) => void;
  confirmGateExit: (bookingId: string) => void;
  toggleSlotStatus: (areaId: string, slotId: string) => void;
  adminLogin: (adminId: string) => void;
  adminLogout: () => void;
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

const ParkingContext = createContext<ParkingContextValue | null>(null);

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

export const ParkingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ParkingState>(loadInitialState);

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
    (bookingId: string) => {
      updateState((prev) => {
        const target = prev.bookings.find((b) => b.id === bookingId);
        if (!target || target.status !== 'RESERVED') return prev;
        const nextBookings = prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, status: 'CANCELLED' as const } : b
        );
        const nextAreas = prev.parkingAreas.map((a) => {
          if (a.id !== target.parkingAreaId) return a;
          const updated = {
            ...a,
            reserved: Math.max(0, a.reserved - 1),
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
        };
      });
    },
    [updateState]
  );

  const setActiveBookingId = useCallback(
    (bookingId: string) => {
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

  const staffLogout = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      staffSession: { ...prev.staffSession, authenticated: false },
    }));
  }, [updateState]);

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

  const adminLogout = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      adminSession: { ...prev.adminSession, authenticated: false },
    }));
  }, [updateState]);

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
      t,
      setLanguage,
      cycleLanguage,
      registerVehicleAndAllocate,
      cancelBooking,
      setActiveBookingId,
      staffLogin,
      staffLogout,
      toggleStaffOnline,
      setStaffZone,
      confirmGateEntry,
      confirmGateExit,
      toggleSlotStatus,
      adminLogin,
      adminLogout,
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
      t,
      setLanguage,
      cycleLanguage,
      registerVehicleAndAllocate,
      cancelBooking,
      setActiveBookingId,
      staffLogin,
      staffLogout,
      toggleStaffOnline,
      setStaffZone,
      confirmGateEntry,
      confirmGateExit,
      toggleSlotStatus,
      adminLogin,
      adminLogout,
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
