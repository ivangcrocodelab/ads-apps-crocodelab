import { useEffect, useRef } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useRevalidator } from "react-router";
import db from "../db.server";
import { CREDIT_PLANS, paidCreditPlan } from "../credit-policy";
import { merchantContext } from "../services/merchant.server";
import {
  createCreditPurchase,
  syncCreditPurchase,
} from "../services/purchases.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, shop } = await merchantContext(request);
  const purchaseId = new URL(request.url).searchParams.get("purchase");
  try {
    return await loadCredits(admin, shop, purchaseId);
  } catch (error) {
    if (error instanceof Response) throw error;
    const code = (error as { code?: unknown } | null)?.code;
    console.error(
      "Buy credits load failed",
      !db.creditPurchase
        ? "Prisma Client missing CreditPurchase"
        : typeof code === "string" && /^P\d{4}$/.test(code)
          ? code
          : "Unexpected error",
    );
    return null;
  }
}

type Merchant = Awaited<ReturnType<typeof merchantContext>>;

async function loadCredits(
  admin: Merchant["admin"],
  shop: Merchant["shop"],
  purchaseId: string | null,
) {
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
  const confirmedPending = new Set<string>();
  let retryId: string | null = null;
  let verificationError = false;
  for (const purchase of pending) {
    try {
      const current = await syncCreditPurchase(admin, shop.id, purchase.chargeId!);
      if (!current || current.id !== purchase.id) throw new Error("Unmatched purchase");
      if (current.status === "PENDING") confirmedPending.add(current.id);
      if (current.status === "PENDING" && current.id === purchaseId) retryId = current.id;
    } catch {
      if (purchase.id === purchaseId) retryId = purchase.id;
      verificationError = true;
    }
  }
  const purchases = await db.creditPurchase.findMany({
    where: { shopId: shop.id, chargeId: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      handle: true,
      credits: true,
      status: true,
      creditedAt: true,
      confirmationUrl: true,
      test: true,
    },
  });
  return {
    balance:
      (await db.creditAccount.findUnique({ where: { shopId: shop.id } }))
        ?.balance ?? 0,
    blocked: shop.blocked,
    verificationError,
    test: process.env.SHOPIFY_BILLING_TEST === "true",
    retryId,
    purchases: purchases.map((p) => ({
      ...p,
      confirmationUrl:
        p.id !== purchaseId && p.status === "PENDING" && confirmedPending.has(p.id)
          ? p.confirmationUrl
          : null,
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await merchantContext(request);
  if (request.method !== "POST") throw new Response(null, { status: 405 });
  const handle = (await request.formData()).get("handle");
  if (!paidCreditPlan(handle))
    return { error: "Choose a paid credit package." };
  try {
    const confirmationUrl = await createCreditPurchase(admin, session.shop, handle);
    return { confirmationUrl };
  } catch {
    return { error: "Could not start the purchase. Please try again." };
  }
}

export default function Credits() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const revalidator = useRevalidator();
  // The server-side _top redirect uses a 401 for authenticated fetches.
  // Navigate once per Shopify confirmation, even when the loader revalidates.
  const confirmationUrl = fetcher.data?.confirmationUrl;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!confirmationUrl || opened.current === confirmationUrl) return;
    opened.current = confirmationUrl;
    window.open(confirmationUrl, "_top");
  }, [confirmationUrl]);
  const retries = useRef({ id: "", count: 0 });
  const retryId = data?.retryId;
  useEffect(() => {
    if (!retryId || revalidator.state !== "idle" || fetcher.state !== "idle") return;
    if (retries.current.id !== retryId) retries.current = { id: retryId, count: 0 };
    if (retries.current.count >= 3) return;
    const timer = window.setTimeout(() => {
      retries.current.count++;
      void revalidator.revalidate();
    }, 1500 * 2 ** retries.current.count);
    return () => window.clearTimeout(timer);
  }, [retryId, revalidator, fetcher.state]);
  if (!data) {
    return (
      <s-page heading="Buy credits">
        <s-banner tone="critical">
          We couldn’t load your purchase history. If you just paid, check your
          balance before trying another purchase.
        </s-banner>
        <s-section>
          <s-button
            onClick={() => revalidator.revalidate()}
            disabled={revalidator.state !== "idle"}
          >
            Try again
          </s-button>
          <s-link href="/app/balance">Balance and statistics</s-link>
        </s-section>
      </s-page>
    );
  }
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
              New stores receive 200 welcome credits. Reinstalling while the
              welcome-credit record exists does not grant another bonus.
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
              {purchase.handle}{purchase.test ? " (test)" : ""}: {purchase.credits.toLocaleString("en-US")}{" "}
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
