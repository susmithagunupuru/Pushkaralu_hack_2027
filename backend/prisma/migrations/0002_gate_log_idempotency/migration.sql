-- Add idempotency_key to gate_logs so gate scanner retries can be deduplicated safely
ALTER TABLE "gate_logs" ADD COLUMN "idempotency_key" TEXT;

CREATE UNIQUE INDEX "gate_logs_idempotency_key_key" ON "gate_logs"("idempotency_key");
