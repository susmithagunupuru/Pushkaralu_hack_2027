import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  Minus,
  Navigation,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { ApiError, getBookingRouteApi } from '../../services/api';
import { useParking } from '../../store/ParkingContext';
import type { TrafficLevel } from '../../types/parking';

const LEVEL_COLORS: Record<TrafficLevel, string> = {
  low: '#15803D',
  moderate: '#CA8A04',
  heavy: '#BA1A1A',
  closed: '#64748B',
};

const DEFAULT_ORIGIN: [number, number] = [17.0531, 81.8165];
const DEFAULT_LOT: [number, number] = [17.0038, 81.7805];
const DEFAULT_GHAT: [number, number] = [17.0005, 81.7689];

export const InteractiveNavigationPage: React.FC = () => {
  const {
    state,
    activeDriverBooking,
    driverBookingsLoading,
    driverSession,
    refreshActiveBooking,
  } = useParking();
  const booking = activeDriverBooking;
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);

  const [navActive, setNavActive] = useState(false);
  const [navStep, setNavStep] = useState(0);
  const [routeError, setRouteError] = useState('');
  const [routeLoading, setRouteLoading] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  const corridorMap = useMemo(
    () => new Map(state.corridors.map((c) => [c.id, c])),
    [state.corridors]
  );

  const primaryCorridor = corridorMap.get(area?.corridorId ?? 'road-stadium');
  const trafficLevel: TrafficLevel =
    booking?.trafficCongestionLevel ?? primaryCorridor?.level ?? 'low';

  const originLatLng: [number, number] = booking?.originCoords
    ? [booking.originCoords.latitude, booking.originCoords.longitude]
    : DEFAULT_ORIGIN;
  const lotLatLng: [number, number] = booking?.lotCoords
    ? [booking.lotCoords.latitude, booking.lotCoords.longitude]
    : DEFAULT_LOT;
  const ghatLatLng: [number, number] = booking?.ghatCoords
    ? [booking.ghatCoords.latitude, booking.ghatCoords.longitude]
    : DEFAULT_GHAT;

  const hasOsrmRoute = Boolean(
    booking?.routeAvailable &&
      booking.routeGeometry?.coordinates &&
      booking.routeGeometry.coordinates.length >= 2
  );

  const osrmLatLngs = useMemo<[number, number][]>(() => {
    if (!hasOsrmRoute || !booking?.routeGeometry?.coordinates) return [];
    return booking.routeGeometry.coordinates.map(([lng, lat]) => [lat, lng]);
  }, [hasOsrmRoute, booking?.routeGeometry?.coordinates]);

  const navSteps = useMemo(() => {
    if (!booking || !hasOsrmRoute || !booking.routeSteps || booking.routeSteps.length === 0) {
      return [];
    }
    return booking.routeSteps.map((step) => ({
      instruction: step.instruction,
      dist:
        step.distanceMeters >= 1000
          ? `${(step.distanceMeters / 1000).toFixed(1)} km`
          : `${step.distanceMeters} m`,
      latLng: step.location
        ? ([step.location[1], step.location[0]] as [number, number])
        : originLatLng,
    }));
  }, [booking, hasOsrmRoute, originLatLng]);

  useEffect(() => {
    if (!hasOsrmRoute || navSteps.length === 0) {
      setNavActive(false);
      setNavStep(0);
    }
  }, [hasOsrmRoute, navSteps.length]);

  useEffect(() => {
    if (!navActive || !hasOsrmRoute || navSteps.length === 0) return;
    const id = window.setInterval(() => {
      setNavStep((prev) => (prev < navSteps.length - 1 ? prev + 1 : prev));
    }, 3200);
    return () => window.clearInterval(id);
  }, [navActive, hasOsrmRoute, navSteps.length]);

  // Fetch route if backend booking exists without route geometry
  const handleFetchRoute = useCallback(async () => {
    if (!booking?.isBackendBacked || !driverSession?.token) return;
    setRouteLoading(true);
    setRouteError('');
    try {
      await getBookingRouteApi(booking.backendId ?? booking.id);
      await refreshActiveBooking(booking.id);
    } catch (err) {
      setRouteError(
        err instanceof ApiError
          ? err.message
          : 'OSRM routing service is currently unavailable.'
      );
    } finally {
      setRouteLoading(false);
    }
  }, [
    booking?.id,
    booking?.backendId,
    booking?.isBackendBacked,
    driverSession?.token,
    refreshActiveBooking,
  ]);

  useEffect(() => {
    if (booking?.isBackendBacked && !booking.routeAvailable && driverSession?.token) {
      void handleFetchRoute();
    }
  }, [
    booking?.id,
    booking?.isBackendBacked,
    booking?.routeAvailable,
    driverSession?.token,
    handleFetchRoute,
  ]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView(lotLatLng, 13);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Render markers and OSRM polyline when route or active navigation step changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !booking) return;

    group.clearLayers();

    const originIcon = L.divIcon({
      className: '',
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0F294A;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    const lotIcon = L.divIcon({
      className: '',
      html: `<div style="padding:4px 8px;border-radius:6px;background:#006A61;color:#FFFFFF;font-weight:700;font-size:12px;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">P ${booking.slotId}</div>`,
      iconSize: [86, 28],
      iconAnchor: [43, 14],
    });
    const ghatIcon = L.divIcon({
      className: '',
      html: `<div style="padding:3px 7px;border-radius:9999px;background:#D97706;color:#FFFFFF;font-weight:700;font-size:11px;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">${booking.destinationGhat}</div>`,
      iconSize: [110, 24],
      iconAnchor: [55, 12],
    });

    L.marker(originLatLng, { icon: originIcon })
      .bindPopup(`<strong>Origin</strong><br/>${booking.currentLocation}`)
      .addTo(group);

    L.marker(lotLatLng, { icon: lotIcon })
      .bindPopup(
        `<strong>${booking.parkingAreaName}</strong><br/>Slot ${booking.slotId} • ${booking.gateName}`
      )
      .addTo(group);

    L.marker(ghatLatLng, { icon: ghatIcon })
      .bindPopup(`<strong>${booking.destinationGhat}</strong><br/>Shuttle Bay: ${booking.shuttleBay}`)
      .addTo(group);

    const routeColor = LEVEL_COLORS[trafficLevel] ?? '#0F294A';

    if (hasOsrmRoute && osrmLatLngs.length >= 2) {
      L.polyline(osrmLatLngs, {
        color: '#0F294A',
        weight: 7,
        opacity: 0.88,
      }).addTo(group);

      L.polyline(osrmLatLngs, {
        color: routeColor,
        weight: 3.5,
        opacity: 0.95,
      }).addTo(group);
    }

    if (navActive && hasOsrmRoute && navSteps[navStep]) {
      const activeCursor = L.divIcon({
        className: '',
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:#D97706;border:3px solid #FFFFFF;box-shadow:0 0 0 6px rgba(217,119,6,0.28);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker(navSteps[navStep].latLng, { icon: activeCursor }).addTo(group);
    }

    const pointsToFit: [number, number][] = [
      originLatLng,
      lotLatLng,
      ghatLatLng,
      ...osrmLatLngs,
    ];
    const bounds = L.latLngBounds(pointsToFit);
    boundsRef.current = bounds;
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, [
    booking,
    originLatLng,
    lotLatLng,
    ghatLatLng,
    hasOsrmRoute,
    osrmLatLngs,
    navActive,
    navStep,
    navSteps,
    trafficLevel,
  ]);

  if (!booking) {
    return (
      <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
        <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <Link
            to="/driver/dashboard"
            aria-label="Back"
            className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <span className="font-headline text-title-md text-light-primary">
            Route Navigation
          </span>
          <span className="w-10" />
        </header>
        <main className="flex-1 px-gutter-md py-gutter-xl max-w-md w-full mx-auto flex flex-col items-center justify-center text-center gap-gutter-md">
          <p className="font-body text-body-md text-light-on-surface-variant">
            {driverBookingsLoading
              ? 'Recovering your route coordinates...'
              : 'No active booking found to navigate to.'}
          </p>
          <Link
            to={driverSession ? '/driver/register' : '/driver/dashboard'}
            className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
          >
            {driverSession ? 'Register & Allocate Slot' : 'Back to Dashboard'}
          </Link>
        </main>
      </div>
    );
  }

  const currentPos = hasOsrmRoute && navSteps.length > 0 ? navSteps[navStep] : undefined;
  const etaDisplay =
    hasOsrmRoute && typeof booking.estTravelMin === 'number'
      ? `${booking.estTravelMin} min`
      : 'ETA unavailable';
  const distKm =
    hasOsrmRoute && typeof booking.routeDistanceKm === 'number'
      ? `${booking.routeDistanceKm.toFixed(1)} km`
      : 'Route pending';
  const trafficSummary =
    trafficLevel === 'closed'
      ? 'Corridor Closed — Follow Gate Signage'
      : trafficLevel === 'heavy'
        ? 'Heavy Congestion Reported'
        : trafficLevel === 'moderate'
          ? 'Moderate Traffic Flow'
          : 'Smooth Traffic Flow';
  const isTrafficElevated =
    trafficLevel === 'closed' || trafficLevel === 'heavy' || trafficLevel === 'moderate';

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
      {navActive && hasOsrmRoute && currentPos && (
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
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low border-b border-light-outline-variant"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low border-b border-light-outline-variant"
          >
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (mapRef.current && boundsRef.current) {
                mapRef.current.fitBounds(boundsRef.current, { padding: [40, 40], maxZoom: 15 });
              }
            }}
            aria-label="Reset zoom"
            className="w-9 h-9 flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive Leaflet OSM Map Canvas */}
        <div className="flex-1 relative overflow-hidden flex items-stretch w-full">
          <div
            ref={mapContainerRef}
            aria-label="Interactive OpenStreetMap route map"
            className="w-full min-h-[380px] flex-1 z-10"
          />

          <div className="absolute bottom-gutter-xs right-gutter-sm z-20 bg-light-surface-container-lowest/90 px-gutter-xs rounded text-label-sm text-light-on-surface-variant">
            Leaflet • OpenStreetMap &amp; OSRM Road Routing
          </div>
        </div>

        {/* Bottom Route Information Panel */}
        <section className="bg-light-surface-container-lowest border-t border-light-outline-variant rounded-t-xl p-gutter-md shadow-lg z-20">
          <div className="max-w-md mx-auto flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div>
                <span
                  className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm mb-gutter-xs ${
                    hasOsrmRoute
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {hasOsrmRoute ? 'Recommended Route' : 'Route Unavailable'}
                </span>
                <h1 className="font-headline text-title-lg text-light-primary">
                  {hasOsrmRoute ? booking.routeSummary : 'Follow Posted Gate Corridor Signage'}
                </h1>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <p
                  className={`font-headline ${
                    hasOsrmRoute
                      ? 'text-headline-sm text-light-secondary'
                      : 'text-title-md text-light-on-surface-variant'
                  }`}
                >
                  {etaDisplay}
                </p>
                <p className="font-body text-label-md text-light-on-surface-variant">{distKm}</p>
              </div>
            </div>

            {!hasOsrmRoute && booking.isBackendBacked && (
              <div className="rounded-md bg-warning-container/70 text-on-warning-container px-gutter-sm py-gutter-xs flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-label-sm">
                  {routeError || 'OSRM road route unavailable — showing lot & ghat pins only.'}
                </span>
                <button
                  type="button"
                  disabled={routeLoading}
                  onClick={() => void handleFetchRoute()}
                  className="inline-flex items-center gap-1 font-body text-label-sm underline shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${routeLoading ? 'animate-spin' : ''}`} />
                  <span>Retry</span>
                </button>
              </div>
            )}

            <div
              className={`flex items-center justify-between px-gutter-sm py-gutter-xs rounded ${
                isTrafficElevated ? 'bg-warning-container/60' : 'bg-light-surface-container-low'
              }`}
            >
              <span className="font-body text-label-md text-light-on-surface-variant">
                Traffic Condition
              </span>
              {isTrafficElevated ? (
                <span className="font-body text-label-md text-on-warning-container flex items-center gap-gutter-xs">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>{trafficSummary}</span>
                </span>
              ) : (
                <span className="font-body text-label-md text-success flex items-center gap-gutter-xs">
                  <CheckCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{trafficSummary}</span>
                </span>
              )}
            </div>

            <div>
              <button
                type="button"
                disabled={!hasOsrmRoute || navSteps.length === 0}
                onClick={() => {
                  setNavActive((n) => !n);
                  setNavStep(0);
                }}
                className={`w-full inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-sm py-gutter-sm rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  navActive
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-primary text-light-on-primary hover:opacity-90'
                }`}
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span className="font-body text-label-md">
                  {!hasOsrmRoute || navSteps.length === 0
                    ? 'Navigation Unavailable (No OSRM Route)'
                    : navActive
                      ? 'Turn-by-Turn Active'
                      : 'Start Navigation'}
                </span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
