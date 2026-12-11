-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('GATE_OPERATOR', 'ADMIN');

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "staff_code" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "mobile_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'GATE_OPERATOR',
    "assigned_lot_id" UUID,
    "assigned_gate_name" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_staff_code_key" ON "staff"("staff_code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_username_key" ON "staff"("username");

-- CreateIndex
CREATE UNIQUE INDEX "staff_mobile_number_key" ON "staff"("mobile_number");

-- CreateIndex
CREATE INDEX "staff_assigned_lot_id_idx" ON "staff"("assigned_lot_id");

-- CreateIndex
CREATE INDEX "staff_role_idx" ON "staff"("role");

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_assigned_lot_id_fkey" FOREIGN KEY ("assigned_lot_id") REFERENCES "parking_lots"("id") ON DELETE SET NULL ON UPDATE CASCADE;
