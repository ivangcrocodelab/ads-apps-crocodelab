import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { automaticRequest, countClick } from "../services/ads.server";
import {
  reportError,
  rejectClick,
  requestTiming,
} from "../services/diagnostics.server";
export async function loader({ request }: LoaderFunctionArgs) {
  return handleClick(request, true);
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  return handleClick(request, false);
}

async function handleClick(request: Request, redirect: boolean) {
  const timing = requestTiming();
  const unavailable = () =>
    new Response(
      "This ad is no longer available. Please return to the store.",
      {
        status: 410,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "Server-Timing": timing.header(),
        },
      },
    );
  try {
    const { session } = await authenticate.public.appProxy(request);
    timing.mark("auth");
    const url = new URL(request.url);
    const timestamp = Number(url.searchParams.get("timestamp"));
    if (
      !session ||
      !Number.isFinite(timestamp) ||
      Math.abs(Date.now() / 1000 - timestamp) > 300 ||
      automaticRequest(request) ||
      url.searchParams.get("gesture") !== "1" ||
      url.searchParams.get("consent") !== "1"
    ) {
      rejectClick("REQUEST_REJECTED");
      return unavailable();
    }
    const result = await countClick(
      session.shop,
      url.searchParams.get("token") ?? "",
    );
    timing.mark("click");
    if (!result) return unavailable();
    return new Response(null, {
      status: redirect ? 302 : 204,
      headers: {
        ...(redirect ? { Location: result.url } : {}),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Server-Timing": timing.header(),
      },
    });
  } catch (error) {
    timing.mark("click");
    reportError("CLICK_REQUEST_FAILED", error);
    return unavailable();
  }
}
