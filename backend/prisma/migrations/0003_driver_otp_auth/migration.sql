-- CreateTable: driver_otp_challenges (hashed, expiring, attempt-limited one-time OTP challenges)
CREATE TABLE "driver_otp_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mobile_number" TEXT NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'DRIVER_AUTH',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_otp_challenges_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "driver_otp_challenges_mobile_number_created_at_idx" ON "driver_otp_challenges"("mobile_number", "created_at");
