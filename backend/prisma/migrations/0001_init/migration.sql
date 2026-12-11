-- Enable PostGIS extension for geospatial storage and queries
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('CAR', 'TWO_WHEELER', 'SUV', 'VAN', 'BUS', 'OTHER');
CREATE TYPE "LotStatus" AS ENUM ('OPERATIONAL', 'NEAR_FULL', 'FULL', 'MAINTENANCE', 'CLOSED');
CREATE TYPE "SlotStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'OCCUPIED', 'DISABLED');
CREATE TYPE "TrafficLevel" AS ENUM ('LOW', 'MODERATE', 'HEAVY', 'CLOSED');
CREATE TYPE "BookingStatus" AS ENUM ('RESERVED', 'OCCUPIED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "QRPassStatus" AS ENUM ('ACTIVE', 'USED', 'EXPIRED', 'REVOKED');
CREATE TYPE "GateAction" AS ENUM ('ENTRY_VERIFIED', 'EXIT_VERIFIED', 'DUPLICATE_REJECTED', 'EXPIRED_REJECTED', 'INVALID_REJECTED');

-- CreateTable: drivers
CREATE TABLE "drivers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mobile_number" TEXT NOT NULL,
    "preferred_language" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: vehicles
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "driver_id" UUID NOT NULL,
    "vehicle_number" TEXT NOT NULL,
    "vehicle_type" "VehicleType" NOT NULL,
    "default_passengers" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable: parking_zones
CREATE TABLE "parking_zones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ghat_name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "crowd_status" TEXT NOT NULL DEFAULT 'Smooth',
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "geom" geometry(Point, 4326),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "parking_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable: parking_lots
CREATE TABLE "parking_lots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "zone_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "associated_ghat" TEXT NOT NULL,
    "allowed_vehicle_types" "VehicleType"[],
    "total_capacity" INTEGER NOT NULL,
    "occupied_count" INTEGER NOT NULL DEFAULT 0,
    "reserved_count" INTEGER NOT NULL DEFAULT 0,
    "disabled_count" INTEGER NOT NULL DEFAULT 0,
    "distance_to_ghat_km" DOUBLE PRECISION NOT NULL,
    "shuttle_freq_min" INTEGER NOT NULL DEFAULT 4,
    "gate_name" TEXT NOT NULL,
    "shuttle_bay" TEXT NOT NULL,
    "corridor_id" TEXT NOT NULL,
    "corridor_name" TEXT NOT NULL,
    "traffic_congestion_level" "TrafficLevel" NOT NULL DEFAULT 'MODERATE',
    "traffic_data_source" TEXT NOT NULL DEFAULT 'configurable_demo',
    "road_accessibility_score" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "status" "LotStatus" NOT NULL DEFAULT 'OPERATIONAL',
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "geom" geometry(Point, 4326),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "parking_lots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_lots_counts_non_negative" CHECK ("total_capacity" >= 1 AND "occupied_count" >= 0 AND "reserved_count" >= 0 AND "disabled_count" >= 0)
);

-- CreateTable: parking_slots
CREATE TABLE "parking_slots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "slot_label" TEXT NOT NULL,
    "parking_lot_id" UUID NOT NULL,
    "vehicle_type" "VehicleType" NOT NULL,
    "status" "SlotStatus" NOT NULL DEFAULT 'AVAILABLE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "parking_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable: bookings
CREATE TABLE "bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_ref" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "driver_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "parking_zone_id" UUID NOT NULL,
    "parking_lot_id" UUID NOT NULL,
    "parking_slot_id" UUID NOT NULL,
    "passengers" INTEGER NOT NULL,
    "destination_ghat" TEXT NOT NULL,
    "origin_label" TEXT NOT NULL,
    "origin_lat" DOUBLE PRECISION NOT NULL,
    "origin_lng" DOUBLE PRECISION NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'RESERVED',
    "route_available" BOOLEAN NOT NULL DEFAULT false,
    "route_distance_km" DOUBLE PRECISION,
    "route_duration_min" INTEGER,
    "route_geometry" JSONB,
    "route_summary" TEXT,
    "route_steps" JSONB,
    "route_provider" TEXT NOT NULL DEFAULT 'osrm',
    "allocation_score" DOUBLE PRECISION NOT NULL,
    "score_breakdown" JSONB NOT NULL,
    "allocated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entry_time" TIMESTAMP(3),
    "exit_time" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bookings_passengers_positive" CHECK ("passengers" >= 1)
);

-- CreateTable: qr_passes
CREATE TABLE "qr_passes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "token_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "signed_token" TEXT NOT NULL,
    "status" "QRPassStatus" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "qr_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: gate_logs
