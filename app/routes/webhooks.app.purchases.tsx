import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { syncCreditPurchase } from "../services/purchases.server";

export async function action({ request }: ActionFunctionArgs) {
  const {
    shop: domain,
    admin,
    payload,
    topic,
  } = await authenticate.webhook(request);
  if (topic !== "APP_PURCHASES_ONE_TIME_UPDATE")
    return new Response(null, { status: 400 });
  const shop = await db.shop.findUnique({ where: { domain } });
  if (!shop || shop.uninstalledAt) return new Response(null, { status: 200 });
  if (!admin) return new Response(null, { status: 503 });
  const chargeId = payload.app_purchase_one_time?.admin_graphql_api_id;
  if (typeof chargeId !== "string") return new Response(null, { status: 400 });
  // Read authoritative status and price; never award credits from the payload alone.
  await syncCreditPurchase(admin, shop.id, chargeId);
  return new Response(null, { status: 200 });
}
