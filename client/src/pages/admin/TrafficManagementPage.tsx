import React, { useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { useParking } from '../../store/ParkingContext';
import type { TrafficLevel } from '../../types/parking';

const LEVEL_COLOR: Record<TrafficLevel, string> = {
  low: '#15803D',
  moderate: '#CA8A04',
  heavy: '#BA1A1A',
  closed: '#64748B',
};

const LEVEL_TEXT_LABEL: Record<TrafficLevel, string> = {
  low: 'Low',
  moderate: 'Moderate',
  heavy: 'Heavy',
  closed: 'Closed',
};

export const TrafficManagementPage: React.FC = () => {
  const { state, kpis, updateTrafficCorridor } = useParking();

  const [selectedCorridorId, setSelectedCorridorId] = useState('road-koti');
  const selectedCorridor =
    state.corridors.find((c) => c.id === selectedCorridorId) ?? state.corridors[0];

  const [level, setLevel] = useState<TrafficLevel>(selectedCorridor.level);
  const [autoReroute, setAutoReroute] = useState(selectedCorridor.autoReroute);
  const [toastMsg, setToastMsg] = useState('');

  const handleSelectCorridor = (id: string) => {
    setSelectedCorridorId(id);
    const found = state.corridors.find((c) => c.id === id);
    if (found) {
      setLevel(found.level);
      setAutoReroute(found.autoReroute);
    }
    setToastMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateTrafficCorridor(selectedCorridorId, level, autoReroute);
    setToastMsg(
      `${selectedCorridor.shortLabel} updated to ${level.toUpperCase()} & driver navigation synced.`
    );
  };

  const getCorridor = (id: string) => state.corridors.find((c) => c.id === id)!;

  return (
    <AdminLayout
      headerRight={
        <span className="px-gutter-sm py-gutter-xs rounded-full bg-saffron-container text-on-saffron-container font-body text-label-md">
          {kpis.activeClosures} Active Road Closure{kpis.activeClosures === 1 ? '' : 's'}
        </span>
      }
    >
      <div>
        <h1 className="font-headline text-headline-md text-light-primary">
          Traffic Corridor &amp; Diversion Control
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Click any corridor on the map or use the control panel to update congestion status and
          auto-reroute drivers.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-start">
        {/* Interactive Road Map (2 cols) */}
        <section className="lg:col-span-2 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-light-primary">
              Live Arterial Road Network
            </h2>
            <div className="flex items-center gap-gutter-md font-body text-label-sm">
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="w-3 h-3 rounded-full bg-success" /> Low
              </span>
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="w-3 h-3 rounded-full bg-warning" /> Moderate
              </span>
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="w-3 h-3 rounded-full bg-light-error" /> Heavy
              </span>
              <span className="inline-flex items-center gap-gutter-xs">
                <span className="w-3 h-3 rounded-full bg-disabled-slot" /> Closed
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 600 320"
            className="w-full h-80 rounded-md border border-light-outline-variant bg-light-surface-container-low"
          >
            <path
              d="M0 240 Q200 215 400 235 T600 220 L600 320 L0 320 Z"
              fill="#99F6E4"
              opacity="0.7"
            />
            <text x="245" y="280" fill="#006A61" fontSize="13" fontWeight="700">
              GODAVARI RIVER
            </text>

            {/* NH-16 Bypass */}
            <g className="cursor-pointer" onClick={() => handleSelectCorridor('road-nh16')}>
              <path
                d="M30 50 L280 65 L560 55"
                stroke={LEVEL_COLOR[getCorridor('road-nh16').level]}
                strokeWidth={selectedCorridorId === 'road-nh16' ? '11' : '8'}
                strokeDasharray={
                  getCorridor('road-nh16').level === 'closed' ? '10 6' : undefined
                }
                fill="none"
                strokeLinecap="round"
              />
              <text
                x="160"
                y="38"
                fill={LEVEL_COLOR[getCorridor('road-nh16').level]}
                fontSize="12"
                fontWeight="700"
              >
                NH-16 Bypass ({LEVEL_TEXT_LABEL[getCorridor('road-nh16').level]})
              </text>
            </g>

            {/* Stadium Road */}
            <g className="cursor-pointer" onClick={() => handleSelectCorridor('road-stadium')}>
              <path
                d="M280 65 L280 180"
                stroke={LEVEL_COLOR[getCorridor('road-stadium').level]}
                strokeWidth={selectedCorridorId === 'road-stadium' ? '10' : '7'}
                strokeDasharray={
                  getCorridor('road-stadium').level === 'closed' ? '10 6' : undefined
                }
                fill="none"
                strokeLinecap="round"
              />
              <text
                x="292"
                y="125"
                fill={LEVEL_COLOR[getCorridor('road-stadium').level]}
                fontSize="11"
                fontWeight="700"
              >
                Stadium Rd ({LEVEL_TEXT_LABEL[getCorridor('road-stadium').level]})
              </text>
            </g>

            {/* Kotilingala Main Rd */}
            <g className="cursor-pointer" onClick={() => handleSelectCorridor('road-koti')}>
              <path
                d="M120 55 L140 190"
                stroke={LEVEL_COLOR[getCorridor('road-koti').level]}
                strokeWidth={selectedCorridorId === 'road-koti' ? '10' : '7'}
                strokeDasharray={
                  getCorridor('road-koti').level === 'closed' ? '10 6' : undefined
                }
                fill="none"
                strokeLinecap="round"
              />
              <text
                x="150"
                y="145"
                fill={LEVEL_COLOR[getCorridor('road-koti').level]}
                fontSize="11"
                fontWeight="700"
              >
                Kotilingala Rd ({LEVEL_TEXT_LABEL[getCorridor('road-koti').level]})
              </text>
            </g>

            {/* Old Bridge Approach */}
            <g className="cursor-pointer" onClick={() => handleSelectCorridor('road-bridge')}>
              <path
                d="M440 60 L440 215"
                stroke={LEVEL_COLOR[getCorridor('road-bridge').level]}
                strokeWidth={selectedCorridorId === 'road-bridge' ? '10' : '7'}
                strokeDasharray={
                  getCorridor('road-bridge').level === 'closed' ? '10 6' : undefined
                }
                fill="none"
                strokeLinecap="round"
              />
              <text
                x="452"
                y="145"
                fill={LEVEL_COLOR[getCorridor('road-bridge').level]}
                fontSize="11"
                fontWeight="700"
              >
                Old Bridge ({LEVEL_TEXT_LABEL[getCorridor('road-bridge').level]})
              </text>
            </g>
          </svg>
        </section>

        {/* Traffic Condition Update Panel */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-light-primary">
            Update Traffic Corridor
          </h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-md">Select Road Segment</span>
              <select
                value={selectedCorridorId}
                onChange={(e) => handleSelectCorridor(e.target.value)}
                className="min-h-[44px] px-gutter-sm rounded border border-light-outline-variant"
              >
                {state.corridors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-md">Congestion / Closure Status</span>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as TrafficLevel)}
                className="min-h-[44px] px-gutter-sm rounded border border-light-outline-variant"
              >
                <option value="low">Low Congestion (Green)</option>
                <option value="moderate">Moderate Congestion (Yellow)</option>
                <option value="heavy">Heavy Congestion (Red)</option>
                <option value="closed">Road Closed / Restricted (Grey)</option>
              </select>
            </label>

            <label className="flex items-center gap-gutter-sm cursor-pointer">
              <input
                type="checkbox"
                checked={autoReroute}
                onChange={(e) => setAutoReroute(e.target.checked)}
                className="rounded border-light-outline-variant text-light-primary"
              />
              <span className="font-body text-body-md">
                Auto-reroute drivers to alternative corridor
              </span>
            </label>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:opacity-90"
            >
              Apply Traffic Update
            </button>
          </form>

          {toastMsg && (
            <div className="rounded-md bg-success-container text-on-success-container px-gutter-md py-gutter-sm font-body text-label-md">
              {toastMsg}
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
};