CREATE TABLE "gate_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID,
    "qr_pass_id" UUID,
    "gate_name" TEXT NOT NULL,
    "action" "GateAction" NOT NULL,
    "operator_id" TEXT,
    "notes" TEXT,
    "scanned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gate_logs_pkey" PRIMARY KEY ("id")
);

-- Unique Indexes
CREATE UNIQUE INDEX "drivers_mobile_number_key" ON "drivers"("mobile_number");
CREATE UNIQUE INDEX "vehicles_vehicle_number_key" ON "vehicles"("vehicle_number");
CREATE UNIQUE INDEX "parking_zones_code_key" ON "parking_zones"("code");
CREATE UNIQUE INDEX "parking_zones_ghat_name_key" ON "parking_zones"("ghat_name");
CREATE UNIQUE INDEX "parking_lots_code_key" ON "parking_lots"("code");
CREATE UNIQUE INDEX "parking_slots_code_key" ON "parking_slots"("code");
CREATE UNIQUE INDEX "bookings_booking_ref_key" ON "bookings"("booking_ref");
CREATE UNIQUE INDEX "bookings_idempotency_key_key" ON "bookings"("idempotency_key");
CREATE UNIQUE INDEX "qr_passes_booking_id_key" ON "qr_passes"("booking_id");
CREATE UNIQUE INDEX "qr_passes_token_id_key" ON "qr_passes"("token_id");
CREATE UNIQUE INDEX "qr_passes_token_hash_key" ON "qr_passes"("token_hash");

-- Critical DB-level concurrency invariant: at most one active (RESERVED/OCCUPIED) booking per slot
CREATE UNIQUE INDEX "bookings_active_slot_unique"
    ON "bookings"("parking_slot_id")
    WHERE "status" IN ('RESERVED', 'OCCUPIED');

-- Secondary & Spatial Indexes
CREATE INDEX "vehicles_driver_id_idx" ON "vehicles"("driver_id");
CREATE INDEX "parking_lots_zone_id_idx" ON "parking_lots"("zone_id");
CREATE INDEX "parking_lots_associated_ghat_idx" ON "parking_lots"("associated_ghat");
CREATE INDEX "parking_lots_status_idx" ON "parking_lots"("status");
CREATE INDEX "parking_slots_lookup_idx" ON "parking_slots"("parking_lot_id", "status", "vehicle_type");
CREATE INDEX "bookings_driver_id_idx" ON "bookings"("driver_id");
CREATE INDEX "bookings_vehicle_id_idx" ON "bookings"("vehicle_id");
CREATE INDEX "bookings_parking_lot_id_idx" ON "bookings"("parking_lot_id");
CREATE INDEX "bookings_parking_slot_id_idx" ON "bookings"("parking_slot_id");
CREATE INDEX "bookings_status_idx" ON "bookings"("status");
CREATE INDEX "qr_passes_status_idx" ON "qr_passes"("status");
CREATE INDEX "gate_logs_booking_id_idx" ON "gate_logs"("booking_id");
CREATE INDEX "gate_logs_qr_pass_id_idx" ON "gate_logs"("qr_pass_id");
CREATE INDEX "gate_logs_scanned_at_idx" ON "gate_logs"("scanned_at");
CREATE INDEX "parking_zones_geom_gist_idx" ON "parking_zones" USING GIST ("geom");
CREATE INDEX "parking_lots_geom_gist_idx" ON "parking_lots" USING GIST ("geom");

-- Foreign Keys
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_fkey"
    FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parking_lots" ADD CONSTRAINT "parking_lots_zone_id_fkey"
    FOREIGN KEY ("zone_id") REFERENCES "parking_zones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parking_slots" ADD CONSTRAINT "parking_slots_parking_lot_id_fkey"
    FOREIGN KEY ("parking_lot_id") REFERENCES "parking_lots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_driver_id_fkey"
    FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_id_fkey"
    FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_parking_zone_id_fkey"
    FOREIGN KEY ("parking_zone_id") REFERENCES "parking_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_parking_lot_id_fkey"
    FOREIGN KEY ("parking_lot_id") REFERENCES "parking_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_parking_slot_id_fkey"
    FOREIGN KEY ("parking_slot_id") REFERENCES "parking_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_passes" ADD CONSTRAINT "qr_passes_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "gate_logs" ADD CONSTRAINT "gate_logs_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gate_logs" ADD CONSTRAINT "gate_logs_qr_pass_id_fkey"
    FOREIGN KEY ("qr_pass_id") REFERENCES "qr_passes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
