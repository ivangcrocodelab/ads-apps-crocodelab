import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import db from "../app/db.server";
import { applyVerifiedPurchase } from "../app/services/purchases.server";

test("concurrent return-page and webhook deliveries grant a purchase exactly once", async () => {
  const shopId = `purchase-test:${randomUUID()}`;
  const chargeId = `gid://shopify/AppPurchaseOneTime/${Date.now()}`;
  await db.shop.create({
    data: {
      id: shopId,
      domain: `${randomUUID()}.myshopify.com`,
      name: "Purchase concurrency test",
      account: { create: { balance: 200 } },
    },
  });
  try {
    const purchase = await db.creditPurchase.create({
      data: {
        shopId,
        handle: "based",
        name: randomUUID(),
        credits: 1000,
        price: "9.99",
        test: true,
        chargeId,
      },
    });
    const verified = {
      id: chargeId,
      name: purchase.name,
      status: "ACTIVE",
      test: true,
      price: { amount: "9.99", currencyCode: "USD" },
    };
    await Promise.all(
      Array.from({ length: 10 }, () => applyVerifiedPurchase(shopId, verified)),
    );
    assert.equal(
      (await db.creditAccount.findUniqueOrThrow({ where: { shopId } })).balance,
      1200,
    );
    assert.equal(await db.creditEntry.count({ where: { shopId } }), 1);
    assert.ok(
      (
        await db.creditPurchase.findUniqueOrThrow({
          where: { id: purchase.id },
        })
      ).creditedAt,
    );
  } finally {
    await db.creditEntry.deleteMany({ where: { shopId } });
    await db.creditOperation.deleteMany({
      where: { idempotencyKey: `purchase:${chargeId}` },
    });
    await db.creditAccount.deleteMany({ where: { shopId } });
    await db.shop.delete({ where: { id: shopId } });
  }
});

test("failed purchase accounting rolls back and can be retried", async () => {
  const shopId = `purchase-rollback:${randomUUID()}`;
  const chargeId = `gid://shopify/AppPurchaseOneTime/${Date.now()}`;
  await db.shop.create({
    data: {
      id: shopId,
      domain: `${randomUUID()}.myshopify.com`,
      name: "Rollback test",
    },
  });
  try {
    const purchase = await db.creditPurchase.create({
      data: {
        shopId,
        handle: "advanced",
        name: randomUUID(),
        credits: 3000,
        price: "24.99",
        test: true,
        chargeId,
      },
    });
    const verified = {
      id: chargeId,
      name: purchase.name,
      status: "ACTIVE",
      test: true,
      price: { amount: "24.99", currencyCode: "USD" },
    };
    // Missing account makes the ledger insert fail. Neither the receipt nor balance may commit.
    await assert.rejects(applyVerifiedPurchase(shopId, verified));
    assert.equal(
      await db.creditOperation.count({
        where: { idempotencyKey: `purchase:${chargeId}` },
      }),
      0,
    );
    assert.equal(
      (
        await db.creditPurchase.findUniqueOrThrow({
          where: { id: purchase.id },
        })
      ).creditedAt,
      null,
    );
    await db.creditAccount.create({ data: { shopId, balance: 200 } });
    await applyVerifiedPurchase(shopId, verified);
    assert.equal(
      (await db.creditAccount.findUniqueOrThrow({ where: { shopId } })).balance,
      3200,
    );
  } finally {
    await db.creditEntry.deleteMany({ where: { shopId } });
    await db.creditOperation.deleteMany({
      where: { idempotencyKey: `purchase:${chargeId}` },
    });
    await db.creditAccount.deleteMany({ where: { shopId } });
    await db.shop.delete({ where: { id: shopId } });
  }
});
