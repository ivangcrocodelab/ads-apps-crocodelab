import { index, route, type RouteConfig } from "@react-router/dev/routes";

// Explicit routes avoid fs-routes' vulnerable minimatch dependency.
// Register new pages here, keeping authenticated pages under the app layout.
export default [
  index("routes/_index/route.tsx", { id: "routes/_index" }),
  route("privacy", "routes/privacy.tsx"),
  route("privacy-policy", "routes/privacy-policy.tsx"),
  route("terms-of-service", "routes/terms-of-service.tsx"),
  route("health", "routes/health.tsx"),
  route("auth/login", "routes/auth.login/route.tsx", {
    id: "routes/auth.login",
  }),
  route("auth/*", "routes/auth.$.tsx"),
  route("invite/:token", "routes/invite.$token.tsx"),
  route("operator", "routes/operator.tsx"),
  route("proxy/ads", "routes/proxy.ads.tsx"),
  route("proxy/click", "routes/proxy.click.tsx"),
  route("webhooks/app/uninstalled", "routes/webhooks.app.uninstalled.tsx"),
  route("webhooks/app/scopes_update", "routes/webhooks.app.scopes_update.tsx"),
  route("webhooks/app/purchases", "routes/webhooks.app.purchases.tsx"),
  route("webhooks/products/:event", "routes/webhooks.products.$event.tsx"),
  route("webhooks/compliance", "routes/webhooks.compliance.tsx"),
  route("app", "routes/app.tsx", [
    index("routes/app._index.tsx"),
    route("products", "routes/app.products.tsx"),
    route("partners", "routes/app.partners.tsx"),
    route("placement", "routes/app.placement.tsx"),
    route("balance", "routes/app.balance.tsx"),
    route("credits", "routes/app.credits.tsx"),
  ]),
] satisfies RouteConfig;
