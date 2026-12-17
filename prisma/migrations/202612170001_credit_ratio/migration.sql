-- Convert old credits to the new denomination, preserving purchasing power.
-- Apply with old app/maintenance processes stopped. Historical clicks keep
-- their original economics; only their credit denomination changes.
BEGIN;
LOCK TABLE "CreditAccount", "CreditEntry" IN ACCESS EXCLUSIVE MODE;
UPDATE "CreditAccount" SET "balance" = "balance" * 10;
UPDATE "CreditEntry" SET "amount" = "amount" * 10;
COMMIT;
