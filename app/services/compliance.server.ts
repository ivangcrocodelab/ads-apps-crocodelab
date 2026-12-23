import { randomUUID } from "node:crypto";
import db from "../db.server";
import { lockShops } from "./locks.server";
import { bonusHash } from "./identity.server";
import { unauthenticated } from "../shopify.server";

type Review = { pending: string; active: boolean } | { removedAt: Date };

export async function redactShop(
  domain: string,
  shopId: string,
  receiptId: string,
  review?: Review,
) {
  return db.$transaction(async (tx) => {
    await lockShops(tx, [shopId]);
    if (await tx.webhookReceipt.findUnique({ where: { id: receiptId } }))
      return;
    const shop = await tx.shop.findUnique({ where: { id: shopId } });
    if (shop && shop.domain !== domain)
      throw new Error("Shop identity mismatch");
    // A verified installation clears the pending ID under the same row lock.
    // Never use a stale background check to delete a newer installation.
    if (review && "pending" in review) {
      if (!shop || shop.pendingRedaction !== review.pending) return;
      if (review.active && !shop.uninstalledAt) {
        await tx.shop.update({
          where: { id: shopId },
          data: { pendingRedaction: null },
        });
        return;
      }
    } else if (review) {
      if (shop?.uninstalledAt?.getTime() !== review.removedAt.getTime()) return;
    } else if (shop && !shop.uninstalledAt) {
      await tx.shop.update({
        where: { id: shopId },
        data: { pendingRedaction: shop.pendingRedaction ?? receiptId },
      });
      await tx.webhookReceipt.create({
        data: {
          id: receiptId,
          topic: "shop/redact:queued",
        },
      });
      return;
    }
    if (shop) {
      // Allow time for the maintenance sweep before the 30-day deadline.
      // Anchor the fallback to receipt time, so retries never extend retention.
      const request = shop.pendingRedaction
        ? await tx.webhookReceipt.findUnique({
            where: { id: shop.pendingRedaction },
          })
        : null;
      const expiresAt = Math.min(
        shop.uninstalledAt
          ? shop.uninstalledAt.getTime() + 27 * 86400000
          : Infinity,
        request ? request.createdAt.getTime() + 25 * 86400000 : Infinity,
      );
      const shopHash = bonusHash(shopId);
      if (Number.isFinite(expiresAt) && expiresAt > Date.now()) {
        const expiry = { expiresAt: new Date(expiresAt) };
        // A legacy receipt can already have expired during migration.
        await tx.bonusReceipt.upsert({
          where: { shopHash },
          create: { shopHash, ...expiry },
          update: expiry,
        });
      } else {
        await tx.bonusReceipt.deleteMany({ where: { shopHash } });
      }
      await tx.clickToken.deleteMany({
        where: { OR: [{ advertiserId: shopId }, { publisherId: shopId }] },
      });
      await tx.countedClick.updateMany({
        where: { advertiserId: shopId },
        data: { advertiserId: null },
      });
      await tx.countedClick.updateMany({
        where: { publisherId: shopId },
        data: { publisherId: null },
      });
      await tx.countedClick.deleteMany({
        where: { advertiserId: null, publisherId: null },
      });
      const operations = await tx.creditEntry.findMany({
        where: { shopId },
        select: { operationId: true },
      });
      await tx.creditEntry.deleteMany({ where: { shopId } });
      await tx.creditOperation.deleteMany({
        where: {
          id: { in: operations.map((o) => o.operationId) },
          entries: { none: {} },
        },
      });
      await tx.creditAccount.deleteMany({ where: { shopId } });
      await tx.operatorAudit.deleteMany({ where: { shopId } });
      await tx.shop.delete({ where: { id: shopId } });
    }
    await tx.session.deleteMany({ where: { shop: domain } });
    await tx.webhookReceipt.create({
      data: { id: receiptId, topic: "shop/redact" },
    });
  });
}

async function installationActive(domain: string, id: string) {
  const session = await db.session.findFirst({
    where: { shop: domain, isOnline: false },
    select: { id: true },
  });
  if (!session) return false;
  try {
    const { admin } = await unauthenticated.admin(domain);
    const result = await (
      await admin.graphql(`#graphql
      query InstallationShop { shop { id name myshopifyDomain } }
    `)
    ).json();
    const profile = result.data?.shop;
    if (profile?.id !== id || profile.myshopifyDomain !== domain)
      throw new Error("Cannot verify current installation");
    return true;
  } catch (error) {
    const response = (
      error as { response?: { code?: number; body?: { error?: string } } }
    )?.response;
    if (
      response?.code === 401 ||
      response?.body?.error === "invalid_grant" ||
      response?.body?.error === "invalid_subject_token"
    )
      return false;
    throw error;
  }
}

export async function processRedactions(
  check = installationActive,
  shopId?: string,
) {
  const shops = await db.shop.findMany({
    where: {
      id: shopId,
      OR: [
        { pendingRedaction: { not: null } },
        { uninstalledAt: { lte: new Date(Date.now() - 3 * 86400000) } },
      ],
    },
    select: {
      id: true,
      domain: true,
      uninstalledAt: true,
      pendingRedaction: true,
    },
  });
  let failed = 0;
  for (const shop of shops) {
    try {
      if (shop.uninstalledAt) {
        await redactShop(shop.domain, shop.id, randomUUID(), {
          removedAt: shop.uninstalledAt,
        });
      } else if (shop.pendingRedaction) {
        const active = await check(shop.domain, shop.id);
        await redactShop(shop.domain, shop.id, randomUUID(), {
          pending: shop.pendingRedaction,
          active,
        });
      }
    } catch {
      // Keep the durable request for retry, including on network and API failures.
      failed++;
    }
  }
  await db.bonusReceipt.deleteMany({
    where: {
      shopHash: shopId ? bonusHash(shopId) : undefined,
      expiresAt: { lte: new Date() },
    },
  });
  return failed;
}

export async function acknowledgeCustomerPrivacy(
  receiptId: string,
  topic: string,
) {
  // No customer data is stored. Never persist the webhook payload.
  await db.webhookReceipt.upsert({
    where: { id: receiptId },
    create: { id: receiptId, topic },
    update: {},
  });
}
