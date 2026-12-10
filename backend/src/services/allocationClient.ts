import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export interface AllocationCandidateInput {
  id: string;
  code: string;
  name: string;
  associated_ghat: string;
  allowed_vehicle_types: string[];
  total_capacity: number;
  occupied_count: number;
  reserved_count: number;
  disabled_count: number;
  available_slots: number;
  distance_to_ghat_km: number;
  shuttle_freq_min: number;
  traffic_congestion_level: 'low' | 'moderate' | 'heavy' | 'closed';
  traffic_data_source: string;
  road_accessibility_score: number;
  status: 'OPERATIONAL' | 'NEAR_FULL' | 'FULL' | 'MAINTENANCE' | 'CLOSED';
  latitude: number;
  longitude: number;
}

export interface AllocationScoreRequestPayload {
  destination_ghat: string;
  destination_coords?: { latitude: number; longitude: number };
  vehicle_type: string;
  passengers: number;
  origin_coords?: { latitude: number; longitude: number };
  weights?: {
    capacity: number;
    congestion: number;
    ghat_distance: number;
    occupancy: number;
    accessibility: number;
  };
  candidates: AllocationCandidateInput[];
}

export interface RankedLot {
  lot_id: string;
  lot_code: string;
  lot_name: string;
  total_score: number;
  available_slots: number;
  breakdown: {
    capacity_score: number;
    congestion_score: number;
    ghat_distance_score: number;
    occupancy_score: number;
    accessibility_score: number;
    effective_ghat_distance_km: number;
    same_ghat_match: boolean;
    traffic_congestion_level: string;
    traffic_data_source: string;
    weights_used: Record<string, number>;
  };
}

export interface AllocationScoreResponse {
  selected_lot: RankedLot | null;
  ranked_lots: RankedLot[];
  excluded_lots: Array<{ lot_id: string; lot_code: string; reason: string }>;
  demo_traffic_mode: boolean;
}

export async function scoreCandidateLots(
  payload: AllocationScoreRequestPayload
): Promise<AllocationScoreResponse> {
  const baseUrl = env.ALLOCATION_SERVICE_URL.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.ALLOCATION_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/allocate/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        weights: payload.weights ?? {
          capacity: env.ALLOCATION_WEIGHT_CAPACITY,
          congestion: env.ALLOCATION_WEIGHT_CONGESTION,
          ghat_distance: env.ALLOCATION_WEIGHT_GHAT_DISTANCE,
          occupancy: env.ALLOCATION_WEIGHT_OCCUPANCY,
          accessibility: env.ALLOCATION_WEIGHT_ACCESSIBILITY,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let details: unknown = text;
      try {
        details = text ? JSON.parse(text) : text;
      } catch {
        details = text;
      }
      throw new AppError(
        502,
        'ALLOCATION_SERVICE_ERROR',
        `Allocation scoring service returned HTTP ${response.status}`,
        details
      );
    }

    return (await response.json()) as AllocationScoreResponse;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AppError(
        504,
        'ALLOCATION_SERVICE_TIMEOUT',
        'Parking allocation scoring service timed out.',
        err.message
      );
    }
    throw new AppError(
      503,
      'ALLOCATION_SERVICE_UNAVAILABLE',
      'Parking allocation scoring service is temporarily unavailable.',
      (err as Error).message
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkAllocationServiceHealth(): Promise<boolean> {
  const baseUrl = env.ALLOCATION_SERVICE_URL.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
