type ActiveSubscription = {
  billingPeriod: string;
};

type PartnerApiResponse = {
  data?: { activeSubscription?: ActiveSubscription | null };
  errors?: unknown;
};

const cache = new Map<
  string,
  { value: ActiveSubscription | null; expiresAt: number }
>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export function appPricingEnabled() {
  return (
    process.env.SHOPIFY_APP_PRICING_ENABLED === "true" &&
    Boolean(process.env.SHOPIFY_APP_HANDLE) &&
    Boolean(process.env.SHOPIFY_APP_GID) &&
    Boolean(process.env.SHOPIFY_PARTNER_ORG_ID) &&
    Boolean(process.env.SHOPIFY_PARTNER_API_ACCESS_TOKEN)
  );
}

export async function fetchActiveSubscription(shopId: string) {
  const cached = cache.get(shopId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const response = await fetch(
    `https://partners.shopify.com/${required("SHOPIFY_PARTNER_ORG_ID")}/api/2026-07/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": required(
          "SHOPIFY_PARTNER_API_ACCESS_TOKEN",
        ),
      },
      body: JSON.stringify({
        query: `query ($appId: ID!, $shopId: ID!) {
          activeSubscription(appId: $appId, shopId: $shopId) { billingPeriod }
        }`,
        variables: {
          appId: required("SHOPIFY_APP_GID"),
          shopId,
        },
      }),
    },
  );

  const body = (await response.json()) as PartnerApiResponse;
  if (!response.ok || body.errors || !body.data) {
    throw new Error(
      `Partner API request failed: ${JSON.stringify(body.errors ?? response.status)}`,
    );
  }

  const value = body.data.activeSubscription ?? null;
  cache.set(shopId, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

export function planSelectionUrl(shopDomain: string) {
  const storeHandle = shopDomain.replace(/\.myshopify\.com$/, "");
  return `https://admin.shopify.com/store/${storeHandle}/charges/${required("SHOPIFY_APP_HANDLE")}/pricing_plans`;
}
