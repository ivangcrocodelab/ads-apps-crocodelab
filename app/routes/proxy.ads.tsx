import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { automaticRequest, issueAds } from "../services/ads.server";
import { reportError, requestTiming } from "../services/diagnostics.server";
export async function loader({ request }: LoaderFunctionArgs) {
  const timing = requestTiming();
  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Server-Timing": "",
  };
  try {
    const { session } = await authenticate.public.appProxy(request);
    timing.mark("auth");
    headers["Server-Timing"] = timing.header();
    const url = new URL(request.url);
    const timestamp = Number(url.searchParams.get("timestamp"));
    if (
      !session ||
      !Number.isFinite(timestamp) ||
      Math.abs(Date.now() / 1000 - timestamp) > 300 ||
      automaticRequest(request) ||
      url.searchParams.get("consent") !== "1"
    )
      return Response.json({ cards: [] }, { headers });
    const cards = await issueAds(session.shop, undefined, timing.measure);
    timing.mark("ads");
    headers["Server-Timing"] = timing.header();
    return Response.json({ cards, serverTime: Date.now() }, { headers });
  } catch (error) {
    timing.mark("ads");
    headers["Server-Timing"] = timing.header();
    reportError("ADS_REQUEST_FAILED", error);
    return Response.json({ cards: [] }, { headers });
  }
}
