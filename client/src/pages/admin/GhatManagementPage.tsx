import React, { useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useParking } from '../../store/ParkingContext';
import type { GhatCrowdStatus } from '../../types/parking';

export const GhatManagementPage: React.FC = () => {
  const { state, updateGhatStatus } = useParking();
  const [selectedGhatId, setSelectedGhatId] = useState<string>(state.ghats[0]?.id ?? 'ghat-pushkar');

  const selectedGhat = state.ghats.find((g) => g.id === selectedGhatId) ?? state.ghats[0];

  const getFreeForArea = (areaId: string) => {
    const a = state.parkingAreas.find((z) => z.id === areaId);
    if (!a) return 0;
    return Math.max(0, a.capacity - a.occupied - a.reserved - a.disabledCount);
  };

  const p1Free = getFreeForArea('P1');
  const p3Area = state.parkingAreas.find((z) => z.id === 'P3');
  const p3Pct = p3Area
    ? Math.round(((p3Area.occupied + p3Area.reserved) / p3Area.capacity) * 100)
    : 88;
  const p5Free = getFreeForArea('P5');

  return (
    <AdminLayout>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-light-primary">
            Ghat Crowd &amp; Parking Association
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Click any ghat pin on the riverfront GIS map to inspect linked parking zones or adjust
            crowd status.
          </p>
        </div>
        <span className="px-gutter-md py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-md">
          Selected: {selectedGhat.name}
        </span>
      </div>

      {/* Interactive Map Showing Ghats & Associated Parking Areas */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-primary">
            Godavari Riverfront — Ghats &amp; Linked Parking Zones
          </h2>
          <span className="font-body text-label-md text-light-secondary">Interactive GIS Layer</span>
        </div>

        <svg
          viewBox="0 0 800 260"
          className="w-full h-64 rounded-md border border-light-outline-variant bg-light-surface-container-low"
        >
          {/* Godavari River */}
          <path
            d="M0 140 Q200 110 400 135 T800 120 L800 200 Q600 210 400 190 T0 205 Z"
            fill="#99F6E4"
            opacity="0.75"
          />
          <text x="360" y="168" fill="#006A61" fontSize="14" fontWeight="700">
            GODAVARI RIVER
          </text>

          {/* Dashed Connector Lines */}
          <line x1="180" y1="60" x2="180" y2="128" stroke="#0F294A" strokeWidth="2" strokeDasharray="4 3" />
          <line x1="430" y1="55" x2="430" y2="125" stroke="#BA1A1A" strokeWidth="2" strokeDasharray="4 3" />
          <line x1="650" y1="230" x2="650" y2="195" stroke="#006A61" strokeWidth="2" strokeDasharray="4 3" />

          {/* Parking Nodes */}
          <g className="cursor-pointer" onClick={() => setSelectedGhatId('ghat-pushkar')}>
            <rect x="115" y="32" width="130" height="28" rx="6" fill="#0F294A" />
            <text x="180" y="50" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
              P1 Sector A ({p1Free} free)
            </text>
          </g>

          <g className="cursor-pointer" onClick={() => setSelectedGhatId('ghat-koti')}>
            <rect x="360" y="28" width="140" height="28" rx="6" fill="#BA1A1A" />
            <text x="430" y="46" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
              P3 North ({p3Pct}% Full)
            </text>
          </g>

          <g className="cursor-pointer" onClick={() => setSelectedGhatId('ghat-gowthami')}>
            <rect x="575" y="218" width="150" height="28" rx="6" fill="#006A61" />
            <text x="650" y="236" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
              P5 Kovvur ({p5Free.toLocaleString()} free)
            </text>
          </g>

          {/* Ghat Pins */}
          {state.ghats.map((g) => {
            const isSel = g.id === selectedGhat.id;
            const pinColor =
              g.crowdStatus === 'Congested' || g.crowdStatus === 'Restricted'
                ? '#BA1A1A'
                : g.crowdStatus === 'Moderate-High'
                  ? '#D97706'
                  : '#15803D';
            return (
              <g
                key={g.id}
                className="cursor-pointer"
                onClick={() => setSelectedGhatId(g.id)}
              >
                {isSel && (
                  <circle cx={g.mapX} cy={g.mapY} r="16" fill={pinColor} opacity="0.25" />
                )}
                <circle
                  cx={g.mapX}
                  cy={g.mapY}
                  r="10"
                  fill={pinColor}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                />
                <text
                  x={g.mapX}
                  y={g.mapY - 14}
                  textAnchor="middle"
                  fill={pinColor === '#BA1A1A' ? '#BA1A1A' : '#1B1B1E'}
                  fontSize="11"
                  fontWeight="700"
                >
                  {g.name}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* Ghat Management Table */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Ghat Name
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Location
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Registered Pax
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Estimated Crowd
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Associated Parking
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Shuttle Demand
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Crowd Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {state.ghats.map((g) => {
                const shuttle = state.shuttles.find((s) => s.ghatId === g.id);
                const deficit = shuttle ? shuttle.requiredBuses - shuttle.availableBuses : 0;
                return (
                  <tr
                    key={g.id}
                    onClick={() => setSelectedGhatId(g.id)}
                    className={`cursor-pointer hover:bg-light-surface-container-low/50 ${
                      g.id === selectedGhat.id ? 'bg-light-primary-container/20' : ''
                    }`}
                  >
                    <td className="px-gutter-md py-gutter-sm font-body text-title-md text-light-primary">
                      {g.name}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                      {g.location}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {g.registeredPax.toLocaleString()}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {g.estimatedCrowd.toLocaleString()}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                      {g.associatedParkingNames}
                    </td>
                    <td
                      className={`px-gutter-md py-gutter-sm font-body text-label-md ${
                        deficit >= 4
                          ? 'text-light-error'
                          : deficit > 0
                            ? 'text-on-high-demand-container'
                            : 'text-success'
                      }`}
                    >
                      {deficit >= 4 ? 'Critical' : deficit > 0 ? 'High' : 'Low'} (
                      {shuttle?.requiredBuses ?? 18} buses)
                    </td>
                    <td
                      className="px-gutter-md py-gutter-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Crowd status for ${g.name}`}
                        value={g.crowdStatus}
                        onChange={(e) =>
                          updateGhatStatus(g.id, e.target.value as GhatCrowdStatus)
                        }
                        className={`min-h-[34px] px-gutter-sm py-0.5 rounded-full border-0 font-body text-label-sm ${
                          g.crowdStatus === 'Congested' || g.crowdStatus === 'Restricted'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : g.crowdStatus === 'Moderate-High'
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        <option value="Smooth">Smooth</option>
                        <option value="Moderate-High">Moderate-High</option>
                        <option value="Congested">Congested</option>
                        <option value="Restricted">Restricted</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </AdminLayout>
  );
};
