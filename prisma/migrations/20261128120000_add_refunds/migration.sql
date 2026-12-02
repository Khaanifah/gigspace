-- Refund: catatan kewajiban mengembalikan uang pembeli saat acara dibatalkan.
-- Aplikasi tidak memindahkan uang; admin mentransfer sendiri lalu menandai selesai.

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'COMPLETED');

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refunds_order_id_key" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_status_created_at_idx" ON "refunds"("status", "created_at");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Lapis validasi ke-3 (database), sama seperti constraints.sql: jumlah tidak boleh negatif,
-- dan refund yang selesai harus punya waktu selesai.
ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_nonneg" CHECK ("amount" >= 0),
  ADD CONSTRAINT "refunds_completed_has_time" CHECK ("status" <> 'COMPLETED' OR "completed_at" IS NOT NULL);
