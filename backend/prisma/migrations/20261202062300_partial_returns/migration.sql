-- AlterEnum
ALTER TYPE "StockReason" ADD VALUE 'CUSTOMER_RETURN';

-- AlterTable
ALTER TABLE "BizSale" ADD COLUMN     "refundedTotal" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BizSaleItem" ADD COLUMN     "returned" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "RefundRequest" ADD COLUMN     "items" JSONB,
ADD COLUMN     "restock" BOOLEAN NOT NULL DEFAULT true;
