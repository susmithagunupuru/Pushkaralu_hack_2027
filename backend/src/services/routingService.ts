import { env } from '../config/env.js';
import type { RouteResult, RouteStep } from '../types/domain.js';

interface OsrmRouteApiResponse {
  code?: string;
  message?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: {
      type: 'LineString';
      coordinates: [number, number][];
    };
    legs?: Array<{
      summary?: string;
      steps?: Array<{
        name?: string;
        distance?: number;
        duration?: number;
        maneuver?: {
          type?: string;
          modifier?: string;
          location?: [number, number];
        };
      }>;
    }>;
  }>;
}

function formatStepInstruction(
  type?: string,
  modifier?: string,
  streetName?: string
): string {
  const street = streetName && streetName.trim() !== '' ? ` onto ${streetName}` : '';
  if (type === 'depart') return `Depart${street}`;
  if (type === 'arrive') return 'Arrive at assigned parking gate';
  if (type === 'turn' && modifier) return `Turn ${modifier}${street}`;
  if (type === 'roundabout') return `Enter roundabout${street}`;
  if (type && modifier) return `${type} ${modifier}${street}`;
  return `Continue${street}`;
}

export async function calculateDrivingRoute(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  corridorName?: string;
}): Promise<RouteResult> {
  const { originLat, originLng, destLat, destLng, corridorName } = params;
  const baseUrl = env.OSRM_BASE_URL.replace(/\/+$/, '');
  const url = `${baseUrl}/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&steps=true`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.OSRM_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        available: false,
        provider: 'osrm',
        distanceKm: null,
        durationMin: null,
        geometry: null,
        summary: `Routing service error (HTTP ${res.status}) — follow ${corridorName ?? 'posted corridor signage'}`,
        steps: [],
        error: `OSRM HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as OsrmRouteApiResponse;
    const primary = data.routes?.[0];
    if (data.code !== 'Ok' || !primary || !primary.geometry?.coordinates?.length) {
      return {
        available: false,
        provider: 'osrm',
        distanceKm: null,
        durationMin: null,
        geometry: null,
        summary: `No road route returned by OSRM (${data.code ?? 'unknown'})`,
        steps: [],
        error: data.message ?? data.code ?? 'No route returned',
      };
    }

    const distanceKm = Number((primary.distance / 1000).toFixed(2));
    const durationMin = Math.max(1, Math.round(primary.duration / 60));
    const leg = primary.legs?.[0];
    const steps: RouteStep[] = (leg?.steps ?? []).map((step) => ({
      instruction: formatStepInstruction(
        step.maneuver?.type,
        step.maneuver?.modifier,
        step.name
      ),
      distanceMeters: Math.round(step.distance ?? 0),
      durationSeconds: Math.round(step.duration ?? 0),
      name: step.name ?? '',
      location: step.maneuver?.location,
    }));

    const summaryText =
      leg?.summary && leg.summary.trim() !== ''
        ? `Via ${leg.summary}`
        : corridorName
          ? `Via ${corridorName}`
          : 'OSRM Recommended Road Route';

    return {
      available: true,
      provider: 'osrm',
      distanceKm,
      durationMin,
      geometry: {
        type: 'LineString',
        coordinates: primary.geometry.coordinates,
      },
      summary: summaryText,
      steps,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'OSRM request timed out'
        : (err as Error).message || 'OSRM connection failed';

    return {
      available: false,
      provider: 'osrm',
      distanceKm: null,
      durationMin: null,
      geometry: null,
      summary: `OSRM routing service unavailable — follow ${corridorName ?? 'gate signage'}`,
      steps: [],
      error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
