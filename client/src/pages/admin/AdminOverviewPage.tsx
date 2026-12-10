import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Car,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  ParkingSquare,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useParking } from '../../store/ParkingContext';
import type { BookingStatus, TrafficLevel } from '../../types/parking';

const LEVEL_COLORS: Record<TrafficLevel, string> = {
  low: '#15803D',
  moderate: '#CA8A04',
  heavy: '#BA1A1A',
  closed: '#64748B',
};

export const AdminOverviewPage: React.FC = () => {
  const { state, kpis, simulateTelemetryTick, updateSettings } = useParking();
  const [searchQuery, setSearchQuery] = useState('');

  const occPct = kpis.totalCapacity ? +((kpis.totalOccupied / kpis.totalCapacity) * 100).toFixed(1) : 0;
  const resPct = kpis.totalCapacity ? +((kpis.totalReserved / kpis.totalCapacity) * 100).toFixed(1) : 0;
  const availPct = Math.max(0, +(100 - occPct - resPct).toFixed(1));

  const q = searchQuery.trim().toLowerCase();
  const filteredBookings = state.bookings.filter(
    (b) =>
      !q ||
      b.vehicleNumber.toLowerCase().includes(q) ||
      b.parkingAreaName.toLowerCase().includes(q) ||
      b.destinationGhat.toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q)
  );

  const nh16 = state.corridors.find((c) => c.id === 'road-nh16');
  const koti = state.corridors.find((c) => c.id === 'road-koti');
  const bridge = state.corridors.find((c) => c.id === 'road-bridge');
  const stadium = state.corridors.find((c) => c.id === 'road-stadium');

  const statusPill = (st: BookingStatus) => {
    if (st === 'RESERVED') return 'bg-warning-container text-on-warning-container';
    if (st === 'OCCUPIED') return 'bg-light-error-container text-light-on-error-container';
    if (st === 'COMPLETED') return 'bg-success-container text-on-success-container';
    return 'bg-disabled-slot-container text-on-disabled-slot-container';
  };

  return (
    <AdminLayout
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search vehicle, ghat, or zone..."
      headerRight={
        <button
          type="button"
          onClick={() => updateSettings({ liveTelemetryPulse: !state.settings.liveTelemetryPulse })}
          className={`hidden sm:inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded-full font-body text-label-sm border transition-colors ${
            state.settings.liveTelemetryPulse
              ? 'bg-success-container text-on-success-container border-success/30'
              : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
          }`}
        >
          <Activity className={`w-3.5 h-3.5 ${state.settings.liveTelemetryPulse ? 'animate-pulse' : ''}`} />
          <span>{state.settings.liveTelemetryPulse ? 'Live Pulse ON' : 'Auto-Pulse OFF'}</span>
        </button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-light-primary">
            Pushkaralu Command Overview
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Live telemetry across {state.parkingAreas.length} parking zones, {state.ghats.length}{' '}
            bathing ghats, and {kpis.totalActiveShuttles} shuttle buses.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={simulateTelemetryTick}
            className="px-gutter-md py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container font-body text-label-md hover:opacity-90"
          >
            + Simulate Arrivals
          </button>
          <span className="px-gutter-md py-gutter-xs rounded-full bg-success-container text-on-success-container font-body text-label-md">
            All Systems Operational
          </span>
        </div>
      </div>

      {/* 8 Overview Statistic Cards */}
      <section aria-label="Overview KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Total Registered Vehicles
            </span>
            <p className="font-headline text-headline-md text-light-primary tabular-nums mt-gutter-xs">
              {kpis.totalRegisteredVehicles.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-success">+8.4% vs yesterday</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
            <Car className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Total Parking Capacity
            </span>
            <p className="font-headline text-headline-md text-light-primary tabular-nums mt-gutter-xs">
              {kpis.totalCapacity.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Across {state.parkingAreas.length} zones
            </span>
          </div>
          <div className="w-10 h-10 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
            <ParkingSquare className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Available Slots
            </span>
            <p className="font-headline text-headline-md text-success tabular-nums mt-gutter-xs">
              {kpis.totalAvailable.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-success">{availPct}% open</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Reserved Slots
            </span>
            <p className="font-headline text-headline-md text-light-tertiary tabular-nums mt-gutter-xs">
              {kpis.totalReserved.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-light-tertiary">En route now</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-warning-container text-on-warning-container flex items-center justify-center">
            <Clock className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Occupied Slots
            </span>
            <p className="font-headline text-headline-md text-light-error tabular-nums mt-gutter-xs">
              {kpis.totalOccupied.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-light-error">{occPct}% filled</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-light-error-container text-light-on-error-container flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Total Passengers
            </span>
            <p className="font-headline text-headline-md text-light-primary tabular-nums mt-gutter-xs">
              {kpis.totalPassengers.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-light-secondary">Avg 4.1 / vehicle</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-saffron-container text-on-saffron-container flex items-center justify-center">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Vehicles Entered Today
            </span>
            <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-gutter-xs">
              {kpis.totalEnteredToday.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-success">+620 / hr</span>
          </div>
          <div className="w-10 h-10 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
            <LogIn className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex items-start justify-between">
          <div>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Vehicles Exited Today
            </span>
            <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-gutter-xs">
              {kpis.totalExitedToday.toLocaleString()}
            </p>
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Avg stay 3h 15m
            </span>
          </div>
          <div className="w-10 h-10 rounded-md bg-light-surface-container-high text-light-on-surface flex items-center justify-center">
            <LogOut className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Row 1: A. Parking Occupancy + F. Shuttle Bus Demand */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-light-primary">
            A. Parking Occupancy Breakdown
          </h2>
          <div className="flex items-center gap-gutter-lg">
            <svg width="140" height="140" viewBox="0 0 42 42" className="shrink-0">
              <circle
                cx="21"
                cy="21"
                r="15.915"
                fill="transparent"
                stroke="#E3E2E5"
                strokeWidth="6"
              />
              <circle
                cx="21"
                cy="21"
                r="15.915"
                fill="transparent"
                stroke="#BA1A1A"
                strokeWidth="6"
                strokeDasharray={`${occPct} ${100 - occPct}`}
                strokeDashoffset="25"
              />
              <circle
                cx="21"
                cy="21"
                r="15.915"
                fill="transparent"
                stroke="#CA8A04"
                strokeWidth="6"
                strokeDasharray={`${resPct} ${100 - resPct}`}
                strokeDashoffset={25 - occPct}
              />
              <circle
                cx="21"
                cy="21"
                r="15.915"
                fill="transparent"
                stroke="#15803D"
                strokeWidth="6"
                strokeDasharray={`${availPct} ${100 - availPct}`}
                strokeDashoffset={25 - occPct - resPct}
              />
            </svg>
            <div className="flex-1 flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-gutter-xs font-body text-body-md">
                  <span className="w-3 h-3 rounded-sm bg-light-error" /> Occupied
                </span>
                <span className="font-mono text-mono-md tabular-nums">
                  {kpis.totalOccupied.toLocaleString()} ({occPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-gutter-xs font-body text-body-md">
                  <span className="w-3 h-3 rounded-sm bg-warning" /> Reserved
                </span>
                <span className="font-mono text-mono-md tabular-nums">
                  {kpis.totalReserved.toLocaleString()} ({resPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-gutter-xs font-body text-body-md">
                  <span className="w-3 h-3 rounded-sm bg-success" /> Available
                </span>
                <span className="font-mono text-mono-md tabular-nums">
                  {kpis.totalAvailable.toLocaleString()} ({availPct}%)
                </span>
              </div>
            </div>
          </div>
        </article>

        {/* F. SHUTTLE BUS DEMAND */}
        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-primary">
              F. Shuttle Bus Demand by Ghat
            </h2>
            <Link
              to="/admin/shuttle"
              className="font-body text-label-md text-light-secondary hover:underline"
            >
              Manage Shuttles
            </Link>
          </div>
          <div className="flex flex-col gap-gutter-sm">
            {state.shuttles.slice(0, 3).map((sh) => {
              const deficit = sh.requiredBuses - sh.availableBuses;
              const pct = Math.min(100, Math.round((sh.availableBuses / sh.requiredBuses) * 100));
              return (
                <div key={sh.ghatId} className="flex flex-col gap-gutter-xs">
                  <div className="flex justify-between font-body text-label-md">
                    <span>
                      {sh.ghatName}{' '}
                      {deficit >= 4 ? (
                        <span className="px-gutter-xs rounded bg-light-error-container text-light-on-error-container">
                          CRITICAL (+{deficit} Buses)
                        </span>
                      ) : deficit > 0 ? (
                        <span className="px-gutter-xs rounded bg-high-demand-container text-on-high-demand-container">
                          HIGH (+{deficit} Buses)
                        </span>
                      ) : (
                        <span className="px-gutter-xs rounded bg-success-container text-on-success-container">
                          OPTIMAL
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">
                      Req: {sh.requiredBuses} / Avail: {sh.availableBuses}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-light-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        deficit >= 4
                          ? 'bg-light-error'
                          : deficit > 0
                            ? 'bg-high-demand'
                            : 'bg-success'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* Row 2: B. Parking Area Status Cards */}
      <section className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-primary">B. Parking Area Status</h2>
          <Link
            to="/admin/parking-areas"
            className="font-body text-label-md text-light-secondary hover:underline"
          >
            View All {state.parkingAreas.length} Zones
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {[state.parkingAreas[0], state.parkingAreas[2], state.parkingAreas[4]]
            .filter(Boolean)
            .map((area) => {
              const free = Math.max(
                0,
                area.capacity - area.occupied - area.reserved - area.disabledCount
              );
              const pct = Math.round(((area.occupied + area.reserved) / area.capacity) * 100);
              return (
                <Link
                  key={area.id}
                  to="/admin/parking-areas"
                  className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-gutter-xs hover:border-light-primary transition-colors"
                >
                  <div className="flex justify-between items-center">
                    <h3 className="font-body text-title-md text-light-on-surface">{area.name}</h3>
                    <span
                      className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${
                        area.status === 'Operational'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-warning-container text-on-warning-container'
                      }`}
                    >
                      {area.status} ({pct}%)
                    </span>
                  </div>
                  <p className="font-body text-label-md text-light-on-surface-variant tabular-nums">
                    Cap: {area.capacity.toLocaleString()} • Free: {free.toLocaleString()} • Occ:{' '}
                    {area.occupied.toLocaleString()}
                  </p>
                </Link>
              );
            })}
        </div>
      </section>

      {/* Row 3: D. Ghat Crowd Distribution + E. Traffic Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-primary">
              D. Ghat Crowd Distribution
            </h2>
            <Link
              to="/admin/ghats"
              className="font-body text-label-md text-light-secondary hover:underline"
            >
              Ghat Details
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-gutter-sm text-center">
            {state.ghats.slice(0, 3).map((g) => (
              <div
                key={g.id}
                className={`p-gutter-sm rounded ${
                  g.crowdStatus === 'Congested'
                    ? 'bg-light-error-container/40'
                    : 'bg-light-surface-container-low'
                }`}
              >
                <span
                  className={`block font-headline text-headline-sm tabular-nums ${
                    g.crowdStatus === 'Congested' ? 'text-light-error' : 'text-light-primary'
                  }`}
                >
                  {g.registeredPax.toLocaleString()}
                </span>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  {g.name}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-primary">
              E. Traffic Overview Map
            </h2>
            <Link
              to="/admin/traffic"
              className="font-body text-label-md text-light-secondary hover:underline"
            >
              Control Corridors
            </Link>
          </div>
          <svg
            viewBox="0 0 400 120"
            className="w-full h-28 rounded border border-light-outline-variant bg-light-surface-container-low"
          >
            <path
              d="M0 95 Q150 75 260 90 T400 80 L400 120 L0 120 Z"
              fill="#99F6E4"
              opacity="0.7"
            />
            <path
              d="M20 25 L160 40 L380 30"
              stroke={LEVEL_COLORS[nh16?.level ?? 'low']}
              strokeWidth="5"
              strokeDasharray={nh16?.level === 'closed' ? '6 4' : undefined}
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M160 40 L210 75"
              stroke={LEVEL_COLORS[koti?.level ?? 'heavy']}
              strokeWidth="5"
              strokeDasharray={koti?.level === 'closed' ? '6 4' : undefined}
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M260 35 L260 80"
              stroke={LEVEL_COLORS[bridge?.level ?? 'closed']}
              strokeWidth="5"
              strokeDasharray={bridge?.level === 'closed' ? '6 4' : undefined}
              fill="none"
            />
            <path
              d="M80 30 L80 80"
              stroke={LEVEL_COLORS[stadium?.level ?? 'moderate']}
              strokeWidth="5"
              strokeDasharray={stadium?.level === 'closed' ? '6 4' : undefined}
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </article>
      </section>

      {/* Row 4: C. Live Vehicle Activity Table */}
      <section
        id="live-vehicles"
        className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-primary">
            C. Live Vehicle Activity ({filteredBookings.length})
          </h2>
          <span className="font-body text-label-md text-light-secondary">Auto-updating</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Vehicle Number
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Parking Area
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Slot
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Entry Time
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Exit Time
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredBookings.map((b) => (
                <tr key={b.id} className="hover:bg-light-surface-container-low/50">
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-md">
                    {b.vehicleNumber}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                    {b.parkingAreaName}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-secondary">
                    {b.slotId}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md tabular-nums">
                    {b.entryTime ?? '—'}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md tabular-nums">
                    {b.exitTime ?? '—'}
                  </td>
                  <td className="px-gutter-md py-gutter-sm">
                    <span
                      className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${statusPill(
                        b.status
                      )}`}
                    >
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AdminLayout>
  );
};
