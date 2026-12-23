import { randomUUID } from "node:crypto";
import db from "../db.server";
import { paidCreditPlan } from "../credit-policy";
import type { unauthenticated } from "../shopify.server";
import { getInstalledShop } from "./shops.server";
import { lockShops } from "./locks.server";

type Admin = Awaited<ReturnType<typeof unauthenticated.admin>>["admin"];

export const CREATE_PURCHASE = `#graphql
  mutation CreditPurchase($name: String!, $price: MoneyInput!, $returnUrl: URL!, $test: Boolean!) {
    appPurchaseOneTimeCreate(name: $name, price: $price, returnUrl: $returnUrl, test: $test) {
      appPurchaseOneTime { id test }
      confirmationUrl
      userErrors { message }
    }
  }`;

export const PURCHASE_QUERY = `#graphql
  query CreditPurchaseStatus($id: ID!) {
    node(id: $id) {
      ... on AppPurchaseOneTime { id name status test price { amount currencyCode } }
    }
  }`;

export type VerifiedPurchase = {
  id: string;
  name: string;
  status: string;
  test: boolean;
  price: { amount: string; currencyCode: string };
};

export async function createCreditPurchase(
  admin: Admin,
  domain: string,
  handle: unknown,
) {
  const plan = paidCreditPlan(handle);
  if (!plan) throw new Error("Invalid credit package");
  const shop = await getInstalledShop(domain);
  if (shop.blocked) throw new Error("Store is blocked");
  const id = randomUUID();
  const apiKey = process.env.SHOPIFY_API_KEY;
  if (!apiKey) throw new Error("SHOPIFY_API_KEY is not configured");
  // Return inside Admin so App Bridge supplies authentication and preserves the purchase ID.
  const storeHandle = domain.replace(/\.myshopify\.com$/, "");
  const returnUrl = new URL(
    `https://admin.shopify.com/store/${encodeURIComponent(storeHandle)}/apps/${encodeURIComponent(apiKey)}/app/credits`,
  );
  returnUrl.searchParams.set("purchase", id);
  const purchase = await db.creditPurchase.create({
    data: {
      id,
      shopId: shop.id,
      handle: plan.handle,
      name: `${plan.name}: ${plan.credits} credits [${id}]`,
      credits: plan.credits,
      price: plan.price,
      test: process.env.SHOPIFY_BILLING_TEST === "true",
    },
  });
  const response = await admin.graphql(CREATE_PURCHASE, {
    variables: {
      name: purchase.name,
      price: { amount: purchase.price, currencyCode: "USD" },
      returnUrl: returnUrl.toString(),
      test: purchase.test,
    },
  });
  const body = await response.json();
  const result = body.data?.appPurchaseOneTimeCreate;
  if (
    !response.ok ||
    ("errors" in body && body.errors) ||
    result?.userErrors?.length ||
    !result?.appPurchaseOneTime?.id ||
    typeof result.appPurchaseOneTime.test !== "boolean" ||
    (purchase.test && !result.appPurchaseOneTime.test) ||
    !result.confirmationUrl
  ) {
    throw new Error("Unable to create Shopify purchase");
  }
  await db.creditPurchase.update({
    where: { id },
    data: {
      chargeId: result.appPurchaseOneTime.id,
      // Shopify can mark a development store charge as test even if we requested live billing.
      test: result.appPurchaseOneTime.test,
      confirmationUrl: result.confirmationUrl,
    },
  });
  return result.confirmationUrl as string;
}

// Only call with data fetched through this shop's authenticated Admin API.
export async function applyVerifiedPurchase(
  shopId: string,
  verified: VerifiedPurchase,
) {
  return db.$transaction(
    async (tx) => {
      await lockShops(tx, [shopId]);
      const shop = await tx.shop.findUnique({ where: { id: shopId } });
      if (!shop || shop.uninstalledAt) return null;
      const purchase = await tx.creditPurchase.findUnique({
        where: { name: verified.name },
      });
      if (!purchase || purchase.shopId !== shopId) return null;
      if (
        (purchase.chargeId && purchase.chargeId !== verified.id) ||
        typeof verified.test !== "boolean" ||
        (purchase.test && !verified.test) ||
        // Legacy rows stored the requested mode. Only repair a test charge
        // after matching its previously bound Shopify ID.
        (!purchase.test && verified.test && !purchase.chargeId) ||
        verified.price.currencyCode !== "USD" ||
        Number(verified.price.amount) !== Number(purchase.price)
      ) {
        throw new Error("Purchase verification mismatch");
      }
      // Both the return page and webhooks can arrive more than once or concurrently.
      if (purchase.creditedAt || purchase.status !== "PENDING") return purchase;
      if (
        !["PENDING", "ACTIVE", "DECLINED", "EXPIRED"].includes(verified.status)
      ) {
        throw new Error("Unexpected purchase status");
      }
      if (verified.status === "ACTIVE") {
        await tx.creditOperation.create({
          data: {
            idempotencyKey: `purchase:${verified.id}`,
            kind: "PURCHASE",
            reason: `${purchase.handle}: ${purchase.credits} credits (USD ${purchase.price})`,
            entries: { create: { shopId, amount: purchase.credits } },
          },
        });
        await tx.creditAccount.update({
          where: { shopId },
          data: {
            balance: { increment: purchase.credits },
          },
        });
      }
      return tx.creditPurchase.update({
        where: { id: purchase.id },
        data: {
          chargeId: verified.id,
          test: verified.test,
          status: verified.status,
          creditedAt: verified.status === "ACTIVE" ? new Date() : null,
        },
      });
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

export async function syncCreditPurchase(
  admin: Admin,
  shopId: string,
  chargeId: string,
) {
  if (!/^gid:\/\/shopify\/AppPurchaseOneTime\/\d+$/.test(chargeId)) {
    throw new Error("Invalid purchase identifier");
  }
  const response = await admin.graphql(PURCHASE_QUERY, {
    variables: { id: chargeId },
  });
  const body = await response.json();
  if (
    !response.ok ||
    ("errors" in body && body.errors) ||
    body.data?.node?.id !== chargeId
  ) {
    throw new Error("Unable to verify Shopify purchase");
  }
  return applyVerifiedPurchase(shopId, body.data.node as VerifiedPurchase);
}
