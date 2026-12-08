import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { NavMenu } from "@shopify/app-bridge-react";

import { merchantContext } from "../services/merchant.server";
import { getInstalledShop } from "../services/shops.server";
import {
  appPricingEnabled,
  fetchActiveSubscription,
  planSelectionUrl,
} from "../services/partner-api.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const context = await merchantContext(request);

  if (appPricingEnabled()) {
    const shop = await getInstalledShop(context.session.shop);
    if (!(await fetchActiveSubscription(shop.id))) {
      return context.redirect(planSelectionUrl(context.session.shop), {
        target: "_top",
      });
    }
  }

  // eslint-disable-next-line no-undef
  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <AppProvider apiKey={apiKey}>
      <NavMenu>
        <a href="/app" rel="home">
          Home
        </a>
        <a href="/app/products">My products</a>
        <a href="/app/partners">Partners</a>
        <a href="/app/placement">Placement on my store</a>
        <a href="/app/balance">Balance and statistics</a>
      </NavMenu>
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
