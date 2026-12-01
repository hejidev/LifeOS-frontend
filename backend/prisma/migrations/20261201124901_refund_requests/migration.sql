-- CreateEnum
CREATE TYPE "RefundRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "RefundRequest" (
    "id" TEXT NOT NULL,
    "bizProfileId" TEXT NOT NULL,
    "storeId" TEXT,
    "saleId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "decidedByName" TEXT,
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RefundRequest_bizProfileId_status_createdAt_idx" ON "RefundRequest"("bizProfileId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "RefundRequest_saleId_idx" ON "RefundRequest"("saleId");

-- CreateIndex
CREATE INDEX "RefundRequest_requestedById_idx" ON "RefundRequest"("requestedById");

-- AddForeignKey
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_bizProfileId_fkey" FOREIGN KEY ("bizProfileId") REFERENCES "BizProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
