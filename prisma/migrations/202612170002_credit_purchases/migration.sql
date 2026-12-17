CREATE TABLE "CreditPurchase" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "handle" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "credits" INTEGER NOT NULL,
  "price" TEXT NOT NULL,
  "test" BOOLEAN NOT NULL,
  "chargeId" TEXT,
  "confirmationUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "creditedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditPurchase_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreditPurchase_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CreditPurchase_name_key" ON "CreditPurchase"("name");
CREATE UNIQUE INDEX "CreditPurchase_chargeId_key" ON "CreditPurchase"("chargeId");
CREATE INDEX "CreditPurchase_shopId_createdAt_idx" ON "CreditPurchase"("shopId", "createdAt");
