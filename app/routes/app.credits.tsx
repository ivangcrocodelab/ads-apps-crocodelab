import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useRevalidator } from "react-router";
import db from "../db.server";
import { CREDIT_PLANS, paidCreditPlan } from "../credit-policy";
import { merchantContext } from "../services/merchant.server";
import { getInstalledShop } from "../services/shops.server";
import {
  createCreditPurchase,
  syncCreditPurchase,
} from "../services/purchases.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await merchantContext(request);
  const shop = await getInstalledShop(session.shop);
  const purchaseId = new URL(request.url).searchParams.get("purchase");
  const pending = await db.creditPurchase.findMany({
    where: {
      shopId: shop.id,
      creditedAt: null,
      chargeId: { not: null },
      status: "PENDING",
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  // Always reconcile the returned purchase, even if it is older than the recent page.
  if (purchaseId && !pending.some((purchase) => purchase.id === purchaseId)) {
    const returned = await db.creditPurchase.findFirst({
      where: {
        id: purchaseId,
        shopId: shop.id,
        creditedAt: null,
        chargeId: { not: null },
      },
    });
    if (returned) pending.push(returned);
  }
  let verificationError = false;
  for (const purchase of pending) {
    try {
      await syncCreditPurchase(admin, shop.id, purchase.chargeId!);
    } catch {
      verificationError = true;
    }
  }
  return {
    balance:
      (await db.creditAccount.findUnique({ where: { shopId: shop.id } }))
        ?.balance ?? 0,
    blocked: shop.blocked,
    verificationError,
    test: process.env.SHOPIFY_BILLING_TEST === "true",
    purchases: await db.creditPurchase.findMany({
      where: { shopId: shop.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        handle: true,
        credits: true,
        status: true,
        creditedAt: true,
        confirmationUrl: true,
        createdAt: true,
      },
    }),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const { admin, session, redirect } = await merchantContext(request);
  if (request.method !== "POST") throw new Response(null, { status: 405 });
  const handle = (await request.formData()).get("handle");
  if (!paidCreditPlan(handle))
    return { error: "Choose a paid credit package." };
  let confirmationUrl: string;
  try {
    confirmationUrl = await createCreditPurchase(admin, session.shop, handle);
  } catch {
    return { error: "Could not start the purchase. Please try again." };
  }
  return redirect(confirmationUrl, { target: "_top" });
}

export default function Credits() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const revalidator = useRevalidator();
  return (
    <s-page heading="Buy credits">
      <s-section heading="Your balance">
        <s-paragraph>{data.balance} credits</s-paragraph>
        <s-paragraph>
          Every purchase adds credits to your existing balance. One-time
          payment, no automatic renewal.
        </s-paragraph>
        {data.test && (
          <s-banner tone="warning">
            Test billing is enabled. Purchases do not charge real money.
          </s-banner>
        )}
        {data.blocked && (
          <s-banner tone="critical">
            Purchases are unavailable while this store is blocked.
          </s-banner>
        )}
        {data.verificationError && (
          <s-banner tone="warning">
            Shopify could not confirm a purchase yet. Refresh the status before
            starting another purchase.
          </s-banner>
        )}
        {fetcher.data?.error && (
          <s-banner tone="critical">{fetcher.data.error}</s-banner>
        )}
      </s-section>
      {Object.values(CREDIT_PLANS).map((plan) => (
        <s-section key={plan.handle} heading={plan.name}>
          <s-paragraph>
            {plan.credits.toLocaleString("en-US")} credits —{" "}
            {plan.handle === "free"
              ? "Free"
              : `US$${plan.price}, one-time payment`}
          </s-paragraph>
          {plan.handle === "free" ? (
            <s-paragraph>
              200 welcome credits are granted automatically once per store,
              including across reinstalls.
            </s-paragraph>
          ) : (
            <fetcher.Form method="post">
              <input type="hidden" name="handle" value={plan.handle} />
              <s-button
                type="submit"
                variant="primary"
                disabled={data.blocked || fetcher.state !== "idle"}
              >
                Buy {plan.credits.toLocaleString("en-US")} credits
              </s-button>
            </fetcher.Form>
          )}
        </s-section>
      ))}
      <s-section heading="Recent purchases">
        <s-button
          onClick={() => revalidator.revalidate()}
          disabled={revalidator.state !== "idle"}
        >
          Refresh payment status
        </s-button>
        {data.purchases.length === 0 && (
          <s-paragraph>No purchases yet.</s-paragraph>
        )}
        {data.purchases.map((purchase) => (
          <s-box key={purchase.id} padding="base">
            <s-paragraph>
              {purchase.handle}: {purchase.credits.toLocaleString("en-US")}{" "}
              credits —{" "}
              {purchase.creditedAt
                ? "Added to balance"
                : purchase.status.toLowerCase()}
            </s-paragraph>
            {!purchase.creditedAt &&
              purchase.status === "PENDING" &&
              purchase.confirmationUrl && (
                <s-link href={purchase.confirmationUrl} target="_top">
                  Continue payment
                </s-link>
              )}
          </s-box>
        ))}
        <s-link href="/app/balance">Balance and statistics</s-link>
      </s-section>
    </s-page>
  );
}
