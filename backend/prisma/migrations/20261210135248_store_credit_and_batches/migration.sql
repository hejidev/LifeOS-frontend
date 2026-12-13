-- CreateEnum
CREATE TYPE "CreditEntryKind" AS ENUM ('ISSUE', 'SPEND', 'ADJUSTMENT', 'REVERSAL');

-- AlterEnum
ALTER TYPE "AccountType" ADD VALUE 'STORE_CREDIT';

-- AlterEnum
ALTER TYPE "BizPaymentMethod" ADD VALUE 'STORE_CREDIT';

-- AlterTable
ALTER TABLE "BizCustomer" ADD COLUMN     "creditBalance" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CreditEntry" (
    "id" TEXT NOT NULL,
    "bizProfileId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "storeId" TEXT,
    "kind" "CreditEntryKind" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "balanceAfter" DECIMAL(65,30) NOT NULL,
    "saleId" TEXT,
    "reason" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductBatch" (
    "id" TEXT NOT NULL,
    "bizProfileId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "code" TEXT,
    "quantity" INTEGER NOT NULL,
    "manufacturedAt" DATE,
    "expiresAt" DATE,
    "lastAlertDays" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CreditEntry_customerId_createdAt_idx" ON "CreditEntry"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditEntry_bizProfileId_createdAt_idx" ON "CreditEntry"("bizProfileId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditEntry_saleId_idx" ON "CreditEntry"("saleId");

-- CreateIndex
CREATE INDEX "ProductBatch_bizProfileId_expiresAt_idx" ON "ProductBatch"("bizProfileId", "expiresAt");

-- CreateIndex
CREATE INDEX "ProductBatch_productId_storeId_idx" ON "ProductBatch"("productId", "storeId");

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_bizProfileId_fkey" FOREIGN KEY ("bizProfileId") REFERENCES "BizProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "BizCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBatch" ADD CONSTRAINT "ProductBatch_bizProfileId_fkey" FOREIGN KEY ("bizProfileId") REFERENCES "BizProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBatch" ADD CONSTRAINT "ProductBatch_productId_fkey" FOREIGN KEY ("productId") REFERENCES "BizProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
