import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  GitBranch,
  Minus,
  Navigation,
  Plus,
  QrCode,
  RotateCcw,
} from 'lucide-react';
import { useParking } from '../../store/ParkingContext';
import type { TrafficLevel } from '../../types/parking';

const LEVEL_COLORS: Record<TrafficLevel, string> = {
  low: '#15803D',
  moderate: '#CA8A04',
  heavy: '#BA1A1A',
  closed: '#64748B',
};

export const InteractiveNavigationPage: React.FC = () => {
  const { state } = useParking();
  const booking =
    state.bookings.find((b) => b.id === state.activeBookingId) ?? state.bookings[0];
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);

  const [scale, setScale] = useState(1);
  const [altActive, setAltActive] = useState(false);
  const [navActive, setNavActive] = useState(false);
  const [navStep, setNavStep] = useState(0);

  const corridorMap = useMemo(
    () => new Map(state.corridors.map((c) => [c.id, c])),
    [state.corridors]
  );

  const primaryCorridor = corridorMap.get(area?.corridorId ?? 'road-stadium');
  const nh16 = corridorMap.get('road-nh16');
  const stadium = corridorMap.get('road-stadium');
  const koti = corridorMap.get('road-koti');
  const bridge = corridorMap.get('road-bridge');

  const isPrimaryDisrupted =
    primaryCorridor?.level === 'closed' || primaryCorridor?.level === 'heavy';

  const navSteps = useMemo(
    () => [
      {
        instruction: `Head south from ${booking.currentLocation} on NH-16 Bypass`,
        dist: `${altActive ? '4.8' : '4.1'} km remaining`,
        x: 70,
        y: 75,
      },
      {
        instruction: altActive
          ? 'Take Morampudi Junction service lane toward Riverfront'
          : 'Exit onto Stadium Road toward Pushkar Sector',
        dist: '2.3 km remaining',
        x: altActive ? 70 : 195,
        y: altActive ? 250 : 110,
      },
      {
        instruction: `Turn left into ${booking.gateName}`,
        dist: '0.4 km remaining',
        x: altActive ? 150 : 290,
        y: altActive ? 320 : 190,
      },
      {
        instruction: `Arrived at ${booking.parkingAreaName} • Park at Slot ${booking.slotId}`,
        dist: 'Show QR Pass at Gate',
        x: 255,
        y: 340,
      },
    ],
    [altActive, booking]
  );

  useEffect(() => {
    if (!navActive) return;
    const id = window.setInterval(() => {
      setNavStep((prev) => (prev < navSteps.length - 1 ? prev + 1 : prev));
    }, 3200);
    return () => window.clearInterval(id);
  }, [navActive, navSteps.length]);

  const currentPos = navActive ? navSteps[navStep] : navSteps[0];
  const etaMins = altActive ? booking.estTravelMin + 5 : booking.estTravelMin;
  const distKm = altActive ? '7.2 km' : '6.4 km';

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Top Floating Map Bar */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
        <Link
          to="/driver/allocation"
          aria-label="Back"
          className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </Link>
        <div className="flex flex-col items-center text-center">
          <span className="font-headline text-title-md text-light-primary">
            Route to {booking.parkingAreaName}
          </span>
          <span className="font-body text-label-sm text-light-secondary">
            Slot {booking.slotId} • {booking.destinationGhat}
          </span>
        </div>
        <Link
          to="/driver/qr-pass"
          aria-label="QR Pass"
          className="w-10 h-10 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center"
        >
          <QrCode className="w-5 h-5" aria-hidden="true" />
        </Link>
      </header>

      {/* Live Turn-by-Turn Banner when active */}
      {navActive && (
        <div className="bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm z-20">
          <div className="flex items-center gap-gutter-sm">
            <Navigation className="w-5 h-5 text-saffron shrink-0" />
            <div>
              <p className="font-body text-title-md leading-snug">{currentPos.instruction}</p>
              <p className="font-mono text-label-sm text-light-primary-container">
                {currentPos.dist} • Step {navStep + 1}/{navSteps.length}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNavStep((s) => (s + 1) % navSteps.length)}
            className="px-gutter-sm py-gutter-xs rounded bg-light-secondary text-light-on-secondary font-body text-label-sm shrink-0"
          >
            Next Step
          </button>
        </div>
      )}

      {/* Map Viewport */}
      <main className="relative flex-1 flex flex-col min-h-[520px] bg-light-surface-container-low overflow-hidden">
        {/* Map Legend Pill */}
        <div className="absolute top-gutter-md left-gutter-md z-20 bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-md px-gutter-sm py-gutter-xs shadow-sm flex flex-wrap items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-gutter-xs font-body text-label-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-success" /> Low
          </span>
          <span className="inline-flex items-center gap-gutter-xs font-body text-label-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-warning" /> Mod
          </span>
          <span className="inline-flex items-center gap-gutter-xs font-body text-label-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-light-error" /> Heavy
          </span>
          <span className="inline-flex items-center gap-gutter-xs font-body text-label-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-disabled-slot" /> Closed
          </span>
        </div>

        {/* Map Zoom Controls */}
        <div className="absolute top-gutter-md right-gutter-md z-20 flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(1.75, +(s + 0.15).toFixed(2)))}
            aria-label="Zoom in"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low border-b border-light-outline-variant"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.85, +(s - 0.15).toFixed(2)))}
            aria-label="Zoom out"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low border-b border-light-outline-variant"
          >
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            aria-label="Reset zoom"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Vector OSM Map Canvas */}
        <div className="flex-1 relative overflow-hidden flex items-center justify-center max-w-3xl w-full mx-auto">
          <svg
            viewBox="0 0 390 520"
            className="w-full h-full max-h-[540px] object-contain transition-transform duration-surface-enter"
            style={{ transform: `scale(${scale})` }}
          >
            <rect width="390" height="520" fill="#F1F5F9" />
            <path
              d="M0 100 H390 M0 200 H390 M0 300 H390 M0 400 H390 M90 0 V520 M195 0 V520 M300 0 V520"
              stroke="#E2E8F0"
              strokeWidth="1"
            />
            <rect x="20" y="130" width="75" height="60" rx="8" fill="#DCFCE7" />
            <rect x="255" y="210" width="90" height="65" rx="8" fill="#DCFCE7" />

            {/* Godavari River */}
            <path
              d="M0 430 Q140 395 260 420 T390 405 L390 520 L0 520 Z"
              fill="#99F6E4"
              opacity="0.7"
            />
            <text
              x="200"
              y="472"
              fill="#006A61"
              fontSize="12"
              fontWeight="600"
              fontFamily="Instrument Sans"
            >
              GODAVARI RIVER
            </text>

            {/* Old Bridge / Closed Road Segment (Synced with Admin Traffic) */}
            <path
              d="M195 280 L195 390"
              stroke={LEVEL_COLORS[bridge?.level ?? 'closed']}
              strokeWidth="6"
              strokeDasharray={bridge?.level === 'closed' ? '6 4' : undefined}
              fill="none"
            />
            {bridge?.level === 'closed' && (
              <>
                <circle cx="195" cy="340" r="10" fill="#64748B" />
                <text x="210" y="344" fill="#334155" fontSize="10" fontWeight="600">
                  Bridge Closed
                </text>
              </>
            )}

            {/* Kotilingala Corridor Segment (Synced with Admin Traffic) */}
            <path
              d="M95 220 L195 280"
              stroke={LEVEL_COLORS[koti?.level ?? 'heavy']}
              strokeWidth="6"
              strokeDasharray={koti?.level === 'closed' ? '6 4' : undefined}
              fill="none"
              strokeLinecap="round"
            />

            {/* Alternative Route (Morampudi) */}
            <path
              d="M70 75 L70 250 L150 320 L255 340"
              stroke="#CA8A04"
              strokeWidth="5"
              strokeDasharray="8 5"
              fill="none"
              strokeLinecap="round"
              opacity={altActive ? 1 : 0.45}
            />

            {/* Recommended Route (NH-16 + Stadium Rd synced with Admin Traffic) */}
            <path
              d="M70 75 L195 110 L290 190 L255 340"
              stroke="#0F294A"
              strokeWidth="7"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={altActive ? 0.35 : 1}
            />
            <path
              d="M70 75 L195 110 L290 190"
              stroke={LEVEL_COLORS[nh16?.level ?? 'low']}
              strokeWidth="3.5"
              fill="none"
              strokeLinecap="round"
              opacity={altActive ? 0.35 : 1}
            />
            <path
              d="M290 190 L255 340"
              stroke={LEVEL_COLORS[stadium?.level ?? 'moderate']}
              strokeWidth="3.5"
              strokeDasharray={stadium?.level === 'closed' ? '5 4' : undefined}
              fill="none"
              strokeLinecap="round"
              opacity={altActive ? 0.35 : 1}
            />

            {/* Driver Live Marker */}
            <circle cx={currentPos.x} cy={currentPos.y} r="15" fill="#0F294A" opacity="0.22" />
            <circle
              cx={currentPos.x}
              cy={currentPos.y}
              r="7"
              fill={navActive ? '#D97706' : '#0F294A'}
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
            {!navActive && (
              <>
                <rect
                  x="86"
                  y="62"
                  width="120"
                  height="22"
                  rx="4"
                  fill="#FFFFFF"
                  stroke="#C4C6CF"
                />
                <text x="94" y="77" fill="#1B1B1E" fontSize="10" fontWeight="600">
                  You ({booking.currentLocation.split(' ')[0]})
                </text>
              </>
            )}

            {/* Assigned Parking Pin */}
            <rect
              x="241"
              y="326"
              width="28"
              height="28"
              rx="6"
              fill="#006A61"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <text x="255" y="344" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
              P
            </text>
            <rect x="275" y="328" width="102" height="24" rx="4" fill="#0F294A" />
            <text x="282" y="344" fill="#FFFFFF" fontSize="10" fontWeight="600">
              Slot {booking.slotId}
            </text>

            {/* Destination Ghat Pin */}
            <circle cx="255" cy="405" r="9" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="270" y="394" width="96" height="22" rx="4" fill="#FFEDE3" stroke="#D97706" />
            <text x="277" y="409" fill="#6E3900" fontSize="10" fontWeight="600">
              {booking.destinationGhat}
            </text>
          </svg>

          <div className="absolute bottom-gutter-xs right-gutter-sm bg-light-surface-container-lowest/85 px-gutter-xs rounded text-label-sm text-light-on-surface-variant">
            OpenStreetMap • Godavari GIS (Live Traffic Synced)
          </div>
        </div>

        {/* Bottom Route Information Panel */}
        <section className="bg-light-surface-container-lowest border-t border-light-outline-variant rounded-t-xl p-gutter-md shadow-lg z-20">
          <div className="max-w-md mx-auto flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div>
                <span
                  className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm mb-gutter-xs ${
                    altActive
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {altActive ? 'Alternative Route' : 'Recommended Route'}
                </span>
                <h1 className="font-headline text-title-lg text-light-primary">
                  {altActive ? 'Via Morampudi Junction (Alt)' : booking.routeSummary}
                </h1>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <p className="font-headline text-headline-sm text-light-secondary">{etaMins} min</p>
                <p className="font-body text-label-md text-light-on-surface-variant">{distKm}</p>
              </div>
            </div>

            <div
              className={`flex items-center justify-between px-gutter-sm py-gutter-xs rounded ${
                isPrimaryDisrupted && !altActive
                  ? 'bg-warning-container/60'
                  : 'bg-light-surface-container-low'
              }`}
            >
              <span className="font-body text-label-md text-light-on-surface-variant">
                Traffic Condition
              </span>
              {isPrimaryDisrupted && !altActive ? (
                <span className="font-body text-label-md text-on-warning-container flex items-center gap-gutter-xs">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {primaryCorridor?.shortLabel}: {primaryCorridor?.level.toUpperCase()} — Alt
                    Recommended
                  </span>
                </span>
              ) : (
                <span className="font-body text-label-md text-success flex items-center gap-gutter-xs">
                  <CheckCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Smooth Flow (1 Diversion Avoided)</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <button
                type="button"
                onClick={() => setAltActive((a) => !a)}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-sm py-gutter-sm rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low"
              >
                <GitBranch className="w-4 h-4" aria-hidden="true" />
                <span className="font-body text-label-md">
                  {altActive ? 'Primary Route' : 'Alternative Routes'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNavActive((n) => !n);
                  setNavStep(0);
                }}
                className={`inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-sm py-gutter-sm rounded transition-colors ${
                  navActive
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-primary text-light-on-primary hover:opacity-90'
                }`}
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span className="font-body text-label-md">
                  {navActive ? 'Turn-by-Turn Active' : 'Start Navigation'}
                </span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
