import React, { useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useParking } from '../../store/ParkingContext';

export const ShuttleManagementPage: React.FC = () => {
  const { state, kpis, assignShuttleBuses } = useParking();
  const [toastMsg, setToastMsg] = useState('');

  const handleAssign = (ghatId: string, ghatName: string, delta: number) => {
    assignShuttleBuses(ghatId, delta);
    setToastMsg(
      delta > 0
        ? `${delta} reserve shuttle buses dispatched to ${ghatName}.`
        : `${Math.abs(delta)} shuttle bus recalled from ${ghatName}.`
    );
  };

  return (
    <AdminLayout
      headerRight={
        <span
          className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-md ${
            kpis.totalBusDeficit > 0
              ? 'bg-light-error-container text-light-on-error-container'
              : 'bg-success-container text-on-success-container'
          }`}
        >
          {kpis.totalBusDeficit > 0
            ? `${kpis.totalBusDeficit} Additional Buses Needed`
            : 'All Shuttle Routes Covered'}
        </span>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-light-primary">
            Shuttle Bus Fleet &amp; Demand Management
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Dispatch reserve electric shuttles to high-demand ghats and monitor loop turnaround
            times.
          </p>
        </div>
        <span className="font-body text-label-md text-light-on-surface-variant">
          Bus Capacity: 45 Pax / Trip
        </span>
      </div>

      {/* Ghat-wise Shuttle Demand Table */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-primary">
            Ghat-wise Shuttle Demand &amp; Fleet Allocation
          </h2>
          <span className="font-mono text-mono-md text-light-secondary">
            Active Fleet: {kpis.totalActiveShuttles} Buses
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Ghat
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Reg. Pax
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Est. Shuttle Pax
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Required
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Available
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Additional Req.
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Demand Status
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {state.shuttles.map((sh) => {
                const deficit = Math.max(0, sh.requiredBuses - sh.availableBuses);
                const statusLabel =
                  deficit >= 4
                    ? 'Critical'
                    : deficit > 0
                      ? 'High'
                      : sh.availableBuses === sh.requiredBuses
                        ? 'Moderate'
                        : 'Low';
                const statusClass =
                  statusLabel === 'Critical'
                    ? 'bg-light-error-container text-light-on-error-container'
                    : statusLabel === 'High'
                      ? 'bg-high-demand-container text-on-high-demand-container'
                      : statusLabel === 'Moderate'
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-success-container text-on-success-container';

                return (
                  <tr key={sh.ghatId} className="hover:bg-light-surface-container-low/50">
                    <td className="px-gutter-md py-gutter-sm font-body text-title-md text-light-primary">
                      {sh.ghatName}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {sh.regPax.toLocaleString()}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {sh.estShuttlePax.toLocaleString()}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {sh.requiredBuses}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {sh.availableBuses}
                    </td>
                    <td
                      className={`px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums ${
                        deficit >= 4
                          ? 'text-light-error'
                          : deficit > 0
                            ? 'text-on-high-demand-container'
                            : 'text-success'
                      }`}
                    >
                      {deficit > 0 ? `+${deficit}` : '0'}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span
                        className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm flex items-center gap-gutter-xs">
                      <button
                        type="button"
                        onClick={() => handleAssign(sh.ghatId, sh.ghatName, 2)}
                        className="px-gutter-sm py-gutter-xs rounded bg-light-primary text-light-on-primary font-body text-label-sm hover:opacity-90"
                      >
                        +2 Buses
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAssign(sh.ghatId, sh.ghatName, -1)}
                        className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant font-body text-label-sm hover:bg-light-surface-container-low"
                      >
                        -1
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {toastMsg && (
        <div className="rounded-md bg-success-container text-on-success-container px-gutter-md py-gutter-sm font-body text-label-md">
          {toastMsg}
        </div>
      )}

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-primary">
              Required vs. Available Buses
            </h2>
            <div className="flex items-center gap-gutter-sm font-body text-label-sm">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-primary" /> Req
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-secondary" /> Avail
              </span>
            </div>
          </div>
          <svg viewBox="0 0 420 165" className="w-full h-44">
            <line x1="20" y1="130" x2="405" y2="130" stroke="#C4C6CF" strokeWidth="1" />
            {state.shuttles.map((sh, idx) => {
              const xBase = 36 + idx * 76;
              const reqH = Math.min(108, Math.round((sh.requiredBuses / 40) * 108));
              const availH = Math.min(108, Math.round((sh.availableBuses / 40) * 108));
              return (
                <g key={sh.ghatId}>
                  <rect
                    x={xBase}
                    y={130 - reqH}
                    width="22"
                    height={reqH}
                    fill="#0F294A"
                    rx="3"
                  />
                  <rect
                    x={xBase + 26}
                    y={130 - availH}
                    width="22"
                    height={availH}
                    fill="#006A61"
                    rx="3"
                  />
                  <text
                    x={xBase + 24}
                    y="148"
                    textAnchor="middle"
                    fontSize="10"
                    fill="#44474E"
                  >
                    {sh.ghatName.replace(' Ghat', '')}
                  </text>
                </g>
              );
            })}
          </svg>
        </article>

        <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-light-primary">
            Historical Hourly Shuttle Demand
          </h2>
          <svg viewBox="0 0 360 160" className="w-full h-44">
            <line x1="30" y1="130" x2="340" y2="130" stroke="#C4C6CF" strokeWidth="1" />
            <polyline
              fill="none"
              stroke="#D97706"
              strokeWidth="3"
              points="40,115 95,90 150,45 205,35 260,65 315,95"
            />
            <circle cx="150" cy="45" r="4" fill="#0F294A" />
            <circle cx="205" cy="35" r="4" fill="#BA1A1A" />
            <text x="40" y="146" fontSize="10" fill="#44474E">
              05:00
            </text>
            <text x="145" y="146" fontSize="10" fill="#44474E">
              08:00
            </text>
            <text x="200" y="146" fontSize="10" fill="#44474E">
              10:00
            </text>
            <text x="305" y="146" fontSize="10" fill="#44474E">
              14:00
            </text>
          </svg>
        </article>
      </section>
    </AdminLayout>
  );
};
