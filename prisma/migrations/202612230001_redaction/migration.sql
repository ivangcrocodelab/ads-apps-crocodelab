ALTER TABLE "Shop" ADD COLUMN "pendingRedaction" TEXT;
-- Legacy receipts have no uninstall timestamp. Expire them on the next sweep.
-- Installed shops also have a WELCOME ledger entry to prevent duplicate grants.
ALTER TABLE "BonusReceipt" ADD COLUMN "expiresAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "BonusReceipt" ALTER COLUMN "expiresAt" DROP DEFAULT;
CREATE INDEX "BonusReceipt_expiresAt_idx" ON "BonusReceipt"("expiresAt");
