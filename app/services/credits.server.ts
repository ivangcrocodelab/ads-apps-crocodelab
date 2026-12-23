import type { Prisma } from "@prisma/client";
import { WELCOME_CREDITS } from "../credit-policy";
import { bonusHash } from "./identity.server";

// Caller holds the Shop row lock; the unique key protects transaction retries.
export async function grantWelcomeCredits(
  tx: Prisma.TransactionClient,
  shopId: string,
) {
  const idempotencyKey = `welcome:${shopId}`;
  await tx.creditAccount.upsert({
    where: { shopId },
    create: { shopId },
    update: {},
  });
  const shopHash = bonusHash(shopId);
  if (await tx.creditOperation.findUnique({ where: { idempotencyKey } })) {
    await tx.bonusReceipt.upsert({
      where: { shopHash },
      create: { shopHash },
      update: { expiresAt: null },
    });
    return;
  }
  await tx.bonusReceipt.deleteMany({
    where: { shopHash, expiresAt: { lte: new Date() } },
  });
  const existing = await tx.bonusReceipt.updateMany({
    where: { shopHash },
    data: { expiresAt: null },
  });
  if (existing.count) return;
  await tx.bonusReceipt.create({ data: { shopHash } });
  await tx.creditOperation.create({
    data: {
      idempotencyKey,
      kind: "WELCOME",
      reason: "One-time startup credits",
      entries: { create: { shopId, amount: WELCOME_CREDITS } },
    },
  });
  await tx.creditAccount.update({
    where: { shopId },
    data: { balance: { increment: WELCOME_CREDITS } },
  });
}
